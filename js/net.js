// Links the big screen and the phones. Two ways to do it:
//  - through server.js over WebSocket, when the game is served by it;
//  - directly (WebRTC, using the free PeerJS service to introduce the two
//    sides) on static hosting such as GitHub Pages.

import { MAX_FIGHTERS } from './combat.js';

const PREFIX = 'nopain-nogain-';
const PEERJS = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js';
const QRGEN = 'https://cdn.jsdelivr.net/npm/qrcode-generator@2.0.4/dist/qrcode.js';
const STATIC_HOST = location.hostname.endsWith('.github.io') || new URLSearchParams(location.search).has('p2p');
const socketUrl = (query) => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/?${query}`;

const loadScript = (src) => new Promise((resolve, reject) => {
  const el = document.createElement('script');
  el.src = src;
  el.onload = resolve;
  el.onerror = reject;
  document.head.append(el);
});
const newPeer = (id) => (id ? new window.Peer(id, window.PEER_OPTIONS) : new window.Peer(window.PEER_OPTIONS));

// Direct links do not always notice a phone that locked or left, so both
// sides ping every 2 s and give up after 8 s of silence.
function watch(conn, onData, onGone) {
  let heard = Date.now(), gone = false;
  const end = () => {
    if (gone) return;
    gone = true;
    clearInterval(timer);
    conn.close();
    onGone();
  };
  const timer = setInterval(() => {
    if (Date.now() - heard > 8000) end();
    else if (conn.open) conn.send({ type: 'ping' });
  }, 2000);
  conn.on('data', (data) => {
    heard = Date.now();
    if (data?.type !== 'ping') onData(data);
  });
  conn.on('close', end);
  conn.on('error', end);
}

// on: room(joinUrl, qrImageUrl), join(slot), data(slot, message), leave(slot), lost()
export function hostScreen(on) {
  let send = () => {};
  const link = { send: (slot, data) => send(slot, data) };

  function viaServer() {
    let ws, welcomed = false;
    try { ws = new WebSocket(socketUrl('role=screen')); } catch { return; }
    send = (to, data) => ws.readyState === 1 && ws.send(JSON.stringify({ to, data }));
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === 'room') { welcomed = true; on.room(m.url, '/qr?text=' + encodeURIComponent(m.url)); }
      else if (m.type === 'join') on.join(m.slot);
      else if (m.type === 'leave') on.leave(m.slot);
      else if (m.type === 'pad') on.data(m.slot, m.data);
    };
    ws.onclose = () => {
      on.lost();
      if (welcomed) setTimeout(viaServer, 2000);
    };
  }

  async function direct() {
    try { await Promise.all([loadScript(PEERJS), loadScript(QRGEN)]); } catch { return; }
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 900000 + 100000);
    const conns = Array(MAX_FIGHTERS).fill(null);
    const peer = newPeer(PREFIX + code);
    send = (slot, data) => conns[slot]?.open && conns[slot].send(data);
    peer.on('open', () => {
      const url = new URL(`controller.html?room=${code}&p2p=1`, location.href).href;
      const qr = window.qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      on.room(url, qr.createDataURL(6, 12));
    });
    peer.on('connection', (conn) => conn.on('open', () => {
      const slot = conns.indexOf(null);
      if (slot < 0) {
        conn.send({ type: 'full' });
        setTimeout(() => conn.close(), 500);
        return;
      }
      conns[slot] = conn;
      watch(conn, (data) => on.data(slot, data), () => { conns[slot] = null; on.leave(slot); });
      conn.send({ type: 'joined', slot });
      on.join(slot);
    }));
    peer.on('disconnected', () => setTimeout(() => !peer.destroyed && peer.reconnect(), 2000));
    peer.on('error', (e) => { if (e.type === 'unavailable-id') { peer.destroy(); direct(); } });
  }

  // A plain file server has no WebSocket to offer; the screen then stays keyboard-only
  // unless the address ends in ?p2p.
  if (STATIC_HOST) direct();
  else if (location.protocol.startsWith('http')) viaServer();
  return link;
}

// on: data(message), closed(reason) where reason is 'full', 'gone' or 'retry'
export function joinPad(room, on) {
  const p2p = new URLSearchParams(location.search).has('p2p');
  let send = () => {};
  const link = { send: (data) => send(data) };

  function viaServer() {
    const ws = new WebSocket(socketUrl(`role=pad&room=${encodeURIComponent(room)}`));
    send = (data) => ws.readyState === 1 && ws.send(JSON.stringify(data));
    ws.onmessage = (e) => on.data(JSON.parse(e.data));
    ws.onclose = (e) => {
      const reason = e.code === 4002 ? 'full' : e.code === 4000 || e.code === 4001 ? 'gone' : 'retry';
      on.closed(reason);
      if (reason !== 'gone') setTimeout(viaServer, 1500);
    };
  }

  async function direct() {
    try { await loadScript(PEERJS); } catch { on.closed('retry'); setTimeout(direct, 3000); return; }
    const peer = newPeer();
    let done = false, full = false;
    const retry = (reason) => {
      if (done) return;
      done = true;
      peer.destroy();
      on.closed(reason);
      setTimeout(direct, reason === 'retry' ? 1500 : 5000);
    };
    peer.on('open', () => {
      const conn = peer.connect(PREFIX + room, { reliable: true });
      send = (data) => conn.open && conn.send(data);
      conn.on('open', () => watch(conn, (data) => {
        if (data.type === 'full') full = true;
        else on.data(data);
      }, () => retry(full ? 'full' : 'retry')));
      setTimeout(() => { if (!conn.open) retry('retry'); }, 10000);
    });
    peer.on('error', (e) => retry(e.type === 'peer-unavailable' ? 'gone' : 'retry'));
  }

  if (p2p) direct(); else viaServer();
  return link;
}
