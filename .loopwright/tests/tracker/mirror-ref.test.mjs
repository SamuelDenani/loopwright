import { describe, it, expect } from 'vitest';
import { markerLine, markerOf, mirrorRefusal } from '../../tracker/lib/marker.mjs';
import { TrackerError } from '../../tracker/lib/errors.mjs';

describe('the marker', () => {
  const line = markerLine('s-3c4d');
  const issue = (author_association, body = `Some text\n\n${line}\n`) => ({ body, author_association });

  it('writes the line', () => {
    expect(line).toBe('Mirror of agentask:s-3c4d. The status is on the board.');
  });

  it.each(['OWNER', 'MEMBER', 'COLLABORATOR'])('reads it from %s', (a) => {
    expect(markerOf(issue(a))).toBe('s-3c4d');
  });

  it.each(['CONTRIBUTOR', 'FIRST_TIMER', 'FIRST_TIME_CONTRIBUTOR', 'MANNEQUIN', 'NONE', undefined])(
    'ignores it from %s',
    (a) => {
      expect(markerOf(issue(a))).toBeNull();
    },
  );

  it('is null without a body', () => {
    expect(markerOf(issue('OWNER', null))).toBeNull();
  });

  it('counts only the last non-blank line', () => {
    expect(markerOf(issue('OWNER', `${line}\nmore text\n`))).toBeNull();
  });

  it('needs a [ts]-… ref', () => {
    expect(markerOf(issue('OWNER', markerLine('x-3c4d')))).toBeNull();
  });

  it('reads CRLF line ends and trailing spaces', () => {
    expect(markerOf(issue('OWNER', `text\r\n\r\n${line}  \r\n\r\n`))).toBe('s-3c4d');
  });

  it('refuses with code 1 and names the ref', () => {
    const e = mirrorRefusal('42', 's-3c4d');
    expect(e).toBeInstanceOf(TrackerError);
    expect(e.code).toBe(1);
    expect(e.message).toBe('#42 mirrors s-3c4d. Use s-3c4d.');
  });
});
