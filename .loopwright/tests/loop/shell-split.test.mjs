import { describe, it, expect } from 'vitest';
import { shellCommands } from '../../loop/lib/worker/shell-split.mjs';

const SEPARATED = 'a 1; b 2 & c 3 | d 4 && e 5 || f 6\ng 7';

describe('shellCommands, the commands of a line', () => {
  it.each([
    ['a plain command', 'git status -s', [['git', 'status', '-s']]],
    ['an empty line', '   ', []],
    ['each of ; & | && || and a line break', SEPARATED, [['a', '1'], ['b', '2'], ['c', '3'], ['d', '4'], ['e', '5'], ['f', '6'], ['g', '7']]],
    ['a line continuation', 'git \\\n status', [['git', 'status']]],
    ['single quotes, whole', "echo 'a; b | c'", [['echo', 'a; b | c']]],
    ['double quotes, whole', 'echo "a; b && c"', [['echo', 'a; b && c']]],
    ['a quote inside a word', 'echo a"b c"d', [['echo', 'ab cd']]],
    ['an escaped space and an escaped quote', 'echo a\\ b \\"c', [['echo', 'a b', '"c']]],
    ['an empty quoted word', "echo ''", [['echo', '']]],
    ['an unterminated quote, to the end', "echo 'a; b", [['echo', 'a; b']]],
    ['a subshell', '(a 1; b 2) && c 3', [['a', '1'], ['b', '2'], ['c', '3']]],
    ['a brace group, with the braces as words', '{ a 1; }', [['{', 'a', '1'], ['}']]],
    ['${VAR}, which is not a group', 'echo ${HOME}', [['echo', '${HOME}']]],
    ['a comment, up to the line break', "a 1 # it's; b 2\nc 3", [['a', '1'], ['c', '3']]],
    ['a $ before a quote still splits the words right', "$'a b' $\"c\" $x", [['$a b', '$c', '$x']]],
    ['a & at the very start', '& a 1', [['a', '1']]],
    ['a backslash at the very end, in quotes and out', 'echo "a\\\n echo b\\', [['echo', 'a echo b\\']]],
    ['a # inside a word, which is no comment', 'echo a#b', [['echo', 'a#b']]],
  ])('%s', (_name, line, expected) => {
    expect(shellCommands(line)).toEqual(expected);
  });
});

describe('shellCommands, what runs inside a command', () => {
  it.each([
    ['$(...) unquoted', 'echo $(a 1)', [['echo', '$'], ['a', '1']]],
    ['$(...) in double quotes', 'echo "x $(a 1; b 2) y"', [['a', '1'], ['b', '2'], ['echo', 'x  y']]],
    ['$(...) nested in double quotes', 'echo "$(a "$(b 2)")"', [['b', '2'], ['a', ''], ['echo', '']]],
    ['backticks', 'echo `a 1`', [['a', '1'], ['echo', '']]],
    ['backticks in double quotes', 'echo "`a 1`"', [['a', '1'], ['echo', '']]],
    ['nested, escaped backticks', 'echo `a \\`b 2\\``', [['b', '2'], ['a', ''], ['echo', '']]],
    ['<(...)', 'diff <(a 1) <(b 2)', [['diff', '<'], ['a', '1'], ['<'], ['b', '2']]],
    ['a single quote does not look inside', "echo '$(a 1)'", [['echo', '$(a 1)']]],
    ['a heredoc with a quoted delimiter: the body is text, after the <<', "cat <<'EOF'\n$(a 1) don't\nEOF\nb 2", [['cat', '<<', "$(a 1) don't"], ['b', '2']]],
    ['a heredoc with a bare delimiter: the body is text too', 'cat <<EOF\n$(a 1) don\'t\nEOF\nb 2', [['cat', '<<', "$(a 1) don't"], ['b', '2']]],
    ['a heredoc inside $(...) in double quotes, as in a commit message', 'git commit -m "$(cat <<\'EOF\'\nit\'s done\nEOF\n)"\nc 3', [['cat', '<<', "it's done"], ['git', 'commit', '-m', ''], ['c', '3']]],
  ])('%s', (_name, line, expected) => {
    expect(shellCommands(line)).toEqual(expect.arrayContaining(expected));
    expect(shellCommands(line)).toHaveLength(expected.length);
  });

  it('keeps the redirection with its & in one word, so that it does not start a command', () => {
    expect(shellCommands('a 1 2>&1 | b 2 &>log')).toEqual([['a', '1', '2>&1'], ['b', '2'], ['>log']]);
  });

  it('puts the body of each heredoc after its own <<', () => {
    expect(shellCommands('cat <<A <<B | wc\none\nA\ntwo\nB\nz 1')).toEqual([['cat', '<<', 'one', '<<', 'two'], ['wc'], ['z', '1']]);
  });

  it('never throws on odd input', () => {
    const odd = ['$(', '"$(', '`', '"`', '<<', '<<EOF', 'a <<-', '\\', '(((', ')))', '"\\', "'", '$(('];
    odd.forEach((line) => expect(Array.isArray(shellCommands(line))).toBe(true));
  });
});
