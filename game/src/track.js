// Comet Cove circuit: a closed Catmull-Rom spline around a lantern-lit island.
// The whole island is pre-rendered once to an offscreen canvas; the race camera
// then just blits a window of it, so 60fps is easy and screenshots stay crisp.

export const WORLD = { w: 2600, h: 1700 };
export const TRACK_WIDTH = 196;

// Control points, clockwise from the start/finish straight on the south shore:
// a fast bottom straight, a lighthouse hairpin, harbour esses, a cove sweeper.
const CONTROL = [
  [720, 1360], [1180, 1395], [1620, 1330], [1960, 1160], [2120, 890],
  [1990, 655], [2160, 425], [1960, 235], [1610, 305], [1360, 175],
  [1050, 255], [825, 435], [565, 380], [375, 560], [525, 805],
  [350, 1055], [455, 1285],
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return {
    x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

export class Track {
  constructor() {
    const pts = CONTROL.map(([x, y]) => ({ x, y }));
    this.samples = [];
    const per = 72;
    for (let i = 0; i < pts.length; i++) {
      const p0 = pts[(i - 1 + pts.length) % pts.length], p1 = pts[i];
      const p2 = pts[(i + 1) % pts.length], p3 = pts[(i + 2) % pts.length];
      for (let j = 0; j < per; j++) this.samples.push(catmull(p0, p1, p2, p3, j / per));
    }
    const n = this.samples.length;
    this.length = 0;
    for (let i = 0; i < n; i++) {
      const a = this.samples[i], b = this.samples[(i + 1) % n];
      const prev = this.samples[(i - 1 + n) % n];
      a.angle = Math.atan2(b.y - prev.y, b.x - prev.x);
      a.nx = -Math.sin(a.angle); a.ny = Math.cos(a.angle); // left normal
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      a.dist = this.length; this.length += d;
      // curvature ahead, used by the AI to brake for corners
      const far = this.samples[(i + 46) % n];
      let da = Math.atan2(far.y - a.y, far.x - a.x) - a.angle;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      a.curve = Math.abs(da);
    }
    // Item-box rows sit on straights where drivers can fight for them.
    this.itemRows = [0.10, 0.30, 0.47, 0.63, 0.82].map(f => Math.floor(f * n));
    this.canvas = this.render();
  }
  get n() { return this.samples.length; }
  at(i) { i = Math.floor(i); return this.samples[((i % this.n) + this.n) % this.n]; }
  pointAt(i, lateral = 0) {
    const s = this.at(i);
    return { x: s.x + s.nx * lateral, y: s.y + s.ny * lateral, angle: s.angle };
  }
  // Nearest sample near a hint index (karts move continuously, so a window is enough).
  nearest(x, y, hint) {
    let best = hint, bd = Infinity;
    for (let k = -70; k <= 90; k++) {
      const i = ((hint + k) % this.n + this.n) % this.n;
      const s = this.samples[i];
      const d = (s.x - x) ** 2 + (s.y - y) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    const s = this.samples[best];
    const lateral = (x - s.x) * s.nx + (y - s.y) * s.ny;
    return { index: best, lateral, dist: Math.sqrt(bd) };
  }
  render() {
    const c = document.createElement('canvas');
    c.width = WORLD.w; c.height = WORLD.h;
    const g = c.getContext('2d');
    // Sea at dusk, with sun glitter lanes.
    const sea = g.createLinearGradient(0, 0, WORLD.w, WORLD.h);
    sea.addColorStop(0, '#0a5e7a'); sea.addColorStop(0.55, '#0b7d94'); sea.addColorStop(1, '#084a6e');
    g.fillStyle = sea; g.fillRect(0, 0, WORLD.w, WORLD.h);
    let seed = 1234567;
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    g.strokeStyle = 'rgba(255,255,255,0.20)'; g.lineWidth = 3; g.lineCap = 'round';
    for (let i = 0; i < 260; i++) {
      const x = rnd() * WORLD.w, y = rnd() * WORLD.h, l = 18 + rnd() * 46;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y + (rnd() - 0.5) * 8); g.stroke();
    }
    // Island: sand rim, then grass with mowing stripes.
    const island = (inset, fill) => {
      g.fillStyle = fill; g.beginPath();
      g.roundRect(inset, inset * 0.8, WORLD.w - inset * 2, WORLD.h - inset * 1.6, 340);
      g.fill();
    };
    island(70, '#f2d492'); island(120, '#57b25e'); island(150, '#63c06a');
    g.save();
    g.beginPath(); g.roundRect(150, 120, WORLD.w - 300, WORLD.h - 240, 300); g.clip();
    g.fillStyle = 'rgba(255,255,255,0.055)';
    for (let x = -WORLD.h; x < WORLD.w; x += 170) {
      g.beginPath();
      g.moveTo(x, WORLD.h); g.lineTo(x + 85, WORLD.h); g.lineTo(x + 85 + WORLD.h * 0.5, 0); g.lineTo(x + WORLD.h * 0.5, 0);
      g.closePath(); g.fill();
    }
    g.restore();
    // Infield lagoon with a little pier, inside the western loop.
    g.fillStyle = '#2fb3c9';
    g.beginPath(); g.ellipse(880, 880, 300, 185, -0.25, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#f2d492'; g.lineWidth = 16; g.stroke();
    g.fillStyle = '#a9743f';
    g.save(); g.translate(1010, 980); g.rotate(0.7); g.fillRect(-14, 0, 28, 170); g.restore();

    const path = () => {
      g.beginPath();
      this.samples.forEach((s, i) => i ? g.lineTo(s.x, s.y) : g.moveTo(s.x, s.y));
      g.closePath();
    };
    g.lineJoin = 'round'; g.lineCap = 'round';
    // Kerbs: red base with white dashes over it, then asphalt, then edge lines.
    path(); g.strokeStyle = '#d63a2f'; g.lineWidth = TRACK_WIDTH + 30; g.stroke();
    path(); g.strokeStyle = '#fdf6ec'; g.lineWidth = TRACK_WIDTH + 30;
    g.setLineDash([46, 46]); g.stroke(); g.setLineDash([]);
    path(); g.strokeStyle = '#3c4450'; g.lineWidth = TRACK_WIDTH; g.stroke();
    path(); g.strokeStyle = 'rgba(255,255,255,0.10)'; g.lineWidth = TRACK_WIDTH - 46; g.stroke();
    for (const off of [-TRACK_WIDTH / 2 + 7, TRACK_WIDTH / 2 - 7]) {
      g.beginPath();
      this.samples.forEach((s, i) => {
        const x = s.x + s.nx * off, y = s.y + s.ny * off;
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      });
      g.closePath(); g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 5; g.stroke();
    }
    path(); g.strokeStyle = 'rgba(255,214,90,0.75)'; g.lineWidth = 6;
    g.setLineDash([34, 40]); g.stroke(); g.setLineDash([]);
    // Start/finish chequers across the full width.
    const s0 = this.at(0);
    g.save(); g.translate(s0.x, s0.y); g.rotate(s0.angle);
    const sq = TRACK_WIDTH / 8;
    for (let r = 0; r < 3; r++) for (let col = 0; col < 8; col++) {
      g.fillStyle = (r + col) % 2 ? '#14181f' : '#ffffff';
      g.fillRect(-sq * 1.5 + r * sq, -TRACK_WIDTH / 2 + col * sq, sq, sq);
    }
    g.restore();
    // Grid slots painted behind the line (two columns of four).
    g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 4;
    for (let row = 0; row < 4; row++) for (const lat of [-48, 48]) {
      const p = this.pointAt(-26 - row * 34, lat);
      g.save(); g.translate(p.x, p.y); g.rotate(p.angle);
      g.strokeRect(-34, -24, 68, 48); g.restore();
    }
    // Grandstand + banners along the start straight.
    this.grandstand(g, 980, 1525);
    this.banner(g, this.at(6), 'COMET COVE');
    this.banner(g, this.at(Math.floor(this.n * 0.52)), 'KART CUP');
    // Lanterns on posts around the outside of the circuit.
    for (let i = 0; i < this.n; i += 52) {
      const s = this.at(i), side = (i / 52) % 2 ? 1 : -1;
      const x = s.x + s.nx * side * (TRACK_WIDTH / 2 + 42);
      const y = s.y + s.ny * side * (TRACK_WIDTH / 2 + 42);
      g.strokeStyle = '#5b3a24'; g.lineWidth = 5;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 34); g.stroke();
      const glow = g.createRadialGradient(x, y - 42, 2, x, y - 42, 30);
      glow.addColorStop(0, 'rgba(255,196,80,0.95)'); glow.addColorStop(1, 'rgba(255,196,80,0)');
      g.fillStyle = glow; g.beginPath(); g.arc(x, y - 42, 30, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffb84d'; g.beginPath(); g.arc(x, y - 42, 9, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#c73e2e'; g.fillRect(x - 9, y - 55, 18, 5);
    }
    // Trees, rocks and flower beds wherever they clear the asphalt.
    for (let i = 0; i < 420; i++) {
      const x = 170 + rnd() * (WORLD.w - 340), y = 150 + rnd() * (WORLD.h - 300);
      let clear = true;
      for (let j = 0; j < this.n; j += 9) {
        const s = this.samples[j];
        if ((s.x - x) ** 2 + (s.y - y) ** 2 < 165 ** 2) { clear = false; break; }
      }
      if (!clear || Math.hypot((x - 880) / 1.5, y - 880) < 250) continue;
      const r = rnd();
      if (r < 0.62) this.tree(g, x, y, 0.8 + rnd() * 0.9, rnd);
      else if (r < 0.8) {
        g.fillStyle = '#9aa5ad';
        g.beginPath(); g.ellipse(x, y, 16 + rnd() * 18, 11 + rnd() * 10, rnd() * 3, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.35)';
        g.beginPath(); g.ellipse(x - 6, y - 5, 9, 5, -0.5, 0, Math.PI * 2); g.fill();
      } else {
        for (let f = 0; f < 9; f++) {
          g.fillStyle = ['#ff7eb6', '#ffd166', '#ffffff', '#c39bff'][f % 4];
          g.beginPath(); g.arc(x + (rnd() - 0.5) * 56, y + (rnd() - 0.5) * 34, 4.5, 0, Math.PI * 2); g.fill();
        }
      }
    }
    // Lighthouse on the north-east headland.
    this.lighthouse(g, 2300, 300);
    return c;
  }
  tree(g, x, y, s, rnd) {
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.beginPath(); g.ellipse(x + 8 * s, y + 10 * s, 30 * s, 13 * s, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#7a4a2b'; g.fillRect(x - 4 * s, y - 6 * s, 8 * s, 18 * s);
    for (const [dx, dy, r, col] of [[0, -26, 30, '#2e8b47'], [-20, -12, 21, '#37a354'], [20, -12, 21, '#2f9e4f'], [0, -40, 20, '#43b763']]) {
      g.fillStyle = col;
      g.beginPath(); g.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = 'rgba(255,255,255,0.20)';
    g.beginPath(); g.arc(x - 10 * s, y - 38 * s, 11 * s, 0, Math.PI * 2); g.fill();
    if (rnd() < 0.4) { g.fillStyle = '#ff8c42'; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(x + (rnd() - 0.5) * 44 * s, y - 22 * s + (rnd() - 0.5) * 30 * s, 4 * s, 0, Math.PI * 2); g.fill(); } }
  }
  grandstand(g, x, y) {
    g.save(); g.translate(x, y);
    g.fillStyle = 'rgba(0,0,0,0.2)'; g.fillRect(-310, 26, 640, 26);
    g.fillStyle = '#e8eef4'; g.fillRect(-320, -52, 640, 84);
    const cols = ['#ff6b6b', '#ffd166', '#4ecdc4', '#5b8def', '#ff9ff3', '#ffffff'];
    let seed = 99; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let r = 0; r < 4; r++) for (let i = 0; i < 52; i++) {
      g.fillStyle = cols[Math.floor(rnd() * cols.length)];
      g.beginPath(); g.arc(-305 + i * 12, -38 + r * 19, 5, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = '#c73e2e'; g.fillRect(-330, -78, 660, 26);
    g.fillStyle = '#ffffff'; g.font = 'bold 20px system-ui, sans-serif';
    g.textAlign = 'center'; g.fillText('★ COMET COVE GRAND PRIX ★', 0, -58);
    g.restore();
  }
  banner(g, s, text) {
    g.save(); g.translate(s.x, s.y); g.rotate(s.angle);
    g.fillStyle = '#5b3a24';
    g.fillRect(-8, -TRACK_WIDTH / 2 - 46, 12, 52); g.fillRect(-8, TRACK_WIDTH / 2 - 6, 12, 52);
    g.fillStyle = '#123a6e'; g.fillRect(-16, -TRACK_WIDTH / 2 - 8, 32, TRACK_WIDTH + 16);
    g.fillStyle = '#ffd166'; g.fillRect(-16, -TRACK_WIDTH / 2 - 8, 32, 8); g.fillRect(-16, TRACK_WIDTH / 2, 32, 8);
    g.save(); g.rotate(Math.PI / 2);
    g.fillStyle = '#ffffff'; g.font = 'bold 30px system-ui, sans-serif'; g.textAlign = 'center';
    g.fillText(text, 0, 11); g.restore(); g.restore();
  }
  lighthouse(g, x, y) {
    g.fillStyle = 'rgba(0,0,0,0.2)';
    g.beginPath(); g.ellipse(x + 16, y + 64, 62, 18, 0, 0, Math.PI * 2); g.fill();
    for (let i = 0; i < 5; i++) {
      g.fillStyle = i % 2 ? '#ffffff' : '#d63a2f';
      const w0 = 44 - i * 4, w1 = 40 - i * 4;
      g.beginPath();
      g.moveTo(x - w0, y + 60 - i * 30); g.lineTo(x + w0, y + 60 - i * 30);
      g.lineTo(x + w1, y + 30 - i * 30); g.lineTo(x - w1, y + 30 - i * 30);
      g.closePath(); g.fill();
    }
    g.fillStyle = '#22303c'; g.fillRect(x - 24, y - 108, 48, 22);
    g.fillStyle = '#ffe27a'; g.fillRect(x - 16, y - 104, 32, 14);
    g.fillStyle = '#c73e2e';
    g.beginPath(); g.moveTo(x - 30, y - 108); g.lineTo(x, y - 140); g.lineTo(x + 30, y - 108); g.closePath(); g.fill();
    const beam = g.createLinearGradient(x, y - 97, x + 420, y - 160);
    beam.addColorStop(0, 'rgba(255,226,122,0.5)'); beam.addColorStop(1, 'rgba(255,226,122,0)');
    g.fillStyle = beam;
    g.beginPath(); g.moveTo(x + 14, y - 104); g.lineTo(x + 430, y - 205); g.lineTo(x + 430, y - 60); g.lineTo(x + 14, y - 90);
    g.closePath(); g.fill();
  }
}
