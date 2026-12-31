// A process of its own for the tests of the queue: the lock only means something between real processes.
// argv[2] is JSON: { mode, root, home, worker, count, size, ref }. `append` queues entries; `exclusive` enters the lock and records any other process found inside;
// `big` appends a small entry, then one too big for the file-size limit that the test sets with `ulimit -f`, and prints how that ended;
// `cli` runs `tracker comment <ref>` for real, so with the board down it queues.
import { appendFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { main } from '../../tracker/cli.mjs';
import { exec } from '../../tracker/lib/context.mjs';
import { appendEntry, locked, queueFile } from '../../tracker/lib/queue.mjs';

const { mode, root, home, worker, count, size = 0, ref } = JSON.parse(process.argv[2]);
const ctx = { root, home, exec, env: {}, now: () => new Date(), fetch: (...args) => globalThis.fetch(...args) };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const marker = `${queueFile(ctx)}.inside`;

if (mode === 'big') {
  process.on('SIGXFSZ', () => undefined); // the limit then shows as an error of the write, not as the end of this process
  const one = (body) => ({ at: 'now', command: 'comment', ref: 's-1', card: 't-1', piece: null, landing: null, args: { body } });
  await appendEntry(ctx, one('small'));
  const failed = await appendEntry(ctx, one('x'.repeat(size))).then(() => null, (error) => ({ code: error.code, message: error.message }));
  console.log(JSON.stringify({ failed }));
}

for (let i = 0; i < count; i += 1) {
  if (mode === 'append') {
    const body = `${'x'.repeat(size)} ${worker}-${i}`;
    await appendEntry(ctx, { at: 'now', command: 'comment', ref: `s-${worker}`, card: 't-1', piece: null, landing: null, args: { body, i } });
  } else if (mode === 'cli') {
    const file = join(root, `w${worker}-${i}.md`);
    writeFileSync(file, `${'y'.repeat(size)} ${worker}-${i}`);
    const { code, out } = await main(['comment', ref, '--body-file', file], ctx);
    if (code !== 0 || !out.startsWith('queued: ')) throw new Error(`exit ${code}: ${out}`);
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
