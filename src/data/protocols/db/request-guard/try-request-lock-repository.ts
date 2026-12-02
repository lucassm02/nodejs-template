export interface TryRequestLockRepository {
  tryLock(resource: string): TryRequestLockRepository.Result;
}

export namespace TryRequestLockRepository {
  export type Result = Promise<{ release(): Promise<void> } | undefined>;
}
