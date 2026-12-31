// A process of its own for the tests of the queue: the lock only means something between real processes.
// argv[2] is JSON: { mode, root, home, worker, count, size }. `append` queues entries; `exclusive` enters the lock and records any other process found inside.
import { appendFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { exec } from '../../tracker/lib/context.mjs';
import { appendEntry, locked, queueFile } from '../../tracker/lib/queue.mjs';

const { mode, root, home, worker, count, size = 0 } = JSON.parse(process.argv[2]);
const ctx = { root, home, exec, env: {} };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const marker = `${queueFile(ctx)}.inside`;

for (let i = 0; i < count; i += 1) {
  if (mode === 'append') {
    const body = `${'x'.repeat(size)} ${worker}-${i}`;
    await appendEntry(ctx, { at: 'now', command: 'comment', ref: `s-${worker}`, card: 't-1', piece: null, landing: null, args: { body, i } });
  } else {
    await locked(ctx, queueFile(ctx), async () => {
      try {
        writeFileSync(marker, String(process.pid), { flag: 'wx' });
      } catch {
        appendFileSync(join(home, 'overlaps'), `${worker}-${i}\n`);
      }
      await sleep(10);
      rmSync(marker, { force: true });
    });
    appendFileSync(join(home, 'sections'), `${worker}-${i}\n`);
  }
}
