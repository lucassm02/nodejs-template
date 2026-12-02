import { readdirSync } from 'fs';
import { resolve } from 'path';
import type { Agenda as AgendaInstance, Job as AgendaJob } from 'agenda';
import type { MongoClient } from 'mongodb';

import { Job } from '@/job/protocols';
import { jobAdapter } from '@/main/adapters';
import {
  WORKER,
  apmTransaction,
  convertSnakeCaseKeysToCamelCase,
  elasticAPM,
  logger,
  workerLogger
} from '@/util';

import { WorkerOptions } from './types';
import { createMongoAgenda } from './create-mongo-agenda';

export class WorkerManager {
  private static instance: WorkerManager;
  private agenda: Promise<AgendaInstance> | null = null;
  private mongoClient: MongoClient | null = null;
  private workerRegistrations: Promise<void>[] = [];
  private stopping = false;
  private inFlight = new Set<Promise<void>>();
  private collectionName = 'agenda';
  private workerLoaderOptions: {
    allowAll: boolean;
    denyAll: boolean;
    deny: string[];
    allow: string[];
  } = {
    allowAll: false,
    denyAll: false,
    deny: [],
    allow: []
  };

  constructor() {
    elasticAPM();

    this.extractWorkerOptions();
  }

  private async getAgenda(): Promise<AgendaInstance> {
    if (!this.agenda) {
      this.agenda = this.createAgenda().catch((error) => {
        this.agenda = null;
        throw error;
      });
    }

    return this.agenda;
  }

  private async createAgenda(): Promise<AgendaInstance> {
    const { agenda, mongoClient } = await createMongoAgenda(
      this.collectionName
    );

    this.mongoClient = mongoClient;

    agenda
      .on('fail', (error) => {
        const message = error instanceof Error ? error.message : String(error);
        logger.log({ level: 'error', message });
      })
      .on('ready', () => {
        logger.log({ level: 'info', message: 'Scheduler ready!' });
      })
      .on('start', () => {
        logger.log({ level: 'info', message: 'Scheduler started!' });
      })
      .on('error', (error) => {
        logger.log({ level: 'error', message: error.message });
      });

    return agenda;
  }

  public static getInstance(): WorkerManager {
    if (!WorkerManager.instance) {
      WorkerManager.instance = new WorkerManager();
    }

    return WorkerManager.instance;
  }

  public async start() {
    try {
      await Promise.all(this.workerRegistrations);
      const agenda = await this.getAgenda();
      this.stopping = false;
      return await agenda.start();
    } catch (error) {
      await this.mongoClient?.close();
      this.mongoClient = null;
      this.agenda = null;
      throw error;
    }
  }

  public async stop() {
    this.stopping = true;
    // agenda.stop() unlocks the locked jobs, so a running one could be taken by
    // another instance: wait for the executions in flight first.
    await Promise.allSettled(Array.from(this.inFlight));

    const agenda = await this.getAgenda();

    try {
      return await agenda.stop();
    } finally {
      await this.mongoClient?.close();
      this.mongoClient = null;
      this.agenda = null;
    }
  }

  public makeWorker(
    arg1: WorkerOptions,
    ...callbacks: (Job | Function)[]
  ): void {
    const registration = this.registerWorker(arg1, callbacks);

    // Mark early failures as handled until start() propagates them.
    registration.catch(() => undefined);
    this.workerRegistrations.push(registration);
  }

  private async registerWorker(
    arg1: WorkerOptions,
    callbacks: (Job | Function)[]
  ): Promise<void> {
    const { repeatInterval, name, executionContext } = arg1;

    const enabled = arg1?.enabled ?? true;

    const { allow, allowAll, deny, denyAll } = this.workerLoaderOptions;

    if (deny.includes(name)) return;

    if (denyAll && !allow.includes(name)) return;

    if (!enabled && !allowAll && !allow.includes(name)) return;

    const cronText = repeatInterval
      ? `, repeat interval: ${repeatInterval}`
      : '';

    logger.log({
      level: 'info',
      message: `New worker was registered, name: ${name}${cronText}`
    });

    const agenda = await this.getAgenda();

    agenda.define(name, async (job: AgendaJob, done) => {
      if (this.stopping) {
        done(new Error('Worker is stopping'));
        return;
      }

      const { data, repeatInterval } = job.attrs;
      const payload = (data ?? {}) as Record<string, unknown>;
      const payloadToCamelCase = convertSnakeCaseKeysToCamelCase(payload);
      const execution = this.taskHandler(
        name,
        repeatInterval,
        payload,
        async () => {
          if (!executionContext) {
            await jobAdapter(...callbacks)(payloadToCamelCase);
            return;
          }

          const properties = await executionContext({
            documentId: String(job.attrs._id),
            lastRunAt: job.attrs.lastRunAt,
            nextRunAt: job.attrs.nextRunAt,
            lastFinishedAt: job.attrs.lastFinishedAt
          });
          const current = (<Record<string, unknown>>payloadToCamelCase)
            .properties as Record<string, unknown> | undefined;

          await jobAdapter(...callbacks)({
            ...payloadToCamelCase,
            properties: { ...current, ...properties }
          });
        }
      );

      this.inFlight.add(execution);
      try {
        await execution;
      } finally {
        this.inFlight.delete(execution);
        done();
      }
    });

    if (repeatInterval) {
      await agenda.every(repeatInterval, name, {});
    }
  }

  public async tasksDirectory(path: string): Promise<void> {
    const extensionsToSearch = ['.TS', '.JS'];
    const ignoreIfIncludes = ['.MAP.', '.SPEC.', '.TEST.'];

    const files = readdirSync(path);

    const validFilePaths = files
      .filter((fileName) => {
        const fileNameToUpperCase = fileName.toLocaleUpperCase();
        const hasAValidExtension = ignoreIfIncludes.map((text) =>
          fileNameToUpperCase.includes(text)
        );
        const haveAValidName = extensionsToSearch.map((ext) =>
          fileNameToUpperCase.endsWith(ext)
        );
        return (
          haveAValidName.some(Boolean) && !hasAValidExtension.some(Boolean)
        );
      })
      .map((fileName) => resolve(path, fileName));

    const results = await Promise.allSettled(
      validFilePaths.map((filePath) => import(filePath))
    );

    for (let i = 0; i < results.length; i++) {
      const result = results[i];
      if (result.status === 'rejected') {
        logger.log(result.reason);
        logger.log({
          level: 'error',
          message: `Failed to load worker file ${validFilePaths[i]}. Verify that the file exists and is correctly formatted.`
        });
        continue;
      }
      const setup = result.value.default;
      if (typeof setup !== 'function') continue;
      await setup(this);
    }
  }

  @workerLogger({
    options: { nameByParameter: 0, subType: 'task' },
    input: { repeat_interval: 1, data: 2 }
  })
  @apmTransaction({
    options: { nameByParameter: 0, type: 'worker' },
    params: { repeat_interval: 1, data: 2 }
  })
  private async taskHandler(
    _name: string,
    _repeatInterval: string | number | undefined,
    _data: unknown,
    callback: () => Promise<void>
  ): Promise<void> {
    await callback();
  }

  private extractWorkerOptions() {
    for (const item of WORKER.LIST) {
      if (item === '*') {
        this.workerLoaderOptions.allowAll = true;
        this.workerLoaderOptions.denyAll = false;
        continue;
      }
      if (item === '!*') {
        this.workerLoaderOptions.allowAll = false;
        this.workerLoaderOptions.denyAll = true;
        continue;
      }

      if (item[0] === '!') {
        this.workerLoaderOptions.deny.push(item.substring(1));
      } else {
        this.workerLoaderOptions.allow.push(item);
      }
    }
  }
}
