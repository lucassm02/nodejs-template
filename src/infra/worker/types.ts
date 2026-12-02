export type WorkerExecutionMetadata = {
  documentId: string;
  lastRunAt?: Date;
  nextRunAt?: Date | null;
  lastFinishedAt?: Date;
};

export type WorkerOptions = {
  // Runs before each execution; what it returns is merged into
  // payload.properties, so a worker can resume from its previous runs.
  executionContext?: (
    metadata: WorkerExecutionMetadata
  ) => Promise<Record<string, unknown>>;
  repeatInterval?: string;
  name: string;
  enabled?: boolean;
};
