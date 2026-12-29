// 裝置沒有 WebGL 時的 2D 簡化畫面。
import { EXIT_Y, guardPosition, SHELVES, TUNE } from './game.js';

export function createFallback(canvas) {
  const g = canvas.getContext('2d');
  let view = { k: 1, x: 0, y: 0, w: 0, h: 0 };
  const rr = (x, y, w, h, r, fill) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  const txt = (t, x, y, size, col) => {
    g.font = `800 ${size}px system-ui,sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = col;
    g.fillText(t, x, y);
  };
  const person = (o, body, head = '#fff') => {
    g.fillStyle = '#0003';
    g.beginPath(); g.ellipse(o.x + 2, o.y + 11, 16, 7, 0, 0, 7); g.fill();
    rr(o.x - 13, o.y - 5, 26, 20, 10, body);
    g.fillStyle = head;
    g.strokeStyle = '#0002';
    g.beginPath(); g.arc(o.x, o.y - 9, 10, 0, 7); g.fill(); g.stroke();
  };
  return {
    resize(w, h, m) {
      const r = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = w * r;
      canvas.height = h * r;
      const aw = w - m.left - m.right, ah = h - m.top - m.bottom, span = aw / ah < 1 ? 460 : 800;
      const k = Math.min(aw / span, ah / 550);
      view = { k: k * r, x: (m.left + aw / 2) * r - 400 * k * r, y: (m.top + ah / 2) * r - 275 * k * r };
    },
    render(s) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.setTransform(view.k, 0, 0, view.k, view.x, view.y);
      rr(0, 0, 800, 550, 10, '#97a5a1');
      rr(0, 0, 800, 34, 8, '#2c6457');
      rr(271, 48, 258, 52, 6, '#d8a36c');
      txt('結帳櫃台', 400, 74, 18, '#3a2410');
      rr(320, 109, 160, 26, 5, '#4fc793');
      rr(324, 498, 152, 42, 5, '#4fc793');
      txt('起點', 400, 520, 16, '#0c4430');
      for (const y of EXIT_Y) for (const x of [20, 780]) { rr(x - 18, y - 22, 36, 44, 4, '#4fc793'); txt('出口', x, y, 13, '#0c4430'); }
      SHELVES.forEach((a) => {
        rr(a.x, a.y, a.w, a.h, 5, '#f4f2ec');
        for (let i = 0; i < 36; i++) rr(a.x + 9 + (i % 12) * 14, a.y + 8 + Math.floor(i / 12) * 25, 10, 16, 3, ['#e2674d', '#f2ad3d', '#3c83b6', '#4fc793'][(i + (i / 12 | 0)) % 4]);
      });
      const all = s.crowd.map((o) => [o, o.flagged ? '#ff7a5f' : '#f1f0ec']);
      all.push([s.P, '#2fc98b']);
      if (s.defended) for (const i of [-1, 1]) all.push([guardPosition(s, i), '#3f7fd0', '#1f3d66']);
      all.sort((a, b) => a[0].y - b[0].y).forEach((a) => person(...a));
      txt('你', s.P.x, s.P.y - 30, 15, '#0b5a3d');
      const t = (s.clock - s.pulseAt) / 0.5;
      if (t >= 0 && t < 1) {
        g.strokeStyle = `rgba(255,181,46,${1 - t})`;
        g.lineWidth = 5;
        g.beginPath(); g.arc(s.pulseX, s.pulseY, 15 + t * TUNE.pushRange, 0, 7); g.stroke();
      }
    },
  };
}
