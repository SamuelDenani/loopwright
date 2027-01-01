import { describe, it, expect, afterEach, vi } from 'vitest';
import { startBoard, send } from '../support/fake-board.mjs';

const opened = [];
const open = async (options) => {
  const board = await startBoard(options);
  opened.push(board);
  return board;
};
afterEach(async () => {
  for (const board of opened.splice(0)) await board.close().catch(() => {});
});

describe('fake board modes', () => {
  it('reports the version it was given', async () => {
    const board = await open({ version: '2.273.0' });
    expect((await send(board, 'GET', '/api/version')).body.current).toBe('2.273.0');
  });

  it('answers HTML for everything in html mode, and redirects in redirect mode', async () => {
    const board = await open({ mode: 'html' });
    const html = await fetch(`${board.url}/api/version`);
    expect([html.status, html.headers.get('content-type')]).toEqual([200, 'text/html']);
    board.mode = 'redirect';
    const moved = await fetch(`${board.url}/api/version`, { redirect: 'manual' });
    expect([moved.status, moved.headers.get('location')]).toEqual([302, '/elsewhere']);
  });

  it('never answers in silent mode', async () => {
    const board = await open({ mode: 'silent' });
    const controller = new AbortController();
    let answered = false;
    const pending = fetch(`${board.url}/api/version`, { signal: controller.signal }).then(() => (answered = true), (error) => error);
    await vi.waitFor(() => expect(board.requests).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 100));
    controller.abort();
    expect([answered, await pending]).toEqual([false, expect.any(Error)]);
  });

  it('dropNext writes and then hangs up, once', async () => {
    const board = await open();
    board.dropNext();
    await expect(send(board, 'POST', '/api/tasks', { title: 'A' })).rejects.toThrow();
    expect(board.book.cards).toHaveLength(1);
    expect((await send(board, 'POST', '/api/tasks', { title: 'B' })).status).toBe(200);
  });

  it('stops and comes back on the same address', async () => {
    const board = await open();
    const { url } = board;
    await board.stop();
    await expect(send(board, 'GET', '/api/version')).rejects.toThrow();
    await board.restart();
    expect(board.url).toBe(url);
    expect((await send(board, 'GET', '/api/version')).status).toBe(200);
  });
});

describe('fake board violations', () => {
  const bad = [
    ['a DELETE', 'DELETE', '/api/tasks/t-1', undefined, /DELETE/],
    ['remove: true', 'POST', '/api/tasks/t-1/subtasks', { id: 's-1', remove: true }, /remove/],
    ['takeover', 'POST', '/api/tasks/t-1/claim', { by: 'x', takeover: true }, /takeover/],
    ['force', 'POST', '/api/tasks/t-1', { force: true }, /force/],
    ['allowOpenSubtasks', 'POST', '/api/tasks/t-1', { allowOpenSubtasks: true }, /allowOpenSubtasks/],
    ['detach in the sessions route', 'POST', '/api/tasks/t-1/sessions', { detach: 's-1' }, /detach/],
    ['remove in the links route', 'POST', '/api/tasks/t-1/links', { remove: 'l-1' }, /remove/],
    ['a write of repo', 'POST', '/api/tasks/t-1', { repo: 'a/b' }, /repo/],
  ];

  it.each(bad)('records %s and close() rejects', async (_name, method, path, body, pattern) => {
    const board = await open();
    await send(board, method, path, body);
    expect(board.violations).toHaveLength(1);
    await expect(board.close()).rejects.toThrow(pattern);
  });

  it('close() resolves when nothing forbidden was sent', async () => {
    const board = await open();
    await send(board, 'POST', '/api/tasks', { title: 'Fine', detail: 'ok' });
    await expect(board.close()).resolves.toBeUndefined();
  });
});
