// Comet Cove Kart Cup — an original 8-kart, 5-lap seaside grand prix.
// Race seven AI rivals around the island circuit: grab item boxes (Turbo
// Chili, Bubble Shield, Honey Puddle, Seagull Swoop, Comet Dash), drift
// through corners to charge a boost, and cross the finish line first.
// Keyboard: WASD/arrows drive, Shift drifts, Space/E uses your item.
// Mouse: hold to accelerate, move left/right of centre to steer, click to race.
import { Track, WORLD, TRACK_WIDTH } from './track.js';
import { Sound } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const W = 1280, H = 720, LAPS = 5;
let scale = 1, offX = 0, offY = 0;
function resize() {
  canvas.width = innerWidth * devicePixelRatio;
  canvas.height = innerHeight * devicePixelRatio;
  scale = Math.min(canvas.width / W, canvas.height / H);
  offX = (canvas.width - W * scale) / 2;
  offY = (canvas.height - H * scale) / 2;
}
addEventListener('resize', resize); resize();

const track = new Track();
const sound = new Sound();
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
let rngState = (parseInt(params.get('seed') || '7', 10) * 2654435761) >>> 0;
const rnd = () => (rngState = (rngState * 1664525 + 1013904223) >>> 0) / 4294967296;

const RACERS = [
  { name: 'YOU', color: '#ffcf3f', suit: '#e63b2e', skill: 1 },
  { name: 'MIRA', color: '#ff5d8f', suit: '#7b2d8b', skill: 0.905 },
  { name: 'OTTO', color: '#3fa7ff', suit: '#123a6e', skill: 0.915 },
  { name: 'PIP', color: '#39d98a', suit: '#14663c', skill: 0.965 },
  { name: 'ZARA', color: '#b388ff', suit: '#4a2a7a', skill: 0.955 },
  { name: 'HUGO', color: '#ff8c42', suit: '#8a3b12', skill: 0.945 },
  { name: 'LENA', color: '#4dd0e1', suit: '#0f5b66', skill: 0.935 },
  { name: 'BORO', color: '#f2f2f2', suit: '#333a44', skill: 0.925 },
];
const ITEMS = {
  chili: { label: 'TURBO CHILI', icon: '🌶', color: '#ff5a3c' },
  bubble: { label: 'BUBBLE SHIELD', icon: '🫧', color: '#6fd8ff' },
  honey: { label: 'HONEY PUDDLE', icon: '🍯', color: '#ffb84d' },
  gull: { label: 'SEAGULL SWOOP', icon: '🕊', color: '#eef4f8' },
  comet: { label: 'COMET DASH', icon: '★', color: '#ffe27a' },
};

let state = 'title'; // title | countdown | race | finish
let karts = [], boxes = [], puddles = [], particles = [], floaters = [];
let raceTime = 0, countdown = 0, lastBeep = 9, banner = '', bannerT = 0;
let camera = { x: WORLD.w / 2, y: WORLD.h / 2, zoom: 0.42 };
let shake = 0, finishedOrder = [];
const keys = {};
let mouse = { x: W / 2, y: H / 2, down: false, seen: false };

function makeKart(def, slot) {
  const row = Math.floor(slot / 2), lat = slot % 2 ? 48 : -48;
  const idx = -26 - row * 34;
  const p = track.pointAt(idx, lat);
  return {
    ...def, slot, x: p.x, y: p.y, angle: p.angle, speed: 0,
    idx: ((idx % track.n) + track.n) % track.n, progress: idx, lateral: lat,
    lap: 1, lapStart: 0, lapTimes: [], bestLap: null, item: null, itemT: 0,
    boost: 0, shield: 0, spin: 0, slow: 0, drift: 0, driftDir: 0, offroad: false,
    lane: lat * 0.7, lanePhase: rnd() * 9, finished: false, finishTime: null,
    place: slot + 1, wheel: 0, aiUseAt: 0,
  };
}
function resetRace() {
  // Player starts 4th on the grid so there is a field to fight through.
  const order = [1, 2, 3, 0, 4, 5, 6, 7];
  karts = order.map((ri, slot) => makeKart(RACERS[ri], slot));
  boxes = [];
  for (const row of track.itemRows)
    for (const lat of [-58, 0, 58]) {
      const p = track.pointAt(row, lat);
      boxes.push({ x: p.x, y: p.y, idx: row, lat, active: true, respawn: 0, spin: rnd() * 9 });
    }
  puddles = []; particles = []; floaters = []; finishedOrder = [];
  raceTime = 0; banner = ''; bannerT = 0;
  updatePlaces();
}
const player = () => karts.find(k => k.name === 'YOU');

function updatePlaces() {
  const sorted = [...karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  sorted.forEach((k, i) => k.place = i + 1);
  return sorted;
}
function grantItem(k) {
  // Catch-up weighting: leaders mostly get defence, trailers get speed.
  const r = rnd();
  if (k.place === 1) k.item = r < 0.45 ? 'honey' : r < 0.8 ? 'bubble' : 'chili';
  else if (k.place <= 3) k.item = r < 0.4 ? 'chili' : r < 0.65 ? 'gull' : r < 0.85 ? 'bubble' : 'honey';
  else if (k.place <= 6) k.item = r < 0.45 ? 'chili' : r < 0.7 ? 'gull' : r < 0.88 ? 'comet' : 'bubble';
  else k.item = r < 0.5 ? 'comet' : r < 0.85 ? 'chili' : 'gull';
  k.itemT = 0;
  if (k === player()) { sound.pickup(); floater(k.x, k.y - 46, ITEMS[k.item].label + '!', ITEMS[k.item].color); }
}
function useItem(k) {
  if (!k.item || k.spin > 0) return;
  const item = k.item; k.item = null;
  if (item === 'chili') { k.boost = Math.max(k.boost, 1.6); if (k === player()) sound.boost(); }
  if (item === 'comet') { k.boost = Math.max(k.boost, 3.4); k.shield = Math.max(k.shield, 3.4); if (k === player()) sound.boost(); }
  if (item === 'bubble') k.shield = Math.max(k.shield, 8);
  if (item === 'honey') {
    puddles.push({ x: k.x - Math.cos(k.angle) * 52, y: k.y - Math.sin(k.angle) * 52, r: 34, life: 22, owner: k });
    if (k === player()) floater(k.x, k.y - 46, 'HONEY DROPPED', '#ffb84d');
  }
  if (item === 'gull') {
    const ahead = karts.filter(o => o !== k && !o.finished && o.progress > k.progress)
      .sort((a, b) => a.progress - b.progress)[0];
    if (ahead) {
      if (ahead.shield > 0) { ahead.shield = 0; floater(ahead.x, ahead.y - 46, 'BLOCKED!', '#6fd8ff'); }
      else { ahead.slow = 2.6; floater(ahead.x, ahead.y - 46, '🕊 SEAGULL!', '#ffffff'); if (ahead === player()) { sound.spin(); shake = 8; } }
      for (let i = 0; i < 14; i++) particles.push(feather(ahead.x, ahead.y));
    }
  }
}
function feather(x, y) {
  return { x, y, vx: (rnd() - 0.5) * 160, vy: -40 - rnd() * 90, life: 0.9, r: 4 + rnd() * 4, color: '#ffffff', grav: 160 };
}
function floater(x, y, text, color) { floaters.push({ x, y, text, color, life: 1.6 }); }

function stepKart(k, dt, input) {
  const near = track.nearest(k.x, k.y, k.idx);
  let delta = near.index - k.idx;
  if (delta > track.n / 2) delta -= track.n;
  if (delta < -track.n / 2) delta += track.n;
  k.progress += delta; k.idx = near.index; k.lateral = near.lateral;
  k.offroad = Math.abs(near.lateral) > TRACK_WIDTH / 2 - 6;
  const newLap = Math.min(LAPS, Math.floor(Math.max(0, k.progress) / track.n) + 1);
  if (newLap > k.lap && !k.finished) {
    const lt = raceTime - k.lapStart;
    if (k.lapStart > 0 || k.lap > 1) { k.lapTimes.push(lt); k.bestLap = k.bestLap ? Math.min(k.bestLap, lt) : lt; }
    k.lapStart = raceTime; k.lap = newLap;
    if (k === player()) {
      banner = newLap === LAPS ? 'FINAL LAP!' : 'LAP ' + newLap;
      bannerT = 2.2; sound.beep(true);
      statusEl.textContent = banner;
    }
  }
  if (!k.finished && k.progress >= LAPS * track.n) {
    k.finished = true; k.finishTime = raceTime; finishedOrder.push(k);
    if (k === player()) {
      state = 'finish'; sound.fanfare(); sound.engineSet(0, false);
      statusEl.textContent = 'Finished in place ' + k.place;
    }
  }
  k.boost = Math.max(0, k.boost - dt);
  k.shield = Math.max(0, k.shield - dt);
  k.slow = Math.max(0, k.slow - dt);
  if (k.spin > 0) {
    k.spin -= dt; k.speed = Math.max(0, k.speed - 700 * dt);
    k.angle += 11 * dt;
  } else {
    const top = (k.boost > 0 ? 735 : 525) * (k.offroad ? 0.52 : 1) * (k.slow > 0 ? 0.55 : 1);
    if (input.gas) k.speed += (k.boost > 0 ? 620 : 430) * dt;
    if (input.brake) k.speed -= 620 * dt;
    k.speed -= k.speed * (input.gas ? 0.22 : 0.85) * dt;
    k.speed = Math.max(-130, Math.min(top, k.speed));
    const steerAuthority = 2.55 * Math.min(1, Math.abs(k.speed) / 240) * (k.speed < 0 ? -1 : 1);
    const drifting = input.drift && Math.abs(input.steer) > 0.25 && k.speed > 300 && !k.offroad;
    if (drifting) {
      if (k.driftDir === 0) k.driftDir = Math.sign(input.steer);
      k.drift += dt;
      k.angle += steerAuthority * 1.35 * input.steer * dt;
      if (rnd() < 0.75) particles.push(smoke(k));
    } else {
      if (k.drift > 0.55 && k.driftDir !== 0) { // release the drift: mini-turbo
        k.boost = Math.max(k.boost, k.drift > 1.3 ? 1.15 : 0.65);
        if (k === player()) { sound.boost(); floater(k.x, k.y - 46, 'DRIFT BOOST!', '#ffd166'); }
      }
      k.drift = 0; k.driftDir = 0;
      k.angle += steerAuthority * input.steer * dt;
    }
  }
  k.x += Math.cos(k.angle) * k.speed * dt;
  k.y += Math.sin(k.angle) * k.speed * dt;
  k.x = Math.max(50, Math.min(WORLD.w - 50, k.x));
  k.y = Math.max(50, Math.min(WORLD.h - 50, k.y));
  k.wheel += k.speed * dt * 0.06;
  if (k.boost > 0 && rnd() < 0.9) particles.push(flame(k));
  if (k.offroad && Math.abs(k.speed) > 180 && rnd() < 0.5) particles.push(dust(k));
}
function smoke(k) {
  return { x: k.x - Math.cos(k.angle) * 26 + (rnd() - 0.5) * 22, y: k.y - Math.sin(k.angle) * 26 + (rnd() - 0.5) * 22,
    vx: -Math.cos(k.angle) * 40, vy: -Math.sin(k.angle) * 40 - 24, life: 0.65, r: 7 + rnd() * 8, color: 'rgba(240,244,248,0.75)', grav: -30 };
}
function flame(k) {
  const col = k.shield > 0 && k.boost > 2 ? '#7df9ff' : (rnd() < 0.5 ? '#ff8c42' : '#ffd166');
  return { x: k.x - Math.cos(k.angle) * 34, y: k.y - Math.sin(k.angle) * 34,
    vx: -Math.cos(k.angle) * 260 + (rnd() - 0.5) * 60, vy: -Math.sin(k.angle) * 260 + (rnd() - 0.5) * 60,
    life: 0.34, r: 8 + rnd() * 9, color: col, grav: 0 };
}
function dust(k) {
  return { x: k.x + (rnd() - 0.5) * 34, y: k.y + (rnd() - 0.5) * 34, vx: (rnd() - 0.5) * 70, vy: -30 - rnd() * 50,
    life: 0.7, r: 6 + rnd() * 8, color: 'rgba(150,220,140,0.8)', grav: 60 };
}

function aiInput(k, dt) {
  const look = 34 + Math.abs(k.speed) * 0.10;
  const lane = Math.sin(raceTime * 0.35 + k.lanePhase) * 46;
  const target = track.pointAt(k.idx + look, lane);
  let da = Math.atan2(target.y - k.y, target.x - k.x) - k.angle;
  while (da > Math.PI) da -= Math.PI * 2;
  while (da < -Math.PI) da += Math.PI * 2;
  const curve = track.at(k.idx + 42).curve;
  // Mild rubber-banding keeps the pack honest but beatable.
  const gap = (player().progress - k.progress) / track.n;
  const pace = k.skill * (1 + Math.max(-0.035, Math.min(0.05, gap * 0.09)));
  const cornerSpeed = 545 * pace * (1 - Math.min(0.52, curve * 0.62));
  const input = {
    steer: Math.max(-1, Math.min(1, da * 2.4)),
    gas: k.speed < cornerSpeed,
    brake: k.speed > cornerSpeed + 95,
    drift: curve > 0.62 && k.speed > 380,
  };
  if (k.item) {
    k.itemT += dt;
    if (k.itemT > 1.2 + (k.slot % 3) * 0.7) useItem(k);
  }
  return input;
}
function playerInput() {
  let steer = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
  let gas = !!(keys.ArrowUp || keys.KeyW);
  if (mouse.down && state === 'race') {
    gas = true;
    steer = Math.max(-1, Math.min(1, (mouse.x - W / 2) / 300));
  }
  return {
    steer, gas,
    brake: !!(keys.ArrowDown || keys.KeyS),
    drift: !!(keys.ShiftLeft || keys.ShiftRight),
  };
}

function collide() {
  for (let i = 0; i < karts.length; i++) for (let j = i + 1; j < karts.length; j++) {
    const a = karts[i], b = karts[j];
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d > 0 && d < 52) {
      const push = (52 - d) / 2, ux = dx / d, uy = dy / d;
      a.x -= ux * push; a.y -= uy * push; b.x += ux * push; b.y += uy * push;
      const rel = Math.abs(a.speed - b.speed);
      if (rel > 60) {
        const slower = a.speed < b.speed ? a : b;
        slower.speed *= 0.82;
        if (a === player() || b === player()) { sound.bump(); shake = Math.max(shake, 5); }
        for (let n = 0; n < 6; n++) particles.push(smoke(slower));
      }
    }
  }
}
function stepRace(dt) {
  raceTime += dt;
  for (const k of karts) stepKart(k, dt, k === player() && !params.get('demo') ? playerInput() : aiInput(k, dt));
  collide();
  for (const box of boxes) {
    if (!box.active) { box.respawn -= dt; if (box.respawn <= 0) box.active = true; continue; }
    box.spin += dt * 2.4;
    for (const k of karts) {
      if (!k.item && !k.finished && Math.hypot(k.x - box.x, k.y - box.y) < 46) {
        box.active = false; box.respawn = 6; grantItem(k); break;
      }
    }
  }
  for (const p of puddles) {
    p.life -= dt;
    for (const k of karts) {
      if (k === p.owner || k.spin > 0 || k.finished) continue;
      if (Math.hypot(k.x - p.x, k.y - p.y) < p.r + 16) {
        if (k.shield > 0) { k.shield = 0; p.life = 0; floater(k.x, k.y - 46, 'BLOCKED!', '#6fd8ff'); }
        else {
          k.spin = 1.15; p.life = 0;
          floater(k.x, k.y - 46, '🍯 HONEY SPIN!', '#ffb84d');
          if (k === player()) { sound.spin(); shake = 9; }
        }
      }
    }
  }
  puddles = puddles.filter(p => p.life > 0);
  updatePlaces();
  const p = player();
  sound.engineSet(Math.abs(p.speed) / 735, state === 'race');
}

// ---------------- rendering ----------------
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function text(str, x, y, size, color = '#fff', align = 'left', weight = 800) {
  ctx.font = `${weight} ${size}px system-ui, "Segoe UI", sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(4,26,40,0.55)';
  ctx.fillText(str, x + 2, y + 3);
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}
function fmtTime(t) {
  if (t == null) return '--:--.-';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}
const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

function drawKart(k) {
  ctx.save(); ctx.translate(k.x, k.y);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(5, 9, 36, 21, k.angle, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(k.angle);
  // wheels
  ctx.fillStyle = '#181d24';
  for (const [wx, wy] of [[20, -24], [20, 24], [-22, -25], [-22, 25]]) {
    rr(wx - 11, wy - 7, 22, 14, 5); ctx.fill();
    ctx.fillStyle = '#c8d2dc'; ctx.beginPath(); ctx.arc(wx, wy, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#181d24';
  }
  // body: nose cone, side pods, rear wing
  ctx.fillStyle = k.color;
  ctx.beginPath();
  ctx.moveTo(40, 0); ctx.quadraticCurveTo(34, -17, 12, -18); ctx.lineTo(-26, -19);
  ctx.quadraticCurveTo(-38, -10, -38, 0); ctx.quadraticCurveTo(-38, 10, -26, 19);
  ctx.lineTo(12, 18); ctx.quadraticCurveTo(34, 17, 40, 0); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = k.suit;
  rr(-6, -21, 26, 9, 4); ctx.fill(); rr(-6, 12, 26, 9, 4); ctx.fill();
  rr(-44, -26, 12, 52, 4); ctx.fill(); // rear wing
  ctx.fillStyle = '#ffffff'; rr(-44, -26, 12, 8, 3); ctx.fill(); rr(-44, 18, 12, 8, 3); ctx.fill();
  // racing stripe + number roundel
  ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(8, -4, 30, 8);
  ctx.beginPath(); ctx.arc(24, 0, 10, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#14202c'; ctx.font = '900 13px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(k.slot + 1), 24, 1);
  // seat, driver suit, arms, helmet with visor
  ctx.fillStyle = '#232a33'; rr(-24, -15, 26, 30, 8); ctx.fill();
  ctx.fillStyle = k.suit;
  ctx.beginPath(); ctx.ellipse(-9, 0, 14, 13, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = k.suit; ctx.lineWidth = 8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-4, -11); ctx.lineTo(12, -10); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-4, 11); ctx.lineTo(12, 10); ctx.stroke();
  ctx.strokeStyle = '#14181f'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(14, 0, 10, -1.2, 1.2); ctx.stroke(); // steering wheel
  ctx.fillStyle = k.color;
  ctx.beginPath(); ctx.arc(-10, 0, 13.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.fillRect(-23, -3.5, 26, 7);
  ctx.fillStyle = '#10222f';
  ctx.beginPath(); ctx.ellipse(-2, 0, 6.5, 9.5, 0, -1.25, 1.25); ctx.fill(); // visor
  ctx.restore();
  if (k.shield > 0) {
    ctx.save(); ctx.translate(k.x, k.y);
    const pulse = 1 + Math.sin(raceTime * 7 + k.slot) * 0.05;
    ctx.strokeStyle = 'rgba(111,216,255,0.9)'; ctx.lineWidth = 4;
    ctx.fillStyle = 'rgba(111,216,255,0.16)';
    ctx.beginPath(); ctx.arc(0, 0, 52 * pulse, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 44 * pulse, -2.4, -1.4); ctx.stroke();
    ctx.restore();
  }
  if (k === player()) {
    const bob = Math.sin(raceTime * 5) * 4;
    ctx.fillStyle = '#ffd166';
    ctx.strokeStyle = 'rgba(90,50,0,0.8)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(k.x, k.y - 58 + bob); ctx.lineTo(k.x - 13, k.y - 80 + bob); ctx.lineTo(k.x + 13, k.y - 80 + bob);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  } else {
    text(k.name, k.x, k.y - 52, 15, 'rgba(255,255,255,0.95)', 'center', 800);
  }
}
function drawBox(b) {
  if (!b.active) return;
  const bob = Math.sin(b.spin * 1.6) * 5;
  ctx.save(); ctx.translate(b.x, b.y + bob);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(0, 30 - bob, 26, 9, 0, 0, Math.PI * 2); ctx.fill();
  const grad = ctx.createLinearGradient(-24, -24, 24, 24);
  grad.addColorStop(0, '#ffe27a'); grad.addColorStop(0.5, '#ff9f43'); grad.addColorStop(1, '#ff5d8f');
  ctx.rotate(Math.sin(b.spin) * 0.16);
  ctx.fillStyle = grad; rr(-25, -25, 50, 50, 11); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(-25, 0); ctx.lineTo(25, 0); ctx.moveTo(0, -25); ctx.lineTo(0, 25); ctx.stroke();
  text('?', 0, 2, 34, '#ffffff', 'center', 900);
  ctx.restore();
}
function drawWorld(cam) {
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.scale(cam.zoom, cam.zoom); ctx.translate(-cam.x, -cam.y);
  ctx.drawImage(track.canvas, 0, 0);
  for (const p of puddles) {
    ctx.fillStyle = 'rgba(255,170,40,0.9)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y, p.r, p.r * 0.72, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,220,130,0.9)';
    ctx.beginPath(); ctx.ellipse(p.x - 9, p.y - 7, p.r * 0.45, p.r * 0.3, 0.4, 0, Math.PI * 2); ctx.fill();
    text('🍯', p.x, p.y, 26, '#fff', 'center');
  }
  for (const b of boxes) drawBox(b);
  for (const pt of particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, pt.life * 1.8));
    ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const k of [...karts].sort((a, b) => a.y - b.y)) drawKart(k);
  for (const f of floaters) text(f.text, f.x, f.y, 24, f.color, 'center', 900);
  ctx.restore();
}
function panel(x, y, w, h, alpha = 0.72) {
  ctx.fillStyle = `rgba(6,32,52,${alpha})`; rr(x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2; ctx.stroke();
}
function drawMinimap(x, y, w, h) {
  panel(x, y, w, h, 0.66);
  const sx = (w - 26) / WORLD.w, sy = (h - 26) / WORLD.h, s = Math.min(sx, sy);
  const ox = x + (w - WORLD.w * s) / 2, oy = y + (h - WORLD.h * s) / 2;
  ctx.beginPath();
  track.samples.forEach((p, i) => i % 4 ? null : (i ? ctx.lineTo(ox + p.x * s, oy + p.y * s) : ctx.moveTo(ox + p.x * s, oy + p.y * s)));
  ctx.closePath();
  ctx.strokeStyle = '#fdf6ec'; ctx.lineWidth = 9; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.strokeStyle = '#3c4450'; ctx.lineWidth = 5.5; ctx.stroke();
  const s0 = track.at(0);
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(ox + s0.x * s - 5, oy + s0.y * s - 5, 10, 10);
  for (const k of karts) {
    ctx.fillStyle = k.color;
    ctx.strokeStyle = k === player() ? '#ffffff' : 'rgba(0,0,0,0.5)';
    ctx.lineWidth = k === player() ? 3 : 1.5;
    ctx.beginPath(); ctx.arc(ox + k.x * s, oy + k.y * s, k === player() ? 7 : 5.5, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
}
function drawHUD() {
  const p = player(), sorted = updatePlaces();
  panel(18, 16, 232, 104);
  text(ORD[p.place - 1], 42, 52, 52, p.place === 1 ? '#ffd166' : '#ffffff', 'left', 900);
  text('/ 8', 138, 62, 24, '#bfe3f2', 'left', 700);
  text(`LAP ${Math.min(LAPS, p.lap)}/${LAPS}`, 42, 98, 27, '#ffffff', 'left', 900);
  panel(18, 132, 232, 76);
  text('TIME  ' + fmtTime(raceTime), 36, 156, 22, '#ffffff');
  text('BEST  ' + fmtTime(p.bestLap), 36, 186, 20, '#9fd8ef');
  // standings tower
  panel(1042, 16, 220, 196, 0.62);
  text('STANDINGS', 1152, 38, 17, '#ffd166', 'center', 900);
  sorted.forEach((k, i) => {
    const y = 64 + i * 18.5;
    if (k === p) { ctx.fillStyle = 'rgba(255,209,102,0.28)'; rr(1052, y - 9, 200, 18, 6); ctx.fill(); }
    ctx.fillStyle = k.color; ctx.beginPath(); ctx.arc(1068, y, 6, 0, Math.PI * 2); ctx.fill();
    text(`${i + 1}. ${k.name}`, 1082, y, 16, k === p ? '#ffd166' : '#ffffff');
    if (k.finished) text('🏁', 1240, y, 15, '#fff', 'right');
  });
  drawMinimap(1002, 486, 260, 188);
  // item slot
  panel(18, 560, 196, 116);
  text('ITEM  [SPACE]', 116, 584, 16, '#9fd8ef', 'center', 800);
  if (p.item) {
    const it = ITEMS[p.item];
    ctx.fillStyle = it.color; rr(38, 600, 64, 58, 12); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
    text(it.icon, 70, 631, 36, '#fff', 'center');
    const words = it.label.split(' ');
    text(words[0], 112, 620, 19, '#ffffff');
    text(words.slice(1).join(' '), 112, 645, 19, '#ffffff');
  } else {
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.setLineDash([7, 7]); ctx.lineWidth = 3;
    rr(38, 600, 64, 58, 12); ctx.stroke(); ctx.setLineDash([]);
    text('grab a ?', 112, 631, 19, '#bfe3f2');
    text('box!', 112, 652, 19, '#bfe3f2');
  }
  // speedometer
  const kmh = Math.round(Math.abs(p.speed) * 0.42);
  panel(548, 612, 184, 82, 0.62);
  text(String(kmh), 640, 644, 46, p.boost > 0 ? '#ffd166' : '#ffffff', 'center', 900);
  text('km/h', 640, 678, 16, '#9fd8ef', 'center', 700);
  if (p.drift > 0.12) {
    panel(548, 566, 184, 34, 0.62);
    ctx.fillStyle = p.drift > 1.3 ? '#7df9ff' : '#ffd166';
    rr(558, 578, Math.min(164, p.drift * 110), 11, 5); ctx.fill();
    text('DRIFT', 640, 583, 13, '#062034', 'center', 900);
  }
  if (p.offroad && state === 'race') text('OFF TRACK!', W / 2, 92, 30, '#ffb84d', 'center', 900);
  const near = track.nearest(p.x, p.y, p.idx);
  let da = track.at(near.index).angle - p.angle;
  while (da > Math.PI) da -= Math.PI * 2;
  while (da < -Math.PI) da += Math.PI * 2;
  if (Math.abs(da) > 2.2 && p.speed > 60 && state === 'race')
    text('⚠ WRONG WAY ⚠', W / 2, 130, 34, '#ff6b6b', 'center', 900);
  if (bannerT > 0) {
    const pop = 1 + Math.max(0, bannerT - 1.9) * 1.4;
    ctx.save(); ctx.translate(W / 2, 168); ctx.scale(pop, pop);
    text(banner, 0, 0, 64, '#ffd166', 'center', 900);
    ctx.restore();
  }
  text(sound.muted ? 'M: sound off' : 'M: sound · P: pause', 1262, 700, 15, 'rgba(255,255,255,0.75)', 'right', 600);
}
function button(x, y, w, h, label, hot) {
  const hover = mouse.x > x && mouse.x < x + w && mouse.y > y && mouse.y < y + h;
  ctx.fillStyle = hot || hover ? '#ffcf3f' : '#e63b2e';
  rr(x, y, w, h, 18); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4; ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 2, 34, hot || hover ? '#5a2d00' : '#ffffff', 'center', 900);
  return hover;
}
function drawTitle() {
  drawWorld({ x: WORLD.w / 2, y: WORLD.h / 2 + 30, zoom: 0.455 });
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(4,30,54,0.62)'); grad.addColorStop(0.45, 'rgba(4,30,54,0.08)');
  grad.addColorStop(1, 'rgba(4,30,54,0.55)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  text('★ COMET COVE ★', W / 2, 86, 84, '#ffd166', 'center', 900);
  text('K A R T   C U P', W / 2, 152, 56, '#ffffff', 'center', 900);
  text('8 karts · 5 laps · item boxes · drift boosts — cross the line first!', W / 2, 200, 25, '#dff4ff', 'center', 700);
  button(490, 548, 300, 76, '▶  START RACE', false);
  panel(300, 640, 680, 56, 0.66);
  text('WASD / arrows drive · SHIFT drift · SPACE item · or hold mouse & steer', W / 2, 668, 21, '#ffffff', 'center', 700);
}
function drawCountdown() {
  drawWorld(camera); drawHUD();
  const n = Math.ceil(countdown);
  text(countdown > 0.15 ? String(Math.min(3, n)) : 'GO!', W / 2, 300, 150, countdown > 0.15 ? '#ffffff' : '#39d98a', 'center', 900);
  text('On the grid — 4th place. Fight to the front!', W / 2, 410, 28, '#dff4ff', 'center', 700);
}
function drawFinish() {
  drawWorld(camera);
  ctx.fillStyle = 'rgba(4,30,54,0.55)'; ctx.fillRect(0, 0, W, H);
  const sorted = updatePlaces(), p = player();
  text(p.place === 1 ? '🏆 YOU WIN THE CUP!' : '🏁 RACE COMPLETE', W / 2, 74, 62, p.place === 1 ? '#ffd166' : '#ffffff', 'center', 900);
  text(`You finished ${ORD[p.place - 1]} of 8 · time ${fmtTime(p.finishTime)} · best lap ${fmtTime(p.bestLap)}`, W / 2, 124, 26, '#dff4ff', 'center', 700);
  // podium
  const heights = [150, 104, 76], xs = [W / 2, W / 2 - 210, W / 2 + 210], order = [0, 1, 2];
  order.forEach((rank) => {
    const k = sorted[rank], x = xs[rank], h = heights[rank], base = 470;
    ctx.fillStyle = ['#ffcf3f', '#cfd8e3', '#e09a5a'][rank];
    rr(x - 86, base - h, 172, h, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 3; ctx.stroke();
    text(String(rank + 1), x, base - h / 2, 54, '#5a3a00', 'center', 900);
    ctx.save(); ctx.translate(x, base - h - 44); ctx.scale(1.25, 1.25); ctx.translate(-k.x, -k.y);
    const keepAngle = k.angle; k.angle = -Math.PI / 2; drawKart(k); k.angle = keepAngle;
    ctx.restore();
    text(k.name, x, base - h - 104, 26, k === p ? '#ffd166' : '#ffffff', 'center', 900);
    text(fmtTime(k.finishTime), x, base + 26, 20, '#dff4ff', 'center', 700);
  });
  panel(430, 508, 420, 108, 0.7);
  sorted.slice(3).forEach((k, i) => {
    const y = 532 + i * 19;
    ctx.fillStyle = k.color; ctx.beginPath(); ctx.arc(472, y, 6, 0, Math.PI * 2); ctx.fill();
    text(`${i + 4}. ${k.name}`, 490, y, 18, k === p ? '#ffd166' : '#ffffff');
    text(k.finished ? fmtTime(k.finishTime) : 'still racing…', 826, y, 18, '#bfe3f2', 'right');
  });
  button(490, 632, 300, 64, '↻  RACE AGAIN', false);
}

// ---------------- flow, input, staged screenshots ----------------
function startRace() {
  sound.ensure(); sound.engineStart();
  resetRace();
  state = 'countdown'; countdown = 3.4; lastBeep = 9;
  const p = player();
  camera = { x: p.x + 180, y: p.y, zoom: 0.92 };
  statusEl.textContent = 'Countdown';
}
function stageShot(kind) {
  resetRace();
  const place = (k, idx, lat, speed, lap = 1) => {
    const pt = track.pointAt(idx, lat);
    k.x = pt.x; k.y = pt.y; k.angle = pt.angle; k.speed = speed;
    k.idx = ((idx % track.n) + track.n) % track.n;
    k.progress = (lap - 1) * track.n + idx; k.lap = lap;
  };
  const byName = n => karts.find(k => k.name === n);
  if (kind === 'cover') { state = 'title'; raceTime = 4; }
  if (kind === 'race') {
    state = 'race'; raceTime = 31.4; banner = 'LAP 3'; bannerT = 2.1;
    const base = Math.floor(track.n * 0.235);
    place(byName('MIRA'), base + 128, -34, 470, 5);
    place(byName('OTTO'), base + 92, 42, 462, 5);
    place(byName('PIP'), base + 54, -52, 455, 5);
    place(player(), base, 26, 498, 5);
    place(byName('ZARA'), base - 58, -30, 448, 5);
    place(byName('HUGO'), base - 112, 48, 440, 5);
    place(byName('LENA'), base - 168, -44, 432, 5);
    place(byName('BORO'), base - 226, 20, 424, 5);
    player().item = 'chili'; player().bestLap = 12.8; player().lapStart = 25.6;
    player().drift = 0.9;
    for (let i = 0; i < 26; i++) { const pt = smoke(player()); pt.life = 0.3 + rnd() * 0.4; particles.push(pt); }
    camera = { x: player().x + 90, y: player().y - 30, zoom: 0.94 };
  }
  if (kind === 'boost') {
    state = 'race'; raceTime = 52.2; banner = 'FINAL LAP!'; bannerT = 2.1;
    const base = Math.floor(track.n * 0.085);
    place(player(), base, -18, 720, 5);
    place(byName('MIRA'), base - 74, 38, 486, 5);
    place(byName('OTTO'), base - 138, -44, 472, 5);
    place(byName('PIP'), base - 205, 26, 458, 5);
    place(byName('ZARA'), base - 272, -30, 446, 5);
    place(byName('HUGO'), base - 340, 46, 436, 5);
    place(byName('LENA'), base - 408, -40, 426, 5);
    place(byName('BORO'), base - 478, 18, 416, 5);
    player().boost = 2.6; player().shield = 2.6; player().bestLap = 12.6; player().lapStart = 51.0;
    const hp = track.pointAt(base - 96, 44);
    puddles.push({ x: hp.x, y: hp.y, r: 34, life: 20, owner: player() });
    floater(player().x, player().y - 86, '★ COMET DASH!', '#ffe27a');
    for (let i = 0; i < 40; i++) { const f = flame(player()); f.x -= rnd() * 130; f.life = 0.2 + rnd() * 0.3; particles.push(f); }
    camera = { x: player().x + 110, y: player().y - 20, zoom: 0.94 };
  }
  if (kind === 'finish') {
    state = 'finish'; raceTime = 64.4;
    const times = [64.4, 65.9, 67.2, 68.8, 70.5, 72.1, null, null];
    const sortedNames = ['YOU', 'MIRA', 'OTTO', 'PIP', 'ZARA', 'HUGO', 'LENA', 'BORO'];
    sortedNames.forEach((n, i) => {
      const k = byName(n);
      place(k, Math.floor(track.n * 0.06) - i * 40, i % 2 ? 44 : -44, 300, 5);
      k.progress = LAPS * track.n - i * 40;
      k.finished = times[i] != null; k.finishTime = times[i];
    });
    player().bestLap = 12.6;
    camera = { x: player().x + 160, y: player().y, zoom: 0.9 };
  }
  updatePlaces();
}

addEventListener('keydown', e => {
  keys[e.code] = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  sound.ensure();
  if (e.code === 'KeyM') sound.muted = !sound.muted;
  if (state === 'title' && (e.code === 'Enter' || e.code === 'Space')) startRace();
  else if (state === 'race' && (e.code === 'Space' || e.code === 'KeyE')) useItem(player());
  else if (state === 'finish' && (e.code === 'KeyR' || e.code === 'Enter')) startRace();
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (state === 'race') { state = 'paused'; sound.engineSet(0, false); }
    else if (state === 'paused') state = 'race';
  }
});
addEventListener('keyup', e => keys[e.code] = false);
function toGame(e) {
  return { x: (e.clientX * devicePixelRatio - offX) / scale, y: (e.clientY * devicePixelRatio - offY) / scale };
}
canvas.addEventListener('pointermove', e => { const p = toGame(e); mouse.x = p.x; mouse.y = p.y; mouse.seen = true; });
canvas.addEventListener('pointerdown', e => {
  const p = toGame(e); mouse.x = p.x; mouse.y = p.y; mouse.down = true; sound.ensure();
  if (state === 'title' && p.x > 490 && p.x < 790 && p.y > 548 && p.y < 624) startRace();
  else if (state === 'finish' && p.x > 490 && p.x < 790 && p.y > 632 && p.y < 696) startRace();
  else if (state === 'race' && p.x < 214 && p.y > 560) useItem(player());
});
addEventListener('pointerup', () => mouse.down = false);

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.033, (now - last) / 1000); last = now;
  if (shot) dt = 0; // staged screenshots render one exact, real frame
  if (state === 'countdown') {
    countdown -= dt;
    const n = Math.ceil(countdown);
    if (n !== lastBeep && n >= 1 && n <= 3) { lastBeep = n; sound.beep(false); }
    if (countdown <= 0) { state = 'race'; banner = 'GO!'; bannerT = 1.1; sound.beep(true); }
    raceTime += dt * 0; // clock starts at GO
  } else if (state === 'race' && !shot) {
    stepRace(dt);
  } else if (state === 'finish') {
    for (const k of karts) if (!k.finished) stepKart(k, dt, aiInput(k, dt));
    updatePlaces();
  }
  bannerT = Math.max(0, bannerT - dt);
  for (const pt of particles) {
    pt.life -= dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += (pt.grav || 0) * dt;
  }
  particles = particles.filter(pt => pt.life > 0);
  for (const f of floaters) { f.life -= dt; f.y -= 42 * dt; }
  floaters = floaters.filter(f => f.life > 0);
  if (state !== 'title' && !shot) {
    const p = player();
    const tx = p.x + Math.cos(p.angle) * 130, ty = p.y + Math.sin(p.angle) * 130;
    camera.x += (tx - camera.x) * Math.min(1, dt * 4.5);
    camera.y += (ty - camera.y) * Math.min(1, dt * 4.5);
    camera.zoom += ((p.boost > 0 ? 0.84 : 0.94) - camera.zoom) * Math.min(1, dt * 2);
    const vw = W / camera.zoom / 2, vh = H / camera.zoom / 2;
    camera.x = Math.max(vw - 160, Math.min(WORLD.w - vw + 160, camera.x));
    camera.y = Math.max(vh - 120, Math.min(WORLD.h - vh + 120, camera.y));
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#07304a'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, offX, offY);
  if (shake > 0) {
    ctx.translate((rnd() - 0.5) * shake, (rnd() - 0.5) * shake);
    shake = Math.max(0, shake - dt * 26);
  }
  if (state === 'title') drawTitle();
  else if (state === 'countdown') drawCountdown();
  else if (state === 'finish') drawFinish();
  else {
    drawWorld(camera); drawHUD();
    if (state === 'paused') {
      ctx.fillStyle = 'rgba(4,30,54,0.6)'; ctx.fillRect(0, 0, W, H);
      text('⏸ PAUSED', W / 2, 320, 72, '#ffffff', 'center', 900);
      text('Press P to keep racing', W / 2, 392, 28, '#dff4ff', 'center', 700);
    }
  }
}
resetRace();
if (shot) stageShot(shot);
else if (params.get('demo')) { state = 'race'; const p = player(); camera = { x: p.x + 180, y: p.y, zoom: 0.92 }; }
requestAnimationFrame(frame);
