/** `--rfc <N> --task <id>`, the two numbers that `loop ready` and `loop pr-body` take, and nothing else: or null. */
import { takeFlag } from '../onboard-io.mjs';

const whole = (value) => /^[1-9]\d*$/.test(value ?? '');

export function taskArgs(argv) {
  const { rest: other, value: rfc } = takeFlag(argv, '--rfc');
  const { rest, value: task } = takeFlag(other, '--task');
  return rest.length > 0 || !whole(rfc) || !whole(task) ? null : { rfc: Number(rfc), task: Number(task) };
}
