// Serves the game and passes messages between the big screen and the phones.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { randomInt } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { MAX_FIGHTERS } from './js/combat.js';

const FILES = new Map([
  ['/', 'index.html'], ['/index.html', 'index.html'], ['/style.css', 'style.css'],
  ['/controller.html', 'controller.html'], ['/js/main.js', 'js/main.js'],
  ['/js/combat.js', 'js/combat.js'], ['/js/ai.js', 'js/ai.js'], ['/js/controller.js', 'js/controller.js'], ['/js/net.js', 'js/net.js'],
  ['/js/arena.js', 'js/arena.js'], ['/js/models.js', 'js/models.js'],
  ['/js/music.js', 'js/music.js'], ['/js/entrance.js', 'js/entrance.js'],
]);
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript' };

// The address other devices on the same Wi-Fi can reach.
function lanAddress() {
  const all = Object.values(networkInterfaces()).flat().filter((n) => n.family === 'IPv4' && !n.internal);
  return (all.find((n) => n.address.startsWith('192.168.')) || all.find((n) => n.address.startsWith('10.')) || all[0])?.address || 'localhost';
}

export function startServer(port = Number(process.env.PORT) || 8000) {
  const rooms = new Map(); // code -> { screen, pads: [ws|null, ws|null] }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    try {
      if (url.pathname === '/qr') {
        const svg = await QRCode.toString(url.searchParams.get('text') || '', { type: 'svg', margin: 2 });
        res.writeHead(200, { 'content-type': 'image/svg+xml' });
        return res.end(svg);
      }
      const file = FILES.get(url.pathname);
      if (!file) { res.writeHead(404); return res.end('Not found'); }
      const body = await readFile(new URL(file, import.meta.url));
      res.writeHead(200, { 'content-type': TYPES[file.split('.').pop()], 'cache-control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(400);
      res.end('Bad request');
    }
  });

  const send = (ws, message) => ws?.readyState === 1 && ws.send(JSON.stringify(message));

  function joinUrl(req, code) {
    let host = req.headers.host;
    if (/^(localhost|127\.|\[::1\])/.test(host)) host = `${lanAddress()}:${server.address().port}`;
    const proto = req.headers['x-forwarded-proto']?.split(',')[0] === 'https' ? 'https' : 'http';
    return `${proto}://${host}/controller.html?room=${code}`;
  }

  const wss = new WebSocketServer({ server, maxPayload: 2048 });
  wss.on('connection', (ws, req) => {
    const url = new URL(req.url, 'http://x');
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});

    if (url.searchParams.get('role') === 'screen') {
      let code;
      do code = String(randomInt(100000, 1000000)); while (rooms.has(code));
      const room = { screen: ws, pads: Array(MAX_FIGHTERS).fill(null) };
      rooms.set(code, room);
      send(ws, { type: 'room', code, url: joinUrl(req, code) });
      ws.on('message', (raw) => {
        try {
          const { to, data } = JSON.parse(raw);
          send(room.pads[to], data);
        } catch { /* ignore bad messages */ }
      });
      ws.on('close', () => {
        rooms.delete(code);
        room.pads.forEach((p) => p?.close(4001, 'screen left'));
      });
      return;
    }

    const room = rooms.get(url.searchParams.get('room'));
    if (!room) return ws.close(4000, 'no such game');
    const slot = room.pads.indexOf(null);
    if (slot < 0) return ws.close(4002, 'game full');
    room.pads[slot] = ws;
    send(ws, { type: 'joined', slot });
    send(room.screen, { type: 'join', slot });
    ws.on('message', (raw) => {
      try { send(room.screen, { type: 'pad', slot, data: JSON.parse(raw) }); } catch { /* ignore */ }
    });
    ws.on('close', () => {
      room.pads[slot] = null;
      send(room.screen, { type: 'leave', slot });
    });
  });

  // Drop phones that went to sleep or walked away.
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
  }, 5000);
  server.on('close', () => clearInterval(heartbeat));

  return new Promise((resolve) => server.listen(port, () => {
    resolve({ server, wss, port: server.address().port });
  }));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { port } = await startServer();
  console.log(`\nNo Pain No Gain is running.\n  Big screen: http://localhost:${port}\n  Phones:     scan the QR code on that screen (same Wi-Fi)\n`);
}
