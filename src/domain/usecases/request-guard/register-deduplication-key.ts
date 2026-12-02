export interface RegisterDeduplicationKey {
  register(
    params: RegisterDeduplicationKey.Params
  ): RegisterDeduplicationKey.Result;
}

export namespace RegisterDeduplicationKey {
  export type Params = { ownerId?: string; key: string; route: string };

  export type Result = Promise<'REGISTERED' | 'DUPLICATE'>;
}
