import path from 'path';
import { Mongoose } from 'mongoose';

import { CacheServer } from '@/infra/cache/cache-server';
import { InputAndOutputLogRepository } from '@/infra/db/mongodb/input-and-output-log/input-and-output-log-repository';
import { LogRepository } from '@/infra/db/mongodb/log/log-repository';
import { RabbitMqServer } from '@/infra/mq/utils';
import { WorkerManager, workerManager } from '@/infra/worker';
import {
  CONSUMER,
  DB,
  MEMCACHED,
  MONGO,
  RABBIT,
  SERVER,
  WORKER,
  elasticAPM,
  logger
} from '@/util';

import { getArgs } from './cli';
import { getMongooseConnection } from './util/get-mongoose-connection';
import { getRabbitmqConnection } from './util/get-rabbitmq-connection';
import { makeGracefulShutdown } from './util/graceful-shutdown';
import { setMemcachedConnection } from './util/set-memcached-connection';
import type { AgendaDashboard } from './agendash';

const { server, consumer, dashboard, worker } = getArgs();

const ENABLED_SERVICES = {
  SERVER: server ?? SERVER.ENABLED,
  CONSUMER: consumer ?? CONSUMER.ENABLED,
  WORKER: worker ?? WORKER.ENABLED,
  DASHBOARD: dashboard ?? WORKER.DASHBOARD.ENABLED,
  MEMCACHED: MEMCACHED.ENABLED
};

const SHUTDOWN_TIMEOUT = 30_000;

export async function bootstrap() {
  try {
    elasticAPM();

    let rabbitServer: RabbitMqServer | null = null;
    let worker: WorkerManager | null = null;
    let cacheServer: CacheServer | null = null;
    let mongoose: Mongoose | null = null;
    let agendaDashboard: AgendaDashboard | null = null;

    if (Object.values(ENABLED_SERVICES).every((item) => item === false)) {
      logger.log(
        {
          level: 'warn',
          message: 'No service enabled, exiting...'
        },
        'offline'
      );

      process.exit(0);
    }

    async function connectToSQL() {
      const { checkDatabaseConnection } = await import(
        './util/check-database-connection'
      );

      await checkDatabaseConnection();

      logger.log({
        level: 'info',
        message: `SQL connection checked!`
      });
    }

    async function connectToMongoose() {
      mongoose = await getMongooseConnection();

      logger.log({
        level: 'info',
        message: `Mongoose connection opened!`
      });
    }

    async function connectToRabbit() {
      rabbitServer = await getRabbitmqConnection();
    }

    async function startConsumers() {
      if (!rabbitServer) {
        throw new Error(
          'RabbitMQ connection must be started before RabbitMQ consumers'
        );
      }

      const consumersFolder = path.resolve(__dirname, 'consumers');
      await rabbitServer.consumersDirectory(consumersFolder);
      logger.log({ level: 'info', message: 'Consumer started' });
    }

    async function connectToMemcached() {
      cacheServer = setMemcachedConnection();
      await cacheServer.connect();
      logger.log({ level: 'info', message: 'Memcached started!' });
    }

    async function startServer() {
      const { webServer } = await import('./web-server');

      await webServer.listen(SERVER.PORT);

      logger.log({
        level: 'info',
        message: `Server is running at: ${SERVER.PORT}`
      });

      logger.log({
        level: 'info',
        message: `Base URL: http://localhost:${SERVER.PORT}${SERVER.BASE_URI}`
      });
    }

    async function startAgendaDashboard() {
      const { bootstrapAgendaDashboard } = await import('./agendash');
      agendaDashboard = await bootstrapAgendaDashboard();
    }

    async function startWorker() {
      worker = workerManager();
      const workersFolder = path.resolve(__dirname, 'workers');
      await worker.tasksDirectory(workersFolder);
      await worker.start();
    }

    logger.log(
      { level: 'info', message: 'Dependency check started...' },
      'offline'
    );

    if (MONGO.ENABLED) await connectToMongoose();

    const servicePromises: Promise<unknown>[] = [];

    if (DB.ENABLED) servicePromises.push(connectToSQL());
    if (RABBIT.ENABLED) servicePromises.push(connectToRabbit());
    if (MEMCACHED.ENABLED) servicePromises.push(connectToMemcached());

    await Promise.all(servicePromises);

    const serverPromises: Promise<unknown>[] = [];

    if (ENABLED_SERVICES.CONSUMER) {
      serverPromises.push(startConsumers());
    }
    if (ENABLED_SERVICES.WORKER) serverPromises.push(startWorker());
    if (ENABLED_SERVICES.DASHBOARD) {
      serverPromises.push(startAgendaDashboard());
    }
    if (ENABLED_SERVICES.SERVER) serverPromises.push(startServer());

    await Promise.all(serverPromises);

    logger.log(
      { level: 'info', message: 'Check completed, all services are online' },
      'offline'
    );

    const gracefulShutdown = makeGracefulShutdown(
      [
        {
          // First what brings work in. Workers may still publish and query
          // while they stop, so their dependencies close afterwards.
          name: 'server and worker',
          run: async () => {
            const stopping: Promise<unknown>[] = [];

            if (ENABLED_SERVICES.SERVER) {
              const { webServer } = await import('./web-server');
              stopping.push(webServer.close());
            }
            if (worker) stopping.push(worker.stop());

            const results = await Promise.allSettled(stopping);
            for (const result of results) {
              if (result.status === 'rejected') throw result.reason;
            }
          }
        },
        { name: 'agenda dashboard', run: () => agendaDashboard?.close() },
        { name: 'rabbitmq', run: () => rabbitServer?.stop() },
        {
          name: 'mongoose',
          run: async () => {
            if (!mongoose) return;

            await Promise.all([
              InputAndOutputLogRepository.flush(),
              LogRepository.flush()
            ]);
            await mongoose.disconnect();
          }
        },
        { name: 'memcached', run: () => cacheServer?.disconnect() },
        {
          name: 'sql',
          run: async () => {
            if (!DB.ENABLED) return;

            const { closeSqlConnections } = await import(
              './util/close-sql-connections'
            );
            await closeSqlConnections();
          }
        }
      ],
      { timeoutMs: SHUTDOWN_TIMEOUT }
    );

    process.on('SIGINT', gracefulShutdown);
    process.on('SIGTERM', gracefulShutdown);
  } catch (error) {
    logger.log(error);
    throw error;
  }
}
