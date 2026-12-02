import { createHash } from 'crypto';
import { Knex } from 'knex';

import { transactionOf } from './transaction-of';

// A lock must never be waited for longer than this.
export const MAX_LOCK_TIMEOUT_MS = 15_000;

// sp_getapplock status codes below zero.
export const APP_LOCK_TIMEOUT = -1;
export const APP_LOCK_DEADLOCK = -3;

export class AppLockError extends Error {
  constructor(
    public readonly resource: string,
    public readonly status: number
  ) {
    super(`APP_LOCK_FAILED: sp_getapplock returned ${status} for ${resource}`);
    this.name = 'AppLockError';
  }
}

// sp_getapplock silently truncates the resource at 255 characters, so the
// identity is hashed: different identities can never share a lock by prefix.
export const makeLockResource = (
  scope: string,
  parts: readonly (string | number)[]
) =>
  `${scope}:${createHash('sha256').update(JSON.stringify(parts)).digest('hex')}`;

// Application lock on one identity, owned by the transaction: it serializes
// whoever works on the same record (or inserts the same key) without locking the
// table, unlike UPDLOCK/HOLDLOCK on a key range, which deadlocks between
// inserts of different keys. Commit or rollback releases it.
export async function acquireTransactionLock(
  connection: Knex,
  resource: string,
  { timeoutMs = MAX_LOCK_TIMEOUT_MS }: { timeoutMs?: number } = {}
): Promise<void> {
  if (
    !Number.isInteger(timeoutMs) ||
    timeoutMs < 0 ||
    timeoutMs > MAX_LOCK_TIMEOUT_MS
  ) {
    throw new Error(
      `INVALID_LOCK_TIMEOUT: expected an integer between 0 and ${MAX_LOCK_TIMEOUT_MS}`
    );
  }

  const [row] = await transactionOf(connection).raw(
    `DECLARE @status INT;
     EXEC @status = sp_getapplock @Resource = ?, @LockMode = 'Exclusive',
       @LockOwner = 'Transaction', @LockTimeout = ${timeoutMs};
     SELECT @status AS status;`,
    [resource]
  );
  const status = Number(row?.status);

  if (!Number.isInteger(status) || status < 0) {
    throw new AppLockError(resource, status);
  }
}
