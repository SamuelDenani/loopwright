/**
 * One lock for every call of `loop worker` that opens or takes away a worker of a ledger (`open` here; `end` and `close` of
 * #69 take the same files away). It is held from the checks to the end of the call, `agentop` included, so the wait is
 * longer than two of its calls. The lock is taken over only from an owner that is dead, never for being old (lib/lock.mjs).
 */
import { withLock } from '../lock.mjs';

export const AGENTOP_TIMEOUT_MS = 120_000;
const WAIT_MS = 2 * AGENTOP_TIMEOUT_MS + 60_000;

export const withWorkerLock = (ledgerFile, fn) => withLock(`${ledgerFile}.worker.lock`, fn, { waitMs: WAIT_MS });
