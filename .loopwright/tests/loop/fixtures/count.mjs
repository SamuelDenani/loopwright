// Adds one to a counter file under the lock, slowly, so that two of these without it would lose a count.
import { readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { withLock } from '../../../loop/lib/lock.mjs';

const [lock, counter] = process.argv.slice(2);
await withLock(lock, async () => {
  const count = Number(readFileSync(counter, 'utf8'));
  await sleep(10);
  writeFileSync(counter, String(count + 1));
}, { waitMs: 30_000 });
