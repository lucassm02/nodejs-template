export interface InsertDeduplicationKeyRepository {
  insertKey(
    params: InsertDeduplicationKeyRepository.Params
  ): InsertDeduplicationKeyRepository.Result;
}

export namespace InsertDeduplicationKeyRepository {
  export type Params = { ownerId: string; keyHash: string; route: string };

  // false: the owner already used the key.
  export type Result = Promise<boolean>;
}
