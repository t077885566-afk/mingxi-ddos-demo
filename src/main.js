import * as G from './game.js';
import { createFallback } from './fallback2d.js';
import { createScene } from './scene.js';

const $ = (id) => document.getElementById(id);
const el = Object.fromEntries(['app', 'game', 'timer', 'bar', 'count', 'state', 'push', 'pushCd', 'guard', 'guardNote', 'nudge',
  'overlay', 'overLabel', 'overTitle', 'overText', 'start', 'restart', 'stick', 'knob', 'hud', 'actions', 'toast', 'about', 'keysHint', 'touchHint']
  .map((k) => [k, $(k)]));
const game = G.createGame();
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(any-pointer: coarse)');
let view = null;
let shown = 'ready';

// ---------- 輸入：鍵盤 ----------
const keys = new Set();
const KEY = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
};
const stick = { id: null, x: 0, y: 0, ox: 0, oy: 0 };

function readInput() {
  if (stick.id !== null) return { x: stick.x, y: stick.y };
  return {
    x: (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0),
    y: (keys.has('down') ? 1 : 0) - (keys.has('up') ? 1 : 0),
  };
}
const buzz = (ms) => navigator.vibrate?.(ms);
const doPush = () => { if (G.push(game)) buzz(25); };
function doGuard() {
  if (!G.activateGuard(game)) return;
  buzz([40, 40, 80]);
  toast('明希保全出動，正在疏散人潮');
}

addEventListener('keydown', (e) => {
  if (game.mode !== 'playing') return;
  const dir = KEY[e.code];
  if (dir) keys.add(dir);
  else if (e.code === 'Space') { if (!e.repeat) doPush(); }
  else if (e.code === 'KeyE' || e.code === 'Enter') { if (!e.repeat) doGuard(); }
  else return;
  e.preventDefault();
});
addEventListener('keyup', (e) => {
  keys.delete(KEY[e.code]);
  if (e.code === 'Space' && game.mode === 'playing') e.preventDefault();
});

// ---------- 輸入：觸控搖桿（畫面任一處按下即出現） ----------
const REACH = 52;
function dropStick() {
  stick.id = null;
  stick.x = stick.y = 0;
  el.stick.classList.remove('live');
  el.stick.style.cssText = '';
  el.knob.style.transform = '';
}
el.app.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' || game.mode !== 'playing' || stick.id !== null || e.target.closest('button')) return;
  e.preventDefault();
  // 按在搖桿附近就用原位，按在別處就把搖桿移到手指下
  const r = el.stick.getBoundingClientRect();
  let cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  if (Math.hypot(e.clientX - cx, e.clientY - cy) > r.width * 0.6) { cx = e.clientX; cy = e.clientY; }
  Object.assign(stick, { id: e.pointerId, ox: cx, oy: cy });
  el.stick.classList.add('live');
  el.stick.style.cssText = `left:${cx - r.width / 2}px;top:${cy - r.height / 2}px;bottom:auto`;
  el.app.setPointerCapture(e.pointerId);
  moveStick(e);
});
function moveStick(e) {
  if (e.pointerId !== stick.id) return;
  let dx = e.clientX - stick.ox, dy = e.clientY - stick.oy;
  const d = Math.hypot(dx, dy);
  if (d > REACH) { dx *= REACH / d; dy *= REACH / d; }
  el.knob.style.transform = `translate(${dx}px,${dy}px)`;
  const m = Math.min(1, Math.max(0, d - 6) / (REACH * 0.6)); // 推到六成就是全速
  stick.x = d ? (dx / Math.min(d, REACH)) * m : 0;
  stick.y = d ? (dy / Math.min(d, REACH)) * m : 0;
}
el.app.addEventListener('pointermove', moveStick);
for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  el.app.addEventListener(k, (e) => { if (e.pointerId === stick.id) dropStick(); });
}

// 用 pointerdown 觸發，左手拖搖桿時右手仍能同時按技能（click 在多點觸控下不可靠）。
function press(button, fn) {
  button.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    e.preventDefault();
    e.stopPropagation();
    if (!button.disabled) fn();
  });
  button.addEventListener('click', (e) => { if (e.detail === 0) fn(); }); // 鍵盤／輔助科技
}
press(el.push, doPush);
press(el.guard, doGuard);

function release() { keys.clear(); dropStick(); }
addEventListener('blur', release);
document.addEventListener('visibilitychange', release);
for (const k of ['contextmenu', 'gesturestart', 'dblclick']) document.addEventListener(k, (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => { if (!e.target.closest?.('.dialog')) e.preventDefault(); }, { passive: false });

// ---------- 介面 ----------
let toastTimer;
function toast(text) {
  el.toast.textContent = text;
  el.toast.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('on'), 1900);
}
const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };

function updateHud() {
  const playing = game.mode === 'playing', cd = Math.max(0, game.pushReady - game.clock);
  set(el.timer, game.remaining.toFixed(1));
  el.hud.classList.toggle('danger', playing && game.remaining < 5);
  el.bar.style.transform = `scaleX(${game.remaining / G.TIME_LIMIT})`;
  set(el.count, String(game.crowd.length));
  set(el.state, !game.defended ? '壅塞' : game.crowd.length ? '疏散中' : '暢通');
  el.hud.classList.toggle('safe', game.defended);
  el.push.disabled = !playing || cd > 0;
  el.push.style.setProperty('--cd', playing ? cd / G.PUSH_CD : 0);
  set(el.pushCd, cd > 0 && playing ? cd.toFixed(1) : '推擠');
  el.guard.disabled = !playing || game.defended;
  set(el.guardNote, game.defended ? '已出動' : '疏散人潮');
  const nudge = playing && !game.defended && game.clock > 4;
  el.guard.classList.toggle('pulse', nudge);
  el.nudge.classList.toggle('on', nudge);
}

function dialog(label, title, text, button, kind) {
  el.overLabel.textContent = label;
  el.overTitle.textContent = title;
  el.overText.textContent = text;
  el.start.textContent = button;
  el.overlay.dataset.kind = kind;
  el.about.hidden = kind === 'extreme';
  el.overlay.hidden = false;
}

function finish() {
  release();
  const left = game.remaining.toFixed(1);
  const extreme = game.mode === 'win' && !game.defended;
  if (extreme) dialog('極限通關', `徒手擠到櫃台，剩 ${left} 秒！`, '沒有保全也成功結帳，極少人做得到。現實中的正常使用者，不該這麼辛苦才買得到東西。', '再挑戰一次', 'extreme');
  else if (game.mode === 'win') dialog('結帳成功', `順利結帳，剩 ${left} 秒`, '明希保全辨識並疏散了無效人潮，正常顧客才能走到櫃台。想試試不靠保全的極限通關嗎？', '再玩一次', 'win');
  else if (game.defended) dialog('結帳逾時', '差一點！', '保全已經出動，只是來不及了。下次早點按下「明希保全」。', '再試一次', 'lose');
  else dialog('結帳逾時', '人太多，擠不過去', '白色人潮只占位、不買東西，你根本走不到櫃台。下一場按下「明希保全」，看看差別。', '再試一次', 'lose');
  // 避免連按空白鍵或連點時直接跳過結果
  el.start.disabled = true;
  setTimeout(() => { el.start.disabled = false; el.start.focus({ preventScroll: true }); }, 700);
}

function begin() {
  release();
  document.activeElement?.blur();
  G.start(game);
  shown = 'playing';
  el.overlay.hidden = true;
}
el.start.addEventListener('click', begin);
el.restart.addEventListener('click', begin);

function layout() {
  const touch = coarse.matches || innerWidth < 760;
  el.app.classList.toggle('touch', touch);
  el.keysHint.hidden = touch;
  el.touchHint.hidden = !touch;
  const w = el.app.clientWidth, h = el.app.clientHeight, portrait = h > w;
  const top = el.hud.getBoundingClientRect().bottom + 8;
  const box = el.actions.getBoundingClientRect();
  const m = portrait
    ? { top, bottom: h - box.top + 12, left: 6, right: 6 }
    : { top, bottom: 14, left: touch ? 120 : 20, right: touch ? 120 : 20 };
  view?.resize(w, h, m);
}
new ResizeObserver(layout).observe(el.app);
coarse.addEventListener?.('change', layout);

// ---------- 主迴圈（固定 60Hz 模擬，任何更新率的螢幕難度都相同） ----------
const DT = 1 / 60;
let last = performance.now(), acc = 0;
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (game.mode === 'playing') {
    game.input = readInput();
    acc += dt;
    while (acc >= DT) { G.step(game, DT); acc -= DT; }
  } else acc = 0;
  if (shown !== game.mode) {
    shown = game.mode;
    if (shown === 'win' || shown === 'lose') finish();
  }
  updateHud();
  view.render(game, now, dt);
  requestAnimationFrame(frame);
}

G.reset(game);
updateHud();
(async () => {
  try {
    view = await createScene(el.game, { lowPower: coarse.matches, reducedMotion: reduced });
    el.game.addEventListener('webglcontextlost', (e) => { e.preventDefault(); useFallback(); });
  } catch (err) {
    console.warn('WebGL 無法使用，改用 2D 畫面。', err);
    useFallback();
  }
  layout();
  el.start.disabled = false;
  el.start.textContent = '開始挑戰';
  requestAnimationFrame(frame);
})();
function useFallback() {
  const fresh = el.game.cloneNode(false); // 已取得過 WebGL 的 canvas 無法再取得 2D
  el.game.replaceWith(fresh);
  el.game = fresh;
  view = createFallback(fresh);
  layout();
}

if (location.hash === '#test') window.__game = { game, G };
