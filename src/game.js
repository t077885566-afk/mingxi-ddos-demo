// 遊戲規則（不碰 DOM／WebGL，可直接在 Node 測試）。座標：800×550，y 向下。
export const TIME_LIMIT = 15;
export const PUSH_CD = 3;
export const SCAN_SPEED = 620;
export const SHELVES = [
  { x: 32, y: 192, w: 181, h: 86 }, { x: 587, y: 192, w: 181, h: 86 },
  { x: 32, y: 318, w: 181, h: 86 }, { x: 587, y: 318, w: 181, h: 86 },
];
export const EXIT_Y = [153, 465];
export const TUNE = {
  walk: 104,        // 無接觸時的步行速度
  drag: 0.8,        // 每接觸一人的減速程度
  pushBoost: 1.35,  // 推擠後短暫加速
  guarded: 128,     // 保全開路後的速度
  pushRange: 80,    // 推擠半徑
  pushForce: 0.35,  // 推擠力道
  gap: 2,           // 人潮自然縫隙的寬度
  pace: 46,         // 無效顧客移動速度
  block: 0.5,       // 前方無效顧客往玩家靠攏的程度
};

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createGame() {
  return reset({ mode: 'ready' }, 1);
}

export function reset(g, seed = (Math.random() * 2 ** 32) >>> 0) {
  const rand = rng(seed);
  Object.assign(g, {
    seed, mode: 'ready', clock: 0, remaining: TIME_LIMIT,
    input: { x: 0, y: 0 },
    P: { x: 400, y: 492, r: 14, vx: 0, vy: 0, walk: 0 },
    faceX: 0, faceY: -1,
    crowd: [], total: 0,
    pushReady: 0, pulseAt: -9, pulseX: 0, pulseY: 0, pushes: 0,
    defended: false, guardAt: 0, guardClock: 0, scanX: 400, scanY: 480,
    gapPhase: rand() * 6.28,
  });
  let id = 0;
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 10; col++) {
      if (row === 8 && (col < 2 || col > 7)) continue;
      const x = 243 + col * 35 + (row % 2 ? 4 : 0) + (rand() - 0.5) * 8;
      const y = 130 + row * 37 + (rand() - 0.5) * 8;
      g.crowd.push({
        id: id++, row, x, y, r: 15, ox: x, oy: y, kx: 0, ky: 0, vx: 0, vy: 0,
        phase: rand() * 6.28, turn: rand() * 6.28,
        sit: row < 8 && rand() < 0.15, walk: rand() * 6,
        flagged: false, leaving: false,
      });
    }
  }
  g.total = g.crowd.length;
  return g;
}

export function start(g, seed) {
  reset(g, seed);
  g.mode = 'playing';
}

export function activateGuard(g) {
  if (g.mode !== 'playing' || g.defended) return false;
  g.defended = true;
  g.guardAt = g.clock;
  g.guardClock = 0;
  g.scanX = g.P.x;
  g.scanY = g.P.y;
  // 決定每個人的撤離動線：就近往左右、上下出口。
  for (const o of g.crowd) {
    o.side = o.x < 400 ? -1 : 1;
    o.exitY = o.y < 235 ? EXIT_Y[0] : EXIT_Y[1];
    o.lane = 400 + o.side * (118 + (o.id % 4) * 14);
    o.delay = Math.hypot(o.x - g.scanX, o.y - g.scanY) / SCAN_SPEED + 0.25 + (o.id % 5) * 0.07;
    o.speed = 205 + (o.id % 5) * 14;
  }
  return true;
}

// 兩位保全由下方出口進場，再沿走道往上開路。
export function guardPosition(g, side) {
  const q = clamp(g.guardClock / 1.7, 0, 1);
  const x0 = 400 + side * 372, x1 = 400 + side * 160;
  return q < 0.46 ? { x: x0 + (x1 - x0) * (q / 0.46), y: 465 } : { x: x1, y: 465 - 235 * ((q - 0.46) / 0.54) };
}

function bounds(o) {
  o.x = clamp(o.x, 48, 752);
  o.y = clamp(o.y, 110, 508);
  for (const s of SHELVES) {
    const nx = clamp(o.x, s.x, s.x + s.w), ny = clamp(o.y, s.y, s.y + s.h);
    const dx = o.x - nx, dy = o.y - ny, d = Math.hypot(dx, dy);
    if (d >= o.r) continue;
    if (d > 0.001) {
      o.x += (dx / d) * (o.r - d);
      o.y += (dy / d) * (o.r - d);
    } else {
      const out = [o.x - s.x, s.x + s.w - o.x, o.y - s.y, s.y + s.h - o.y];
      const z = out.indexOf(Math.min(...out));
      if (z === 0) o.x = s.x - o.r;
      else if (z === 1) o.x = s.x + s.w + o.r;
      else if (z === 2) o.y = s.y - o.r;
      else o.y = s.y + s.h + o.r;
    }
  }
}

export function push(g) {
  if (g.mode !== 'playing' || g.clock < g.pushReady) return false;
  const { P, faceX, faceY } = g;
  g.pushReady = g.clock + PUSH_CD;
  g.pulseAt = g.clock;
  g.pulseX = P.x;
  g.pulseY = P.y;
  g.pushes++;
  if (g.defended) return true;
  const px = -faceY, py = faceX;
  for (const o of g.crowd) {
    const vx = o.x - P.x, vy = o.y - P.y, d = Math.hypot(vx, vy);
    if (d > TUNE.pushRange || vx * faceX + vy * faceY < -18) continue;
    const lateral = vx * px + vy * py;
    const side = lateral < 0 ? -1 : lateral > 0 ? 1 : o.id % 2 ? 1 : -1;
    const k = (0.6 + 0.4 * (1 - d / TUNE.pushRange)) * (o.sit ? 0.45 : 1) * TUNE.pushForce;
    o.kx += (px * side * 80 + faceX * 24) * k;
    o.ky += (py * side * 80 + faceY * 24) * k;
    o.x += (px * side * 28 + faceX * 8) * k;
    o.y += (py * side * 28 + faceY * 8) * k;
    bounds(o);
  }
  return true;
}

function movePlayer(g, dt) {
  const { P, input } = g;
  const mag = Math.min(1, Math.hypot(input.x, input.y));
  P.vx = P.vy = 0;
  if (mag < 0.12) return;
  const dx = input.x / Math.hypot(input.x, input.y), dy = input.y / Math.hypot(input.x, input.y);
  g.faceX = dx;
  g.faceY = dy;
  let speed = TUNE.guarded;
  if (!g.defended) {
    let contact = 0;
    for (const o of g.crowd) {
      const d = Math.hypot(P.x - o.x, P.y - o.y);
      if (d < 38) contact += (38 - d) / 9;
    }
    speed = TUNE.walk / (1 + TUNE.drag * contact);
    if (g.clock - g.pulseAt < 0.9) speed *= TUNE.pushBoost;
  }
  speed *= mag;
  P.vx = dx * speed;
  P.vy = dy * speed;
  P.x += P.vx * dt;
  P.y += P.vy * dt;
  P.walk += (0.03 + 0.0009 * speed) * speed * dt + dt * 3;
  bounds(P);
}

function evacuate(g, dt) {
  g.guardClock += dt;
  for (let i = g.crowd.length - 1; i >= 0; i--) {
    const o = g.crowd[i];
    o.vx = o.vy = 0;
    if (Math.hypot(o.x - g.scanX, o.y - g.scanY) < g.guardClock * SCAN_SPEED) o.flagged = true;
    if (g.guardClock < o.delay) continue;
    o.leaving = true;
    o.sit = false;
    const inAisle = Math.abs(o.y - o.exitY) > 14 && Math.abs(o.x - 400) < 175;
    const tx = inAisle ? o.lane : 400 + o.side * 412;
    const ty = o.exitY + ((o.id % 3) - 1) * 9;
    const vx = tx - o.x, vy = ty - o.y, d = Math.hypot(vx, vy) || 1;
    o.vx = (vx / d) * o.speed;
    o.vy = (vy / d) * o.speed;
    o.x += o.vx * dt;
    o.y += o.vy * dt;
    // 讓路給正常顧客，不從玩家身上穿過
    const px = o.x - g.P.x, py = o.y - g.P.y, near = Math.hypot(px, py);
    if (near < 30) {
      o.x += (px / (near || 1)) * (30 - near) * 0.5;
      o.y += (py / (near || 1)) * (30 - near) * 0.5;
    }
    o.walk += dt * 13;
    if (Math.abs(o.x - 400) > 402 || g.guardClock > 5) g.crowd.splice(i, 1);
  }
}

function wander(g, dt) {
  const { P, crowd, clock } = g;
  for (const o of crowd) {
    const x0 = o.x, y0 = o.y;
    if (!o.sit) {
      const gap = 400 + 62 * Math.sin(clock * 0.8 + o.row * 0.5 + g.gapPhase);
      const away = o.ox < gap ? -1 : 1;
      const near = Math.max(0, 1 - Math.abs(o.ox - gap) / 112);
      const breath = 8 + 26 * (0.5 + 0.5 * Math.sin(clock * 1.5 + o.row * 0.9 + g.gapPhase * 2));
      let tx = o.ox + 18 * Math.sin(clock * 0.8 + o.phase) + away * near * breath * TUNE.gap + o.kx;
      const ty = o.oy + 13 * Math.sin(clock * 0.93 + o.phase * 0.72) + o.ky;
      const ahead = P.y - o.y;
      if (ahead > 20 && ahead < 95 && Math.abs(o.x - P.x) < 80 && clock - g.pulseAt > 1.1) tx += (P.x - o.x) * TUNE.block;
      const vx = tx - o.x, vy = ty - o.y, d = Math.hypot(vx, vy);
      if (d > 0.01) {
        const pace = Math.min(TUNE.pace, d * 1.3);
        o.x += (vx / d) * pace * dt;
        o.y += (vy / d) * pace * dt;
      }
    } else {
      o.x += (o.ox + o.kx * 0.5 - o.x) * 0.6 * dt;
      o.y += (o.oy + o.ky * 0.5 - o.y) * 0.6 * dt;
    }
    o.kx *= Math.exp(-dt * 0.95);
    o.ky *= Math.exp(-dt * 0.95);
    o.vx = (o.x - x0) / dt;
    o.vy = (o.y - y0) / dt;
    o.walk += Math.hypot(o.vx, o.vy) * dt * 0.16;
  }
  for (let k = 0; k < 3; k++) {
    for (const o of crowd) {
      let vx = o.x - P.x, vy = o.y - P.y, d = Math.hypot(vx, vy);
      const over = P.r + o.r - d;
      if (over <= 0) continue;
      if (d < 0.01) { vx = 1; vy = 0; d = 1; }
      const give = o.sit ? 0.12 : 0.3;
      o.x += (vx / d) * over * give;
      o.y += (vy / d) * over * give;
      P.x -= (vx / d) * over * (1 - give);
      P.y -= (vy / d) * over * (1 - give);
    }
    for (let i = 0; i < crowd.length; i++) {
      const a = crowd[i];
      for (let j = i + 1; j < crowd.length; j++) {
        const b = crowd[j], vx = b.x - a.x, vy = b.y - a.y, d2 = vx * vx + vy * vy, rs = a.r + b.r;
        if (d2 >= rs * rs || d2 < 0.001) continue;
        const d = Math.sqrt(d2), m = (rs - d) / d, wa = a.sit === b.sit ? 0.5 : a.sit ? 0.15 : 0.85;
        a.x -= vx * m * wa;
        a.y -= vy * m * wa;
        b.x += vx * m * (1 - wa);
        b.y += vy * m * (1 - wa);
      }
    }
    for (const o of crowd) bounds(o);
    bounds(P);
  }
}

export function step(g, dt) {
  if (g.mode !== 'playing') return;
  g.clock += dt;
  g.remaining = clamp(TIME_LIMIT - g.clock, 0, TIME_LIMIT);
  if (!g.remaining) { g.mode = 'lose'; return; }
  movePlayer(g, dt);
  if (g.defended) evacuate(g, dt);
  else wander(g, dt);
  if (g.P.y < 124 && g.P.x > 320 && g.P.x < 480) g.mode = 'win';
}
