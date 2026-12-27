import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { startServer } from '../server.js';

const connect = (port, query) => {
  const ws = new WebSocket(`ws://localhost:${port}/?${query}`);
  const queue = [], waiting = [];
  ws.on('message', (raw) => { const m = JSON.parse(raw); waiting.length ? waiting.shift()(m) : queue.push(m); });
  ws.next = () => (queue.length ? Promise.resolve(queue.shift()) : new Promise((r) => waiting.push(r)));
  ws.closed = new Promise((r) => ws.on('close', r));
  return ws;
};

test('relays between the screen and four phones, and turns away a fifth', async () => {
  const { server, wss, port } = await startServer(0);
  try {
    const screen = connect(port, 'role=screen');
    const { code, url } = await screen.next();
    assert.ok(url.endsWith(`/controller.html?room=${code}`));
    const one = connect(port, `role=pad&room=${code}`);
    assert.deepEqual(await one.next(), { type: 'joined', slot: 0 });
    assert.deepEqual(await screen.next(), { type: 'join', slot: 0 });
    const two = connect(port, `role=pad&room=${code}`);
    assert.equal((await two.next()).slot, 1);
    await screen.next();
    for (const slot of [2, 3]) {
      assert.equal((await connect(port, `role=pad&room=${code}`).next()).slot, slot);
      await screen.next();
    }
    assert.equal(await connect(port, `role=pad&room=${code}`).closed, 4002);

    two.send(JSON.stringify({ type: 'press', action: 'punch' }));
    assert.deepEqual(await screen.next(), { type: 'pad', slot: 1, data: { type: 'press', action: 'punch' } });
    screen.send(JSON.stringify({ to: 0, data: { type: 'buzz', ms: 60 } }));
    assert.deepEqual(await one.next(), { type: 'buzz', ms: 60 });
    one.close();
    assert.deepEqual(await screen.next(), { type: 'leave', slot: 0 });
  } finally {
    wss.clients.forEach((c) => c.terminate());
    server.close();
  }
});

test('gives phones an https link when hosted behind a proxy', async () => {
  const { server, wss, port } = await startServer(0);
  try {
    const screen = new WebSocket(`ws://localhost:${port}/?role=screen`, { headers: { host: 'game.example.com', 'x-forwarded-proto': 'https' } });
    const message = await new Promise((r) => screen.once('message', (raw) => r(JSON.parse(raw))));
    assert.equal(message.url, `https://game.example.com/controller.html?room=${message.code}`);
  } finally {
    wss.clients.forEach((c) => c.terminate());
    server.close();
  }
});

test('serves only the game files', async () => {
  const { server, port } = await startServer(0);
  try {
    const get = async (path) => (await fetch(`http://localhost:${port}${path}`)).status;
    assert.equal(await get('/controller.html'), 200);
    assert.equal(await get('/qr?text=hello'), 200);
    assert.equal(await get('/package.json'), 404);
    assert.equal(await get('/..%2f..%2fetc/passwd'), 404);
  } finally {
    server.close();
  }
});
