'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const menu = document.getElementById('menu');
const hud = document.getElementById('hud');
const help = document.getElementById('help');
const statusEl = document.getElementById('status');
const feed = document.getElementById('feed');
const playBtn = document.getElementById('play');
const nameInput = document.getElementById('name');
const roomInput = document.getElementById('room');
const roomLabel = document.getElementById('roomLabel');
const pingEl = document.getElementById('ping');
const playersEl = document.getElementById('players');
const scoreEl = document.getElementById('score');

let W = 1, H = 1, DPR = 1;
let ws = null;
let myId = null;
let joined = false;
let roomCode = 'test';
let world = { w: 1400, h: 900 };
let state = { players: [], projectiles: [], orbs: [] };
let lastStateAt = 0;
let ping = 0;
let seq = 0;
let camera = { x: 0, y: 0 };
let mouse = { x: 0, y: 0, down: false };
const keys = new Set();
const particles = [];

function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = Math.floor(innerWidth);
  H = Math.floor(innerHeight);
  canvas.width = Math.floor(W * DPR);
  canvas.height = Math.floor(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function wsUrl() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}`;
}

function addMsg(text) {
  const div = document.createElement('div');
  div.className = 'msg';
  div.textContent = text;
  feed.prepend(div);
  while (feed.children.length > 5) feed.lastChild.remove();
  setTimeout(() => div.remove(), 5200);
}

function connect() {
  if (ws && ws.readyState === WebSocket.OPEN) ws.close();
  statusEl.textContent = 'Подключение...';
  ws = new WebSocket(wsUrl());

  ws.addEventListener('open', () => {
    statusEl.textContent = 'Соединение есть. Входим в комнату...';
    roomCode = (roomInput.value || 'test').trim().toLowerCase();
    ws.send(JSON.stringify({ t: 'join', name: nameInput.value || 'Player', room: roomCode }));
  });

  ws.addEventListener('message', ev => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg.t === 'hello') myId = msg.id;
    if (msg.t === 'joined') {
      myId = msg.id;
      joined = true;
      world = msg.world || world;
      menu.classList.add('hidden');
      hud.classList.remove('hidden');
      help.classList.remove('hidden');
      roomLabel.textContent = msg.room;
      addMsg(`Ты вошёл в комнату ${msg.room}`);
    }
    if (msg.t === 'state') {
      state = msg;
      world = msg.world || world;
      playersEl.textContent = String(msg.youSee || msg.players.length);
      const me = getMe();
      if (me) scoreEl.textContent = String(me.score);
      lastStateAt = performance.now();
    }
    if (msg.t === 'notice') addMsg(msg.message);
    if (msg.t === 'pong') {
      ping = Math.max(0, Math.round(performance.now() - msg.time));
      pingEl.textContent = String(ping);
    }
    if (msg.t === 'error') {
      statusEl.textContent = msg.message;
      addMsg(msg.message);
    }
  });

  ws.addEventListener('close', () => {
    joined = false;
    menu.classList.remove('hidden');
    hud.classList.add('hidden');
    help.classList.add('hidden');
    statusEl.textContent = 'Соединение закрыто. Нажми войти снова.';
  });

  ws.addEventListener('error', () => {
    statusEl.textContent = 'Ошибка WebSocket. Проверь деплой/ссылку.';
  });
}

playBtn.addEventListener('click', connect);

window.addEventListener('keydown', e => {
  keys.add(e.code);
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
window.addEventListener('mousedown', e => { if (e.button === 0) mouse.down = true; });
window.addEventListener('mouseup', e => { if (e.button === 0) mouse.down = false; });
window.addEventListener('contextmenu', e => e.preventDefault());

function getMe() { return state.players.find(p => p.id === myId); }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }

setInterval(() => {
  if (!ws || ws.readyState !== WebSocket.OPEN || !joined) return;
  const me = getMe();
  const wx = camera.x + mouse.x;
  const wy = camera.y + mouse.y;
  const angle = me ? Math.atan2(wy - me.y, wx - me.x) : 0;
  ws.send(JSON.stringify({
    t: 'input',
    seq: ++seq,
    up: keys.has('KeyW') || keys.has('ArrowUp'),
    down: keys.has('KeyS') || keys.has('ArrowDown'),
    left: keys.has('KeyA') || keys.has('ArrowLeft'),
    right: keys.has('KeyD') || keys.has('ArrowRight'),
    shoot: mouse.down,
    dash: keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Space'),
    mx: wx,
    my: wy,
    angle
  }));
}, 1000 / 30);

setInterval(() => {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: 'ping', time: performance.now() }));
}, 900);

function drawGrid() {
  ctx.save();
  ctx.translate(-camera.x, -camera.y);
  ctx.strokeStyle = 'rgba(46,230,255,.055)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= world.w; x += 70) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, world.h); ctx.stroke();
  }
  for (let y = 0; y <= world.h; y += 70) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(world.w, y); ctx.stroke();
  }
  const g = ctx.createRadialGradient(world.w / 2, world.h / 2, 20, world.w / 2, world.h / 2, Math.max(world.w, world.h));
  g.addColorStop(0, 'rgba(46,230,255,.055)');
  g.addColorStop(1, 'rgba(255,79,216,.035)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, world.w, world.h);
  ctx.strokeStyle = 'rgba(255,255,255,.17)';
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, world.w, world.h);
  ctx.restore();
}

function glowCircle(x, y, r, color, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowBlur = 24;
  ctx.shadowColor = color;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawOrb(o, t) {
  const x = o.x - camera.x, y = o.y - camera.y;
  const color = o.type === 'heal' ? '#77ff7b' : (o.type === 'boost' ? '#fff06a' : '#2ee6ff');
  const pulse = Math.sin(t / 300 + o.id) * 2;
  ctx.save();
  ctx.shadowBlur = 18; ctx.shadowColor = color;
  ctx.strokeStyle = color; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, o.r + pulse, 0, Math.PI * 2); ctx.stroke();
  ctx.globalAlpha = .34;
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, Math.max(3, o.r - 4), 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawPlayer(p, t) {
  const x = p.x - camera.x, y = p.y - camera.y;
  const color = p.color;
  const deadAlpha = p.alive ? 1 : .28;
  ctx.save();
  ctx.globalAlpha = deadAlpha;
  ctx.translate(x, y);
  ctx.rotate(p.angle);
  ctx.shadowBlur = 28; ctx.shadowColor = color;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(32, 0); ctx.lineTo(-18, -22); ctx.lineTo(-10, 0); ctx.lineTo(-18, 22); ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(5,8,18,.9)';
  ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, 19 + Math.sin(t / 180) * 2, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = deadAlpha;
  ctx.font = '700 13px Segoe UI, Arial';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#eef9ff';
  ctx.fillText(p.name, x, y - 42);
  const bw = 54;
  ctx.fillStyle = 'rgba(0,0,0,.45)';
  ctx.fillRect(x - bw/2, y - 35, bw, 6);
  ctx.fillStyle = p.hp > 35 ? '#77ff7b' : '#ff5f6d';
  ctx.fillRect(x - bw/2, y - 35, bw * Math.max(0, p.hp / p.maxHp), 6);
  ctx.restore();
}

function drawProjectiles() {
  for (const b of state.projectiles) {
    const x = b.x - camera.x, y = b.y - camera.y;
    glowCircle(x, y, b.r, b.color || '#fff06a', 1);
  }
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }
}

function drawParticles() {
  for (const p of particles) glowCircle(p.x - camera.x, p.y - camera.y, p.r, p.color, Math.max(0, p.life));
}

function drawBackgroundScreen(t) {
  ctx.clearRect(0, 0, W, H);
  const bg = ctx.createRadialGradient(W * .5, H * .48, 40, W * .5, H * .48, Math.max(W, H));
  bg.addColorStop(0, '#101b35'); bg.addColorStop(0.55, '#070b17'); bg.addColorStop(1, '#02030a');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.globalAlpha = .22;
  for (let i = 0; i < 34; i++) {
    const x = (i * 97 + t * .018) % (W + 160) - 80;
    const y = (i * 53 + Math.sin(t / 800 + i) * 40) % (H + 120) - 60;
    glowCircle(x, y, 2 + (i % 4), i % 2 ? '#2ee6ff' : '#ff4fd8', .7);
  }
  ctx.restore();
}

let prev = performance.now();
function frame(t) {
  const dt = Math.min(.05, (t - prev) / 1000);
  prev = t;
  updateParticles(dt);

  if (!joined) {
    drawBackgroundScreen(t);
    requestAnimationFrame(frame);
    return;
  }

  const me = getMe();
  if (me) {
    camera.x = lerp(camera.x, clamp(me.x - W / 2, 0, Math.max(0, world.w - W)), 0.18);
    camera.y = lerp(camera.y, clamp(me.y - H / 2, 0, Math.max(0, world.h - H)), 0.18);
  }

  drawBackgroundScreen(t);
  drawGrid();
  for (const o of state.orbs) drawOrb(o, t);
  drawProjectiles();
  for (const p of state.players) drawPlayer(p, t);
  drawParticles();

  if (me) {
    const wx = camera.x + mouse.x;
    const wy = camera.y + mouse.y;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,.16)';
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 10]);
    ctx.beginPath();
    ctx.moveTo(me.x - camera.x, me.y - camera.y);
    ctx.lineTo(wx - camera.x, wy - camera.y);
    ctx.stroke();
    ctx.restore();
  }

  const stale = performance.now() - lastStateAt;
  if (stale > 1800) {
    ctx.save();
    ctx.fillStyle = 'rgba(255,95,109,.92)';
    ctx.font = '900 20px Segoe UI, Arial';
    ctx.textAlign = 'center';
    ctx.fillText('Связь с сервером тормозит...', W / 2, 90);
    ctx.restore();
  }

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
