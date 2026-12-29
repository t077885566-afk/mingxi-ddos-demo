// three.js 場景：載入 Blender 匯出的模型，依遊戲狀態繪製。
import {
  AmbientLight, BufferAttribute, CanvasTexture, Color, DirectionalLight, DoubleSide, Group, HemisphereLight,
  InstancedBufferAttribute, InstancedMesh, MathUtils, Matrix4, Mesh, MeshBasicMaterial, MeshDepthMaterial,
  MeshStandardMaterial, NeutralToneMapping, PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, Quaternion,
  RGBADepthPacking, RingGeometry, Scene, Sprite, SpriteMaterial, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import glb from '../assets/models.glb';
import { guardPosition, SCAN_SPEED, TUNE } from './game.js';

const FONT = '"PingFang TC","Microsoft JhengHei","Noto Sans TC","Noto Sans CJK TC",system-ui,sans-serif';
const S = 0.9; // 人物縮放
const wx = (x) => (x - 400) / 10;
const wz = (y) => (y - 275) / 10;
const C = {
  white: new Color('#ffffff'), flag: new Color('#ff7a5f'), flagDark: new Color('#e85f45'),
  mint: new Color('#2fc98b'), mintDark: new Color('#158a60'),
  guard: new Color('#3f7fd0'), navy: new Color('#1f3d66'), clerk: new Color('#f2ad3d'),
};

function textTexture(text, { w = 512, h = 128, size = 80, color = '#fff', bg, tail } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (bg) {
    g.fillStyle = bg;
    g.beginPath();
    const b = tail ? h - 26 : h - 4;
    g.roundRect(4, 4, w - 8, b - 4, 34);
    g.fill();
    if (tail) {
      g.beginPath();
      g.moveTo(w / 2 - 22, b - 2);
      g.lineTo(w / 2 + 22, b - 2);
      g.lineTo(w / 2, h - 2);
      g.fill();
    }
  }
  g.fillStyle = color;
  g.font = `900 ${size}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, (tail ? h - 24 : h) / 2 + 4);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// 走路動作直接在頂點著色器做：Blender 已把腿(R)、手(G)權重與 AO(B) 塗在頂點色上。
const ANIM_HEAD = `
attribute vec3 aData; attribute vec4 aAnim;
mat3 limb(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0.,0.,c,s,0.,-s,c);}
float legA(){return aAnim.x*aData.r*sign(position.x);}
float armA(){return (-aAnim.x*.85*sign(position.x)+aAnim.y)*aData.g;}
`;
const ANIM_POS = `
vec3 transformed=position;
transformed=limb(legA())*(transformed-vec3(0.,2.2,0.))+vec3(0.,2.2,0.);
transformed=limb(armA())*(transformed-vec3(0.,3.9,0.))+vec3(0.,3.9,0.);
`;

function personMaterial() {
  const m = new MeshStandardMaterial({ roughness: 0.62, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${ANIM_HEAD}
attribute vec3 aHead,aBody,aPants; varying vec3 vHead,vBody,vPants; varying vec3 vPart;`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal=limb(legA()+armA())*objectNormal;')
      .replace('#include <begin_vertex>', `${ANIM_POS}\nvHead=aHead;vBody=aBody;vPants=aPants;vPart=vec3(position.y,aData.g,aData.b);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHead,vBody,vPants; varying vec3 vPart;')
      .replace('#include <color_fragment>', `
float arm=step(.5,vPart.y);
vec3 tint=mix(vPants,vBody,max(arm,smoothstep(2.42,2.5,vPart.x)));
tint=mix(tint,vHead,max(smoothstep(4.5,4.58,vPart.x),arm*(1.-smoothstep(2.1,2.18,vPart.x))));
diffuseColor.rgb*=tint*mix(.5,1.,vPart.z);`);
  };
  return m;
}
function personDepth() {
  const m = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${ANIM_HEAD}`)
      .replace('#include <begin_vertex>', ANIM_POS);
  };
  return m;
}

class People {
  constructor(geo, max, scene) {
    const g = geo.clone();
    const col = g.getAttribute('color');
    const data = new Float32Array(col.count * 3);
    for (let i = 0; i < col.count; i++) data.set([col.getX(i), col.getY(i), col.getZ(i)], i * 3);
    g.deleteAttribute('color');
    g.setAttribute('aData', new BufferAttribute(data, 3));
    this.attrs = {};
    for (const [k, n] of [['aAnim', 4], ['aHead', 3], ['aBody', 3], ['aPants', 3]]) {
      this.attrs[k] = new InstancedBufferAttribute(new Float32Array(max * n), n);
      g.setAttribute(k, this.attrs[k]);
    }
    this.mesh = new InstancedMesh(g, personMaterial(), max);
    this.mesh.customDepthMaterial = personDepth();
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.n = 0;
  }
  begin() { this.n = 0; }
  add(matrix, swing, raise, head, body, pants) {
    const i = this.n++;
    this.mesh.setMatrixAt(i, matrix);
    this.attrs.aAnim.setXYZW(i, swing, raise, 0, 0);
    this.attrs.aHead.setXYZ(i, head.r, head.g, head.b);
    this.attrs.aBody.setXYZ(i, body.r, body.g, body.b);
    this.attrs.aPants.setXYZ(i, pants.r, pants.g, pants.b);
  }
  end() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    for (const a of Object.values(this.attrs)) a.needsUpdate = true;
  }
}

export async function createScene(canvas, { lowPower = false, reducedMotion = false } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  let ratio = Math.min(window.devicePixelRatio || 1, 2);

  const scene = new Scene();
  const camera = new PerspectiveCamera(26, 1, 10, 400);
  scene.add(new HemisphereLight('#ffffff', '#a9bbb8', 1.6), new AmbientLight('#ffffff', 0.25));
  const sun = new DirectionalLight('#fffaf2', 2.6);
  sun.position.set(-26, 52, 24);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(lowPower ? 1536 : 2048);
  Object.assign(sun.shadow.camera, { left: -46, right: 46, top: 36, bottom: -36, near: 5, far: 120 });
  sun.shadow.normalBias = 0.06;
  sun.shadow.bias = -0.0006;
  sun.shadow.radius = 3;
  scene.add(sun);

  const gltf = await new Promise((ok, no) => new GLTFLoader().parse(
    glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '', ok, no));
  const node = (name) => gltf.scene.getObjectByName(name);
  const meshOf = (o) => (o.isMesh ? o : o.children.find((c) => c.isMesh));
  const shadowed = (o) => { o.traverse((c) => { if (c.isMesh) c.castShadow = c.receiveShadow = true; }); return o; };
  const personStand = meshOf(node('person_stand')).geometry;
  const personSit = meshOf(node('person_sit')).geometry;
  const guardGear = [shadowed(node('gear_guard')), null];
  guardGear[1] = guardGear[0].clone();
  const playerGear = shadowed(node('gear_player'));
  scene.add(shadowed(node('store')), ...guardGear, playerGear);

  const standing = new People(personStand, 96, scene);
  const sitting = new People(personSit, 96, scene);

  // ---- 文字標示 ----
  const flat = (tex, w, d, x, z, y = 0.215) => {
    const m = new Mesh(new PlaneGeometry(w, d), new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(wx(x), y, wz(z));
    m.renderOrder = 1;
    scene.add(m);
    return m;
  };
  flat(textTexture('▲ 結帳區 ▲', { color: '#0c4430', size: 74 }), 10, 2.5, 400, 122.5);
  flat(textTexture('起點', { color: '#0c4430', size: 88 }), 11, 2.75, 400, 520);
  const exitTex = textTexture('出口', { w: 256, h: 128, size: 92, color: '#0c4430' });
  for (const x of [22, 778]) for (const y of [153, 465]) flat(exitTex, 3, 1.5, x, y);
  const sign = new Mesh(new PlaneGeometry(22, 2.7), new MeshBasicMaterial({
    map: textTexture('結 帳 櫃 台', { w: 1024, h: 126, size: 92, color: '#eafff4' }), transparent: true, toneMapped: false }));
  sign.position.set(0, 5.9, wz(19.6));
  scene.add(sign);

  const tag = new Sprite(new SpriteMaterial({
    map: textTexture('你', { w: 160, h: 150, size: 84, color: '#fff', bg: '#0f8f62', tail: true }), depthTest: false, toneMapped: false }));
  tag.scale.set(3.3, 3.1, 1);
  tag.renderOrder = 10;
  scene.add(tag);

  // ---- 地面光環 ----
  const ring = (inner, color, opacity) => {
    const m = new Mesh(new RingGeometry(inner, 1, 72), new MeshBasicMaterial({
      color, transparent: true, opacity, side: DoubleSide, depthWrite: false, toneMapped: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.3;
    m.renderOrder = 2;
    scene.add(m);
    return m;
  };
  const playerRing = ring(0.8, '#19e08f', 0.95);
  const pushRing = ring(0.86, '#ffb52e', 0);
  const scanRing = ring(0.9, '#25e79a', 0);
  playerRing.scale.setScalar(2.1);

  // ---- 通關彩帶 ----
  const CONF = 90;
  const confetti = new InstancedMesh(new PlaneGeometry(0.75, 0.45), new MeshBasicMaterial({ side: DoubleSide, toneMapped: false }), CONF);
  const bits = Array.from({ length: CONF }, (_, i) => {
    confetti.setColorAt(i, new Color(['#2fc98b', '#f2ad3d', '#e2674d', '#3c83b6', '#ffffff'][i % 5]));
    return { a: Math.random() * 6.28, v: 5 + Math.random() * 11, up: 14 + Math.random() * 15, spin: Math.random() * 8 };
  });
  confetti.visible = false;
  confetti.frustumCulled = false;
  scene.add(confetti);

  // ---- 相機：把店面塞進 HUD 與操作區之間 ----
  let size = [0, 0], margins = { top: 0, bottom: 0, left: 0, right: 0 };
  const v = new Vector3(), target = new Vector3(), base = new Vector3();
  function fit() {
    const [w, h] = size;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const L = -1 + (2 * margins.left) / w, R = 1 - (2 * margins.right) / w;
    const B = -1 + (2 * margins.bottom) / h, T = 1 - (2 * margins.top) / h;
    const area = ((R - L) * w) / ((T - B) * h);
    const k = MathUtils.clamp((area - 0.75) / 0.65, 0, 1); // 0=直式、1=橫式
    const half = MathUtils.lerp(22.5, 41, k);
    const pitch = MathUtils.lerp(1.02, 0.86, k);
    const pts = [[-half, 0, 27.8], [half, 0, 27.8], [-half, 0, -27], [half, 0, -27], [-half * 0.9, 7, -27], [half * 0.9, 7, -27]];
    const dir = new Vector3(0, Math.sin(pitch), Math.cos(pitch));
    let dist = 110;
    target.set(0, 0, 0);
    for (let i = 0; i < 40; i++) {
      camera.position.copy(target).addScaledVector(dir, dist);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (const p of pts) {
        v.set(...p).project(camera);
        x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
      }
      const need = Math.max((x1 - x0) / (R - L), (y1 - y0) / (T - B));
      dist *= 1 + (need - 1) * 0.7;
      const unit = dist * Math.tan(MathUtils.degToRad(camera.fov / 2));
      target.x += ((x0 + x1) / 2 - (L + R) / 2) * unit * camera.aspect * 0.8;
      target.z -= (((y0 + y1) / 2 - (B + T) / 2) * unit * 0.8) / Math.sin(pitch);
    }
    base.copy(camera.position);
  }

  const mat = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), pos = new Vector3(), scl = new Vector3();
  const place = (x, y, turn, bob = 0, s = S) => {
    q.setFromAxisAngle(up, turn);
    return mat.compose(pos.set(wx(x), bob, wz(y)), q, scl.setScalar(s));
  };
  const look = new Map(); // 每人目前的朝向與染色
  const cBody = new Color(), cPants = new Color(), cHead = new Color();
  const turnTo = (from, to, k) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;
  let heroTurn = Math.PI, slow = 0, frames = 0, lastSeed = null;

  function wear(gear, m) {
    gear.matrixAutoUpdate = false;
    gear.matrix.copy(m);
    gear.matrixWorldNeedsUpdate = true;
  }

  function render(g, now, dt) {
    if (g.seed !== lastSeed) { look.clear(); lastSeed = g.seed; heroTurn = Math.PI; }
    const t = now / 1000;
    standing.begin();
    sitting.begin();
    for (const o of g.crowd) {
      let s = look.get(o.id);
      if (!s) look.set(o.id, (s = { turn: o.sit ? Math.sin(o.turn) * 0.7 : o.turn, tint: 0, hop: 0, sat: o.sit }));
      const sp = Math.hypot(o.vx, o.vy);
      if (!o.sit && sp > 9) s.turn = turnTo(s.turn, Math.atan2(o.vx, o.vy), Math.min(1, dt * (o.leaving ? 12 : 4)));
      s.tint = Math.min(1, s.tint + (o.flagged ? dt * 6 : 0));
      if (s.sat && !o.sit) { s.sat = false; s.hop = 1; }
      s.hop = Math.max(0, s.hop - dt * 3.5);
      cBody.copy(C.white).lerp(C.flag, s.tint);
      cPants.copy(C.white).lerp(C.flagDark, s.tint);
      cHead.copy(C.white).lerp(C.flag, s.tint * 0.55);
      const edge = MathUtils.clamp((402 - Math.abs(o.x - 400)) / 22, 0.02, 1);
      if (o.sit) {
        sitting.add(place(o.x, o.y - 2, s.turn, Math.max(0, Math.sin(t * 1.6 + o.phase)) * 0.04), 0, 0, cHead, cBody, cBody);
      } else {
        const amp = Math.min(0.62, sp / 75);
        const swing = Math.sin(o.walk) * amp;
        standing.add(place(o.x, o.y, s.turn + Math.sin(t * 0.9 + o.phase) * 0.12,
          Math.abs(Math.cos(o.walk)) * amp * 0.35 + Math.sin(s.hop * Math.PI) * 1.1, S * edge), swing, 0, cHead, cBody, cPants);
      }
    }

    // 玩家
    const { P } = g, sp = Math.hypot(P.vx, P.vy);
    const won = g.mode === 'win';
    if (sp > 1) heroTurn = turnTo(heroTurn, Math.atan2(g.faceX, g.faceY), Math.min(1, dt * 12));
    else if (g.mode === 'ready' || won) heroTurn = turnTo(heroTurn, 0, Math.min(1, dt * 6));
    const shove = Math.max(0, 1 - (g.clock - g.pulseAt) / 0.45);
    const heroBob = won && !reducedMotion ? Math.abs(Math.sin(t * 7)) * 1.6 : sp > 1 ? Math.abs(Math.cos(P.walk)) * 0.25 : 0;
    const hm = place(P.x, P.y, heroTurn, heroBob, S * 1.08);
    standing.add(hm, sp > 1 ? Math.sin(P.walk) * 0.6 : 0, won ? -2.6 : -1.5 * shove, C.white, C.mint, C.mintDark);
    wear(playerGear, hm);
    tag.position.set(wx(P.x), 8.7 + Math.sin(t * 4) * 0.25, wz(P.y));
    playerRing.position.set(wx(P.x), 0.3, wz(P.y));

    // 店員與保全
    standing.add(place(400, 45, 0, 0), 0, won ? -2.4 : -0.35, C.white, C.clerk, C.navy);
    guardGear.forEach((gear, i) => {
      gear.visible = g.defended;
      if (!g.defended) return;
      const side = i ? 1 : -1, a = guardPosition(g, side);
      const moving = g.guardClock < 1.7;
      const turn = !moving ? -side * 1.1 : g.guardClock < 0.78 ? (-side * Math.PI) / 2 : Math.PI;
      const m = place(a.x, a.y, turn, moving ? Math.abs(Math.cos(t * 11)) * 0.3 : 0, S * 1.12);
      standing.add(m, moving ? Math.sin(t * 11) * 0.7 : 0, moving ? 0 : -1.25 + Math.sin(t * 8) * 0.25, C.white, C.guard, C.navy);
      wear(gear, m);
    });
    standing.end();
    sitting.end();

    // 特效
    const pt = (g.clock - g.pulseAt) / 0.5;
    pushRing.visible = pt >= 0 && pt < 1;
    if (pushRing.visible) {
      pushRing.position.set(wx(g.pulseX), 0.5, wz(g.pulseY));
      pushRing.scale.setScalar(1.5 + pt * (TUNE.pushRange / 10 - 1.5));
      pushRing.material.opacity = 1 - pt;
    }
    const st = g.guardClock;
    scanRing.visible = g.defended && st < 1.1;
    if (scanRing.visible) {
      scanRing.position.set(wx(g.scanX), 0.6, wz(g.scanY));
      scanRing.scale.setScalar(1 + (st * SCAN_SPEED) / 10);
      scanRing.material.opacity = 0.85 * (1 - st / 1.1);
    }
    confetti.visible = won && !reducedMotion;
    if (confetti.visible) {
      render.winAt ??= t;
      const e = t - render.winAt;
      bits.forEach((b, i) => {
        q.setFromAxisAngle(v.set(Math.cos(b.a), 0.4, Math.sin(b.a)).normalize(), e * b.spin);
        mat.compose(pos.set(wx(P.x) + Math.cos(b.a) * b.v * e, Math.max(0.3, 5 + b.up * e - 15 * e * e), wz(P.y) + Math.sin(b.a) * b.v * e * 0.7), q, scl.setScalar(1));
        confetti.setMatrixAt(i, mat);
      });
      confetti.instanceMatrix.needsUpdate = true;
    } else render.winAt = undefined;

    camera.position.copy(base);
    if (!reducedMotion && shove > 0) camera.position.x += Math.sin(t * 70) * 0.18 * shove;
    renderer.render(scene, camera);

    // 裝置跑不動時自動降低解析度
    if (g.mode === 'playing' && dt > 0) {
      slow += dt;
      if (++frames === 50) {
        if (slow / frames > 0.03 && ratio > 1) { ratio = Math.max(1, ratio - 0.35); renderer.setPixelRatio(ratio); }
        slow = frames = 0;
      }
    }
  }

  return {
    render,
    resize(w, h, m) {
      size = [w, h];
      margins = m;
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      fit();
    },
  };
}
