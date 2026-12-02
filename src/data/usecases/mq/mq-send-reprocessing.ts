import { SaveReprocessingDataRepository } from '@/data/protocols/db/reprocessing';
import { PublishInExchangeService } from '@/data/protocols/mq/publish-in-exchange';
import { PublishInQueueService } from '@/data/protocols/mq/publish-in-queue';
import { SendReprocessing } from '@/domain/usecases';

import { withoutCredentialHeaders } from './without-credential-headers';

const DEFAULT_DELAY = 1_000;

export class MqSendReprocessing implements SendReprocessing {
  constructor(
    private readonly publishInExchangeService: PublishInExchangeService,
    private readonly publishInQueueService: PublishInQueueService,
    private readonly saveReprocessingDataRepository: SaveReprocessingDataRepository,
    private readonly queueOptions: {
      queue: string;
      exchange?: string;
      routingKey?: string;
    },
    private readonly maxTries: number,
    private readonly delays: number[]
  ) {}

  async reprocess({
    data: {
      payload,
      state: { reprocessing, ...state }
    },
    middleware,
    progress,
    ...params
  }: SendReprocessing.Params): SendReprocessing.Result {
    const TRIES_SCALE = 1;
    const MINIMUM_DELAY_MULTIPLIER = 2;
    const MAX_TRIES = +this.maxTries;
    // A copy: completing the list must not change the shared configuration.
    const DELAYS = [...this.delays];

    // Without any configured delay the list starts at the default, never NaN.
    if (DELAYS.length === 0 && MAX_TRIES > 0) DELAYS.push(DEFAULT_DELAY);

    while (DELAYS.length < MAX_TRIES) {
      DELAYS.push(DELAYS[DELAYS.length - 1] * MINIMUM_DELAY_MULTIPLIER);
    }

    const tries = params.tries ?? {
      current: 1,
      max: MAX_TRIES,
      delays: DELAYS
    };

    const newPayload = {
      reprocessing: {
        middleware,
        progress,
        tries,
        data: { payload, state }
      }
    };

    if (!reprocessing.tries) {
      const [delay] = DELAYS;

      if (!this.queueOptions.exchange) {
        await this.publishInQueueService.publishInQueue(
          this.queueOptions.queue,
          newPayload,
          {
            ...payload.headers
          }
        );
        return;
      }

      await this.publishInExchangeService.publishInExchange(
        this.queueOptions.exchange,
        newPayload,
        this.queueOptions.routingKey ?? '',
        {
          ...payload.headers,
          'x-delay': delay
        }
      );
      return;
    }

    tries.current += TRIES_SCALE;

    if (tries.current > tries.max) {
      // The stored copy outlives the retries: it keeps no credential headers.
      await this.saveReprocessingDataRepository.save({
        exchange: this.queueOptions.exchange,
        message: {
          reprocessing: {
            ...newPayload.reprocessing,
            data: { payload: withoutCredentialHeaders(payload), state }
          }
        },
        routingKey: this.queueOptions.routingKey ?? '',
        queue: this.queueOptions.queue
      });
      return;
    }

    if (!this.queueOptions.exchange) {
      await this.publishInQueueService.publishInQueue(
        this.queueOptions.queue,
        newPayload,
        {
          ...payload.headers
        }
      );
      return;
    }

    await this.publishInExchangeService.publishInExchange(
      this.queueOptions.exchange,
      newPayload,
      this.queueOptions.routingKey ?? '',
      {
        ...payload.headers,
        'x-delay': tries.delays[tries.current - 1]
      }
    );
  }
}
