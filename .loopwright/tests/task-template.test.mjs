/** The task form: what /execute-issue reads from an issue that it made. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'yaml';

const fields = Object.fromEntries(parse(readFileSync(resolve(import.meta.dirname, '../../.github/ISSUE_TEMPLATE/task.yml'), 'utf8')).body.map((one) => [one.id, one.attributes]));

describe('the task issue form', () => {
  it('has the Paths and the Areas that the loop reads, and Steps for what used to be Path', () => {
    expect(['paths', 'areas', 'steps'].map((id) => fields[id]?.label)).toEqual(['Paths', 'Areas', 'Steps']);
  });

  it('shows the shape of a criterion as the placeholder of its field', () => {
    expect(fields.acceptance.placeholder).toBe('- [ ] **A1** action → effect\n      Check: how someone verifies it');
  });
});
