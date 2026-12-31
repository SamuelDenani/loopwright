import { describe, it, expect } from 'vitest';
import { guardReason } from '../../loop/lib/worker/guard-rules.mjs';

const bash = (command) => ({ tool_name: 'Bash', tool_input: { command } });
const mcp = (tool, input = {}) => ({ tool_name: `mcp__agentistics__agentistics_${tool}`, tool_input: input });
const LOOP = '.loopwright/loop/cli.mjs';
const TRACKER = '.loopwright/tracker/cli.mjs';
const KILL = 'agentop session kill x';

const REFUSED_COMMANDS = [
  ['session claude', 'agentop session claude --bg --json -p "do it"'],
  ['session batch', 'agentop session batch --session a'],
  ['kill', KILL],
  ['retire', 'agentop session retire x --json'],
  ['a bare agentop', 'agentop'],
  ['a flag before the verb', 'agentop --on host session kill x'],
  ['an absolute path to agentop', '/usr/local/bin/agentop session kill x'],
  ['a quoted name', `'agentop' session kill x`],
  ['a name with a backslash', '\\agentop session kill x'],
  ['a compound command: &&', `git status && ${KILL}`],
  ['a compound command: ;', `agentop session list; ${KILL}`],
  ['a compound command: a pipe', `echo x | ${KILL}`],
  ['a line break', `ls\n${KILL}`],
  ['a subshell', `(${KILL})`],
  ['a brace group', `{ ${KILL}; }`],
  ['a function with the keyword', `function f { ${KILL}; }; f`],
  ['a function with parentheses', `f() { ${KILL}; }; f`],
  ['busybox', `busybox sh -c '${KILL}'`],
  ['$(...) in double quotes', `echo "$(${KILL})"`],
  ['$(...) nested in double quotes', `echo "a $(echo "$(${KILL})")"`],
  ['backticks', `echo \`${KILL}\``],
  ['<(...)', `cat <(${KILL})`],
  ['a heredoc body that expands', `cat <<EOF\n$(${KILL})\nEOF`],
  ['a leading assignment', `X=1 ${KILL}`],
  ['a leading redirection', `>/tmp/log ${KILL}`],
  ['a leading redirection with &', `>&2 ${KILL}`],
  ['a leading redirection with its own word', `2> /tmp/log ${KILL}`],
  ['then', `if true; then ${KILL}; fi`],
  ['a negation', `! ${KILL}`],
  ['time', `time ${KILL}`],
  ['a loop', `for i in 1 2; do ${KILL}; done`],
  ['an ANSI-C quoted name', `$'agentop' session kill x`],
  ['a locale quoted name', `$"agentop" session kill x`],
  ['a name in capitals (a case-insensitive disk finds it)', 'AGENTOP session kill x'],
  ['time with an option', `time -p ${KILL}`],
  ['/usr/bin/time', `/usr/bin/time -v ${KILL}`],
  ['coproc', `coproc ${KILL}`],
  ['a pipe into a shell', `echo "${KILL}" | sh`],
  ['a pipe into a shell with options', `echo "${KILL}" | bash -e -x`],
  ['a pipe into a shell with -s', `echo "${KILL}" | bash -s -- a`],
  ['a here-string into a shell', `bash <<< "${KILL}"`],
  ['a heredoc into a shell', `sh <<'EOF'\n${KILL}\nEOF`],
  ['a shell with nothing to run', 'bash'],
  ['a comment that hides a quote', `echo # it's\n${KILL}\n#'`],
  ...['env', 'command', 'exec', 'nohup', 'sudo', 'xargs', 'nice', 'timeout 5', 'npx', 'bunx', 'setsid', 'stdbuf -o0'].map((wrapper) => [`the wrapper ${wrapper}`, `${wrapper} ${KILL}`]),
  ['a wrapper with options and an assignment', `env -i FOO=1 nice -n 5 ${KILL}`],
  ['a wrapper of a wrapper', `sudo -u root xargs -n1 ${KILL}`],
  ['env -S', `env -S '${KILL}'`],
  ['find -exec', `find . -name x -exec ${KILL} \\;`],
  ['sh -c', `sh -c '${KILL}'`],
  ['bash -lc', `bash -lc "${KILL}"`],
  ['zsh -c', `zsh -c '${KILL}'`],
  ['fish -c', `fish -c '${KILL}'`],
  ['sh -c in a wrapper', `xargs sh -c '${KILL}'`],
  ['sh -c in sh -c', `sh -c "sh -c '${KILL}'"`],
  ['eval, quoted', `eval "${KILL}"`],
  ['eval, words', `eval ${KILL}`],
  ['run, with agentop under it', `agentop run -- ${KILL}`],
  ['run, with a shell under it', `agentop run --rm -- bash -c '${KILL}'`],
  ['run, with a wrapper under it', `agentop run --rm -- env ${KILL}`],
  ['run, without --', 'agentop run npm test'],
  ['the loop CLI: ledger', `node ${LOOP} ledger dispatch 61 d14`],
  ['the loop CLI: worker open', `node ${LOOP} worker open d14 --rfc 32`],
  ['the loop CLI: worker close', `node ${LOOP} worker close d14`],
  ['the loop CLI: worker alone', `node ${LOOP} worker`],
  ['the loop CLI: no command', `node ${LOOP}`],
  ['the loop CLI, by an absolute path and an option', `node --no-warnings /w/${LOOP} ledger return d14`],
  ['the loop CLI, from its own folder', 'cd .loopwright/loop && node cli.mjs ledger x'],
  ['the loop CLI, in a wrapper', `env FOO=1 node ${LOOP} worker open d14`],
  ['the loop CLI, run by agentop', `agentop run -- node ${LOOP} ledger x`],
  ['the loop CLI, as a program', `./${LOOP} ledger x`],
  ['the tracker CLI: create', `node ${TRACKER} create --title x`],
  ['the tracker CLI: comment', `node ${TRACKER} comment 5 --body x`],
  ['the tracker CLI, in a wrapper', `xargs node ${TRACKER} close`],
];

const PASSED_COMMANDS = [
  ['session list', 'agentop session list'],
  ['session list --json', 'agentop session list --json'],
  ['session ls', 'agentop session ls --all'],
  ['run, with a test', 'agentop run --rm -- npm test'],
  ['run, with a harmless command', 'agentop run --rm -- env FOO=1 node --test'],
  ['run, with the return of the worker', `agentop run -- node ${LOOP} worker return d14 --input -`],
  ['grep for the word', 'grep agentop src'],
  ['a commit that mentions it', 'git commit -m "agentop session kill"'],
  ['echo that mentions it', `echo ${KILL}`],
  ['a file that is called so', 'cat docs/agentop.md && git add .loopwright/loop/cli.mjs'],
  ['a commit with a heredoc that mentions it', `git commit -m "$(cat <<'EOF'\nfix: do not run ${KILL}\n\nit's done\nEOF\n)"`],
  ['a heredoc that is not expanded', `cat <<'EOF'\n$(${KILL})\nEOF`],
  ['a single-quoted $( )', `echo '$(${KILL})'`],
  ['a comment', `ls # ${KILL}`],
  ['a plain test run', 'npm test && git status --short'],
  ['a wrapper of something else', 'env FOO=1 sudo -n ls'],
  ['sh -c of something else', 'sh -c "echo hi"'],
  ['command -v of it', 'command -v agentop'],
  ['which of it', 'which agentop'],
  ['a script', 'bash run.sh'],
  ['a script with options', 'bash -e -x run.sh --flag'],
  ['time of a test run', 'time -p npm test'],
  ['node of something else', 'node script.js agentop'],
  ['find without -exec of it', 'find . -name agentop'],
  ...['survey', 'commands', 'shortcuts', 'brief x', 'answer x', 'status', 'next', 'paths', 'ready', 'pr-body', 'audit'].map((command) => [`the loop CLI: ${command}`, `node ${LOOP} ${command}`]),
  ...['return d14 --input -', 'check', 'status', 'guard'].map((command) => [`the loop CLI: worker ${command}`, `node ${LOOP} worker ${command}`]),
  ['the loop CLI with its input piped', `echo '{}' | node ${LOOP} worker return d14 --input -`],
  ['the loop CLI by an absolute path', `node /w/${LOOP} status`],
  ...['which', 'check', 'show 5', 'text 5', 'trailer 5'].map((command) => [`the tracker CLI: ${command}`, `node ${TRACKER} ${command}`]),
];

describe('guardReason, Bash', () => {
  it.each(REFUSED_COMMANDS)('refuses %s', (_name, command) => {
    expect(guardReason(bash(command))).toEqual(expect.any(String));
  });

  it.each(PASSED_COMMANDS)('passes %s', (_name, command) => {
    expect(guardReason(bash(command))).toBeNull();
  });

  it('says what it refused, what is allowed, and what to do instead', () => {
    const reason = guardReason(bash(`git status && ${KILL}`));
    expect(reason).toContain('agentop session kill');
    expect(reason).toContain('agentop session list');
    expect(reason).toContain('worker return');
    expect(reason).toContain('leader');
    expect(reason).not.toMatch(/[^ -~]/);
  });

  it('names the loop command that is the leader\'s', () => {
    expect(guardReason(bash(`node ${LOOP} ledger dispatch 1 d1`))).toContain('ledger');
  });

  it('every refusal ends with the way on', () => {
    for (const [, command] of REFUSED_COMMANDS) expect(guardReason(bash(command))).toMatch(/worker return[^]*leader/);
  });
});

describe('guardReason, what is not Bash', () => {
  it.each(['Agent', 'Task', 'Workflow'])('refuses %s', (tool_name) => {
    expect(guardReason({ tool_name, tool_input: {} })).toContain('worker return');
  });

  it.each(['tasks', 'task', 'task_statuses', 'task_types', 'task_next', 'task_activity', 'live_delivery', 'delivery_calendar', 'task_queue', 'session_groups', 'sessions', 'summary', 'projects', 'repos', 'costs', 'plan_limits', 'harnesses', 'harness_models'])('passes the reading tool %s', (tool) => {
    expect(guardReason(mcp(tool))).toBeNull();
  });

  it.each(['block', 'question', 'notice'])('passes a session message of kind %s', (kind) => {
    expect(guardReason(mcp('session_message', { to: 'x', kind, body: 'hi' }))).toBeNull();
  });

  it.each([['handback'], ['HANDBACK'], [undefined], [5], ['other']])('refuses a session message of kind %s', (kind) => {
    expect(guardReason(mcp('session_message', { to: 'x', kind, body: 'hi', awaiting: 'y' }))).toContain('worker return');
  });

  it('refuses a session message with no input', () => {
    expect(guardReason({ tool_name: 'mcp__agentistics__agentistics_session_message' })).toEqual(expect.any(String));
  });

  it.each(['task_create', 'task_status', 'task_comment', 'task_claim', 'task_edit', 'task_queue_answer', 'session_leads', 'session_role', 'session_kill', 'session_hold_x', 'brand_new_tool_of_tomorrow', ''])('refuses the tool %s, which is not on the list', (tool) => {
    expect(guardReason(mcp(tool))).toContain('worker return');
  });

  it.each([
    ['mcp__plugin_agentistics_board__agentistics_tasks', null],
    ['mcp__plugin_agentistics_board__agentistics_task_create', 'string'],
    ['mcp__other__agentistics_task_create', 'string'],
    ['mcp__agentistics', 'string'],
    ['mcp__github__create_issue', null],
    ['Read', null],
    ['Edit', null],
  ])('%s', (tool_name, expected) => {
    expect(guardReason({ tool_name, tool_input: {} })).toEqual(expected === null ? null : expect.any(String));
  });
});

describe('guardReason, a payload it cannot read', () => {
  it.each([
    [undefined], [null], ['text'], [5], [[]], [{}], [{ tool_name: 5 }], [{ tool_name: '' }],
    [{ tool_name: 'Bash' }], [{ tool_name: 'Bash', tool_input: null }], [{ tool_name: 'Bash', tool_input: 'ls' }],
    [{ tool_name: 'Bash', tool_input: {} }], [{ tool_name: 'Bash', tool_input: { command: '' } }], [{ tool_name: 'Bash', tool_input: { command: ['ls'] } }],
    [{ tool_name: 'Bash', tool_input: { command: '"$(echo '.repeat(20000) } }],
  ])('refuses the payload %# and does not throw', (payload) => {
    const reason = guardReason(payload);
    expect(reason).toEqual(expect.any(String));
    expect(reason).toContain('worker return');
  });
});
