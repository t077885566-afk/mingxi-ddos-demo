// 遊戲規則測試：node test-game.cjs（不需安裝任何套件）
const assert = require('assert/strict');
(async () => {
  const G = await import('./src/game.js');
  const DT = 1 / 60;
  const play = (seed, control) => {
    const g = G.createGame();
    G.start(g, seed);
    for (let f = 0; g.mode === 'playing'; f++) { control(g, f); G.step(g, DT); }
    return g;
  };
  const up = (g) => { g.input = { x: Math.max(-1, Math.min(1, (400 - g.P.x) / 20)) * 0.4, y: -1 }; };
  // 模擬會看縫隙的玩家：0.25 秒反應時間，往最空的方向走，被擋住才推
  const skilled = (g, f) => {
    if (f % 15) return;
    let best = -1e9, dir, blocked;
    for (let a = -80; a <= 80; a += 20) {
      const dx = Math.sin((a * Math.PI) / 180), dy = -Math.cos((a * Math.PI) / 180);
      let c = 0;
      for (const o of g.crowd) {
        const vx = o.x - g.P.x, vy = o.y - g.P.y, along = vx * dx + vy * dy, side = Math.abs(vx * dy - vy * dx);
        if (along > 0 && along < 75 && side < 30) c += ((30 - side) / 30) * (1 - along / 100);
      }
      const score = -dy * 1.2 - c - Math.abs(g.P.x + dx * 50 - 400) / 400;
      if (score > best) { best = score; dir = { x: dx, y: dy }; blocked = c; }
    }
    g.input = dir;
    if (blocked > 0.5) G.push(g);
  };
  const rate = (n, control) => {
    let wins = 0;
    for (let s = 1; s <= n; s++) if (play(s * 7919, control).mode === 'win') wins++;
    return wins / n;
  };

  // 人潮會走動，坐著的人留在原地
  let g = G.createGame();
  G.start(g, 1);
  const origin = g.crowd.map((o) => [o.x, o.y]);
  for (let i = 0; i < 60; i++) G.step(g, DT);
  assert(g.crowd.filter((o, i) => Math.hypot(o.x - origin[i][0], o.y - origin[i][1]) > 3).length > 40);
  assert(g.crowd.some((o) => o.sit));

  // 推擠冷卻
  G.start(g, 1);
  assert.equal(G.push(g), true);
  for (let i = 0; i < 170; i++) G.step(g, DT);
  assert.equal(G.push(g), false);
  for (let i = 0; i < 15; i++) G.step(g, DT);
  assert.equal(G.push(g), true);

  // 無保全：直走必敗、狂按推擠幾乎過不了、看準縫隙才有機會（極限通關必須存在）
  const walk = rate(60, up);
  const mash = rate(300, (s) => { s.input = { x: 0, y: -1 }; G.push(s); });
  const skill = rate(300, skilled);
  console.log('無保全通關率', { 直走: walk, 狂按推擠: mash, 看縫隙: skill });
  assert.equal(walk, 0);
  assert(mash <= 0.08, '狂按推擠不應輕易過關');
  assert(skill > 0 && skill <= 0.12, '極限通關必須可能但非常困難');

  // 有保全：剩 4 秒前按下都能穩定過關，且每場只能啟動一次
  for (const at of [0, 5, 11]) {
    const r = rate(40, (s) => { up(s); if (s.clock >= at) G.activateGuard(s); });
    console.log(`第 ${at} 秒按下明希保全，通關率`, r);
    assert.equal(r, 1);
  }
  G.start(g, 2);
  assert.equal(G.activateGuard(g), true);
  assert.equal(G.activateGuard(g), false);

  // 保全不穿過貨架，人潮最後全部離場
  for (let i = 0; i < 330 && g.mode === 'playing'; i++) {
    G.step(g, DT);
    for (const side of [-1, 1]) {
      const o = G.guardPosition(g, side);
      for (const a of G.SHELVES) {
        const x = Math.max(a.x, Math.min(o.x, a.x + a.w)), y = Math.max(a.y, Math.min(o.y, a.y + a.h));
        assert(Math.hypot(o.x - x, o.y - y) >= 16, '保全不可穿過貨架');
      }
    }
  }
  assert.equal(g.crowd.length, 0);
  console.log('全部通過');
})().catch((e) => { console.error(e); process.exit(1); });
