export interface AcquireRequestLock {
  acquire(params: AcquireRequestLock.Params): AcquireRequestLock.Result;
}

export namespace AcquireRequestLock {
  export type Params = {
    // Resources that share a lock use the same scope (e.g. the actions of one
    // order). The owner keeps tenants apart.
    scope: string;
    ownerId?: string;
    resourceId: string;
  };

  export type Lock = { release(): Promise<void> };

  // undefined: another request holds the lock.
  export type Result = Promise<Lock | undefined>;
}
