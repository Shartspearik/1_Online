'use strict';

const http = require('http');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT || 8080);
const PUBLIC_DIR = path.join(__dirname, 'public');
const TICK_RATE = 30;
const SNAPSHOT_RATE = 20;
const WORLD_W = 1400;
const WORLD_H = 900;
const MAX_PLAYERS_PER_ROOM = 8;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml'
};

const server = http.createServer((req, res) => {
  let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (urlPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size, players: clients.size, uptime: Math.round(process.uptime()) }));
    return;
  }
  if (urlPath === '/') urlPath = '/index.html';
  const filePath = path.normalize(path.join(PUBLIC_DIR, urlPath));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=3600'
    });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server });
const rooms = new Map();
const clients = new Map();

function id() {
  return crypto.randomBytes(4).toString('hex');
}

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function dist2(a, b) { const dx = a.x - b.x; const dy = a.y - b.y; return dx * dx + dy * dy; }
function rand(a, b) { return a + Math.random() * (b - a); }
function safeText(value, fallback, maxLen) {
  const text = String(value || '').replace(/[<>]/g, '').trim().slice(0, maxLen);
  return text || fallback;
}

function getRoom(code) {
  const key = safeText(code, 'test', 24).toLowerCase();
  if (!rooms.has(key)) {
    rooms.set(key, {
      code: key,
      players: new Map(),
      projectiles: new Map(),
      orbs: [],
      nextProjectile: 1,
      nextOrb: 1,
      tick: 0,
      lastSnapshot: 0
    });
  }
  const room = rooms.get(key);
  while (room.orbs.length < 24) spawnOrb(room);
  return room;
}

function spawnOrb(room) {
  const types = [
    { type: 'energy', r: 9, value: 10 },
    { type: 'heal', r: 11, value: 20 },
    { type: 'boost', r: 10, value: 1 }
  ];
  const pick = Math.random() < 0.78 ? types[0] : (Math.random() < 0.65 ? types[1] : types[2]);
  room.orbs.push({
    id: room.nextOrb++,
    x: rand(70, WORLD_W - 70),
    y: rand(70, WORLD_H - 70),
    r: pick.r,
    type: pick.type,
    value: pick.value,
    spin: rand(0, Math.PI * 2)
  });
}

function send(ws, payload) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(payload));
}

function broadcast(room, payload) {
  const msg = JSON.stringify(payload);
  for (const p of room.players.values()) {
    if (p.ws.readyState === p.ws.OPEN) p.ws.send(msg);
  }
}

function playerPublic(p) {
  return {
    id: p.id,
    name: p.name,
    x: Math.round(p.x),
    y: Math.round(p.y),
    angle: Number(p.angle.toFixed(3)),
    hp: Math.round(p.hp),
    maxHp: p.maxHp,
    score: p.score,
    kills: p.kills,
    color: p.color,
    dash: Number(p.dash.toFixed(2)),
    alive: p.alive,
    lastSeq: p.inputSeq
  };
}

function snapshot(room) {
  return {
    t: 'state',
    now: Date.now(),
    world: { w: WORLD_W, h: WORLD_H },
    youSee: room.players.size,
    players: [...room.players.values()].map(playerPublic),
    projectiles: [...room.projectiles.values()].map(b => ({
      id: b.id,
      owner: b.owner,
      x: Math.round(b.x),
      y: Math.round(b.y),
      vx: Math.round(b.vx),
      vy: Math.round(b.vy),
      r: b.r,
      color: b.color
    })),
    orbs: room.orbs.map(o => ({ id: o.id, x: Math.round(o.x), y: Math.round(o.y), r: o.r, type: o.type }))
  };
}

const colors = ['#2ee6ff', '#ff4fd8', '#fff06a', '#77ff7b', '#b16cff', '#ff8b3d', '#58ffbc', '#ff5f6d'];

wss.on('connection', (ws, req) => {
  const cid = id();
  const client = { id: cid, ws, room: null, player: null, connectedAt: Date.now(), ip: req.socket.remoteAddress };
  clients.set(cid, client);
  send(ws, { t: 'hello', id: cid, server: 'Koyeb Neon Duel' });

  ws.on('message', raw => {
    let msg;
    try { msg = JSON.parse(String(raw)); } catch { return; }

    if (msg.t === 'ping') {
      send(ws, { t: 'pong', time: msg.time, serverTime: Date.now() });
      return;
    }

    if (msg.t === 'join') {
      const room = getRoom(msg.room);
      if (room.players.size >= MAX_PLAYERS_PER_ROOM) {
        send(ws, { t: 'error', message: 'Комната заполнена. Создай другую комнату.' });
        return;
      }
      if (client.room) leave(client);
      const taken = new Set([...room.players.values()].map(p => p.color));
      const color = colors.find(c => !taken.has(c)) || colors[Math.floor(Math.random() * colors.length)];
      const player = {
        id: cid,
        ws,
        name: safeText(msg.name, 'Player', 18),
        room: room.code,
        x: rand(160, WORLD_W - 160),
        y: rand(140, WORLD_H - 140),
        angle: 0,
        hp: 100,
        maxHp: 100,
        score: 0,
        kills: 0,
        color,
        alive: true,
        respawnAt: 0,
        dash: 1,
        dashCd: 0,
        shootCd: 0,
        boostUntil: 0,
        inputSeq: 0,
        input: { up: false, down: false, left: false, right: false, mx: 0, my: 0, shoot: false, dash: false }
      };
      client.room = room;
      client.player = player;
      room.players.set(cid, player);
      send(ws, { t: 'joined', id: cid, room: room.code, world: { w: WORLD_W, h: WORLD_H } });
      broadcast(room, { t: 'notice', message: `${player.name} вошёл в комнату ${room.code}` });
      return;
    }

    if (msg.t === 'input' && client.player) {
      const p = client.player;
      p.inputSeq = Number(msg.seq || 0);
      p.input.up = !!msg.up;
      p.input.down = !!msg.down;
      p.input.left = !!msg.left;
      p.input.right = !!msg.right;
      p.input.shoot = !!msg.shoot;
      p.input.dash = !!msg.dash;
      p.input.mx = Number(msg.mx || 0);
      p.input.my = Number(msg.my || 0);
      p.angle = Number.isFinite(msg.angle) ? msg.angle : p.angle;
    }
  });

  ws.on('close', () => {
    leave(client);
    clients.delete(cid);
  });
});

function leave(client) {
  if (!client.room || !client.player) return;
  const room = client.room;
  const name = client.player.name;
  room.players.delete(client.id);
  broadcast(room, { t: 'notice', message: `${name} вышел` });
  if (room.players.size === 0) rooms.delete(room.code);
  client.room = null;
  client.player = null;
}

function updateRoom(room, dt) {
  room.tick++;
  while (room.orbs.length < 24) spawnOrb(room);

  for (const p of room.players.values()) {
    if (!p.alive) {
      if (Date.now() >= p.respawnAt) {
        p.alive = true;
        p.hp = p.maxHp;
        p.x = rand(160, WORLD_W - 160);
        p.y = rand(140, WORLD_H - 140);
      }
      continue;
    }

    p.shootCd = Math.max(0, p.shootCd - dt);
    p.dashCd = Math.max(0, p.dashCd - dt);
    p.dash = p.dashCd <= 0 ? 1 : Math.max(0, p.dashCd / 1.4);

    let ax = 0, ay = 0;
    if (p.input.left) ax -= 1;
    if (p.input.right) ax += 1;
    if (p.input.up) ay -= 1;
    if (p.input.down) ay += 1;
    const len = Math.hypot(ax, ay) || 1;
    ax /= len; ay /= len;

    let speed = Date.now() < p.boostUntil ? 315 : 245;
    if (p.input.dash && p.dashCd <= 0 && (ax || ay)) {
      speed = 740;
      p.dashCd = 1.4;
    }
    p.x = clamp(p.x + ax * speed * dt, 28, WORLD_W - 28);
    p.y = clamp(p.y + ay * speed * dt, 28, WORLD_H - 28);

    if (p.input.shoot && p.shootCd <= 0) {
      const a = p.angle;
      const bulletSpeed = 720;
      const bid = room.nextProjectile++;
      room.projectiles.set(bid, {
        id: bid,
        owner: p.id,
        x: p.x + Math.cos(a) * 28,
        y: p.y + Math.sin(a) * 28,
        vx: Math.cos(a) * bulletSpeed,
        vy: Math.sin(a) * bulletSpeed,
        r: 6,
        life: 0.9,
        damage: 18,
        color: p.color
      });
      p.shootCd = 0.19;
    }

    for (let i = room.orbs.length - 1; i >= 0; i--) {
      const o = room.orbs[i];
      const rr = (o.r + 24) * (o.r + 24);
      if (dist2(p, o) < rr) {
        room.orbs.splice(i, 1);
        if (o.type === 'energy') p.score += o.value;
        if (o.type === 'heal') p.hp = Math.min(p.maxHp, p.hp + o.value);
        if (o.type === 'boost') p.boostUntil = Date.now() + 4500;
      }
    }
  }

  for (const [bid, b] of room.projectiles.entries()) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
    if (b.life <= 0 || b.x < -50 || b.y < -50 || b.x > WORLD_W + 50 || b.y > WORLD_H + 50) {
      room.projectiles.delete(bid);
      continue;
    }
    for (const p of room.players.values()) {
      if (!p.alive || p.id === b.owner) continue;
      if (dist2(p, b) < (p.id === b.owner ? 0 : 30 * 30)) {
        p.hp -= b.damage;
        room.projectiles.delete(bid);
        if (p.hp <= 0) {
          p.alive = false;
          p.respawnAt = Date.now() + 1600;
          const killer = room.players.get(b.owner);
          if (killer) {
            killer.kills += 1;
            killer.score += 50;
          }
          broadcast(room, { t: 'notice', message: `${p.name} уничтожен` });
        }
        break;
      }
    }
  }

  const now = Date.now();
  if (now - room.lastSnapshot >= 1000 / SNAPSHOT_RATE) {
    room.lastSnapshot = now;
    broadcast(room, snapshot(room));
  }
}

let last = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  for (const room of rooms.values()) updateRoom(room, dt);
}, 1000 / TICK_RATE);

server.listen(PORT, '0.0.0.0', () => {
  console.log('===========================================');
  console.log('  Koyeb Neon Duel server started');
  console.log(`  Local: http://localhost:${PORT}`);
  console.log('  Health: /health');
  console.log('===========================================');
});
