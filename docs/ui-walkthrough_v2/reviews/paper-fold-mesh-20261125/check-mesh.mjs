import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPaperMesh, updatePaperMesh, getBounds, cameraMatrix, project, PAPER_WIDTH } from '../../src/studies/paper-fold/geometry.js';
import { createFoldPlayer } from '../../src/studies/paper-fold/player.js';
import { createPaperRenderer } from '../../src/studies/paper-fold/renderer.js';
import { mountPaperStudy } from '../../src/studies/paper-fold/study.js';

const results = [];
const check = (name, fn) => { fn(); results.push({ name, pass: true }); };
const mesh = createPaperMesh();
const indexCopy = new Uint16Array(mesh.indices);
const positionBuffer = mesh.positions;
let maximumBound = 0;
check('Topology and vertex buffers stay stable through 121 samples', () => {
  for (let i = 0; i <= 120; i++) {
    updatePaperMesh(mesh, i / 120);
    assert.equal(mesh.positions, positionBuffer); assert.deepEqual(mesh.indices, indexCopy);
    assert.ok(mesh.positions.every(Number.isFinite)); assert.ok(mesh.normals.every(Number.isFinite));
    assert.ok(mesh.indices.every((v) => v < mesh.count));
    const bounds = getBounds(mesh);
    assert.ok(bounds.min[1] >= 0.089);
    maximumBound = Math.max(maximumBound, ...bounds.max.map(Math.abs), ...bounds.min.map(Math.abs));
    for (let j = 0; j < mesh.normals.length; j += 3) assert.ok(Math.abs(Math.hypot(...mesh.normals.subarray(j, j + 3)) - 1) < 0.0001);
  }
});
check('Fixed spine center and constant cross-section width', () => {
  for (const t of [0, 0.1, 0.3, 0.5, 0.8, 1]) {
    updatePaperMesh(mesh, t);
    const a = Array.from(mesh.positions.subarray(0, 3)), b = Array.from(mesh.positions.subarray(18, 21));
    assert.ok(Math.abs((a[0] + b[0]) / 2 + 2.4) < 0.00001);
    assert.ok(Math.abs((a[2] + b[2]) / 2) < 0.00001);
    assert.ok(Math.abs((a[1] + b[1]) / 2 - 0.09) < 0.00001);
    for (let row = 0; row < mesh.count / 7; row++) {
      const left = row * 21, right = left + 18;
      assert.ok(Math.abs(Math.hypot(...[0, 1, 2].map((axis) => mesh.positions[left + axis] - mesh.positions[right + axis])) - PAPER_WIDTH) < 0.00001);
    }
  }
});
check('Neighboring progress values deform continuously', () => {
  for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) {
    updatePaperMesh(mesh, t - 0.000001); const before = new Float32Array(mesh.positions);
    updatePaperMesh(mesh, t + 0.000001);
    assert.ok(mesh.positions.every((value, i) => Math.abs(value - before[i]) < 0.001));
  }
});
check('Endpoints are different, deterministic, and invalid progress clamps', () => {
  updatePaperMesh(mesh, 0); const first = new Float32Array(mesh.positions);
  updatePaperMesh(mesh, 1); const last = new Float32Array(mesh.positions);
  assert.ok(last.some((value, i) => Math.abs(value - first[i]) > 1));
  updatePaperMesh(mesh, 0); assert.deepEqual(mesh.positions, first);
  updatePaperMesh(mesh, NaN); assert.deepEqual(mesh.positions, first);
  updatePaperMesh(mesh, 12); assert.deepEqual(mesh.positions, last);
});
check('All sampled vertices fit the study camera at desktop aspect ratios', () => {
  for (const aspect of [1.3, 1.6, 2, 2.6]) {
    const camera = cameraMatrix(aspect);
    for (const progress of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
      updatePaperMesh(mesh, progress);
      for (let i = 0; i < mesh.positions.length; i += 3) {
        const ndc = project(mesh.positions.subarray(i, i + 3), camera);
        assert.ok(ndc.every((value) => value > -1 && value < 1), `Clipped geometry: ${aspect}, ${progress}, ${ndc}`);
      }
    }
  }
});

function fakePlayer(reduced = false) {
  let time = 0, id = 0; const frames = new Map(), renders = [];
  const player = createFoldPlayer({ render: (value) => renders.push(value),
    reduced: () => reduced, now: () => time, request: (fn) => { frames.set(++id, fn); return id; }, cancel: (key) => frames.delete(key) });
  return { player, frames, renders, tick: (next) => { time = next; const fn = frames.values().next().value;
    if (fn) { frames.clear(); fn(time); } } };
}
check('Player reaches both endpoints and does not loop', () => {
  const s = fakePlayer(); s.player.play(1, 1200); s.tick(600); assert.ok(s.player.getValue() > 0 && s.player.getValue() < 1);
  s.tick(1200); assert.equal(s.player.getValue(), 1); assert.equal(s.frames.size, 0);
  s.player.play(0, 1200); s.tick(2400); assert.equal(s.player.getValue(), 0); assert.equal(s.frames.size, 0);
});
check('Reverse during motion starts from the current shape', () => {
  const s = fakePlayer(); s.player.play(); s.tick(600); const middle = s.player.getValue();
  s.player.play(0); assert.equal(s.player.getValue(), middle); assert.equal(s.frames.size, 1);
  s.tick(1200); assert.equal(s.player.getValue(), 0);
});
check('Pause, scrub and dispose leave no animation frame queued', () => {
  const s = fakePlayer(); s.player.play(); s.tick(200); s.player.pause(); assert.equal(s.frames.size, 0);
  s.player.play(); s.player.set(0.4); assert.equal(s.frames.size, 0); assert.equal(s.player.getValue(), 0.4);
  s.player.play(); s.player.dispose(); const count = s.renders.length; assert.equal(s.frames.size, 0);
  s.player.play(); s.player.set(0.8); assert.equal(s.renders.length, count);
});
check('Reduced motion settles immediately and allows manual scrubbing', () => {
  const s = fakePlayer(true); s.player.play(); assert.equal(s.player.getValue(), 1); assert.equal(s.frames.size, 0);
  s.player.set(0.3); assert.equal(s.player.getValue(), 0.3); s.player.play(0); assert.equal(s.player.getValue(), 0);
});

function mockCanvas(options = {}) {
  const created = [], deleted = [], calls = [];
  let serial = 0;
  const methods = { isContextLost: () => Boolean(options.lost), getShaderParameter: () => !options.shaderFail,
    getProgramParameter: () => !options.linkFail, getShaderInfoLog: () => 'shader failed', getProgramInfoLog: () => 'link failed',
    getAttribLocation: (_, name) => ['aPosition', 'aNormal', 'aUv'].indexOf(name), getUniformLocation: (_, name) => ({ name }) };
  for (const type of ['Buffer', 'Shader', 'Program', 'Texture']) {
    methods[`create${type}`] = () => { const object = { id: ++serial, type }; created.push(object); return object; };
    methods[`delete${type}`] = (object) => deleted.push(object);
  }
  const constants = new Map();
  const gl = new Proxy(methods, { get(target, key) {
    if (key in target) return target[key];
    if (/^[A-Z_0-9]+$/.test(key)) { if (!constants.has(key)) constants.set(key, constants.size + 1); return constants.get(key); }
    return (...args) => calls.push({ key, args });
  } });
  const ctx = new Proxy({}, { get: () => () => {}, set: () => true });
  const canvas = { width: 0, height: 0, getContext: () => options.noWebGL ? null : gl,
    getBoundingClientRect: () => ({ width: 1000, height: 500 }),
    ownerDocument: { defaultView: { devicePixelRatio: 2 }, createElement: () => ({ getContext: () => ctx }) } };
  return { canvas, created, deleted, calls };
}
check('Renderer updates mesh buffers without reallocating per frame and disposes resources', () => {
  const s = mockCanvas(); const renderer = createPaperRenderer(s.canvas); const count = s.created.length;
  renderer.draw(0); const before = new Float32Array(renderer.mesh.positions);
  renderer.draw(0.5, true); assert.equal(s.created.length, count);
  assert.ok(renderer.mesh.positions.some((value, i) => Math.abs(value - before[i]) > 0.1));
  assert.equal(s.calls.filter((call) => call.key === 'bufferSubData').length, 4);
  renderer.dispose(); assert.equal(s.deleted.length, count); renderer.dispose(); assert.equal(s.deleted.length, count);
});
for (const [name, options] of [['WebGL unavailable', { noWebGL: true }], ['Lost context', { lost: true }],
  ['Shader failure', { shaderFail: true }], ['Link failure', { linkFail: true }]]) {
  check(`${name} reports failure and releases initialized resources`, () => {
    const s = mockCanvas(options); assert.throws(() => createPaperRenderer(s.canvas)); assert.equal(s.deleted.length, s.created.length);
  });
}

function mountedStudy(options = {}) {
  const target = (extra = {}) => ({ listeners: new Map(), ...extra,
    addEventListener(name, fn) { if (!this.listeners.has(name)) this.listeners.set(name, new Set()); this.listeners.get(name).add(fn); },
    removeEventListener(name, fn) { this.listeners.get(name)?.delete(fn); },
    emit(name, event = {}) { [...(this.listeners.get(name) || [])].forEach((fn) => fn(event)); },
    setAttribute() {}, removeAttribute() {} });
  const gpu = mockCanvas(options), queue = new Map(), observers = [];
  let clock = 0, serial = 0;
  const media = target({ matches: false });
  const view = target({ devicePixelRatio: 1, performance: { now: () => clock }, matchMedia: () => media,
    requestAnimationFrame: (fn) => { queue.set(++serial, fn); return serial; }, cancelAnimationFrame: (id) => queue.delete(id),
    ResizeObserver: class { constructor(fn) { this.fn = fn; this.active = true; observers.push(this); } observe() {} disconnect() { this.active = false; } } });
  const elements = Object.fromEntries(['fold-progress', 'fold-readout', 'fold-forward', 'fold-backward', 'fold-pause', 'fold-duration',
    'fold-wire', 'fold-error', 'fold-error-message', 'fold-retry'].map((id) => [id, target({ value: id === 'fold-duration' ? '1200' : '0', checked: false })]));
  const canvas = target(gpu.canvas); elements['fold-canvas'] = canvas;
  const document = target({ defaultView: view, hidden: false, getElementById: (id) => elements[id],
    createElement: gpu.canvas.ownerDocument.createElement });
  canvas.ownerDocument = document;
  const instance = mountPaperStudy(document);
  const tick = (time) => { clock = time; const fn = queue.values().next().value; if (fn) { queue.clear(); fn(time); } };
  return { ...gpu, instance, elements, canvas, document, view, media, queue, observers, tick };
}
check('Study controls scrub, pause and reverse through the actual mount wiring', () => {
  const s = mountedStudy();
  s.elements['fold-forward'].emit('click'); assert.equal(s.queue.size, 1); s.tick(500);
  s.elements['fold-pause'].emit('click'); assert.equal(s.queue.size, 0);
  s.elements['fold-progress'].value = '700'; s.elements['fold-progress'].emit('input');
  assert.equal(s.instance.player.getValue(), 0.7);
  s.elements['fold-backward'].emit('click'); assert.equal(s.queue.size, 1); s.tick(1700);
  assert.equal(s.instance.player.getValue(), 0); s.instance.dispose();
});
check('Study hiding and bfcache pause without replaying on return', () => {
  const s = mountedStudy(); s.elements['fold-forward'].emit('click'); s.tick(200);
  const value = s.instance.player.getValue(); s.document.hidden = true; s.document.emit('visibilitychange');
  assert.equal(s.queue.size, 0); s.view.emit('pagehide', { persisted: true });
  s.document.hidden = false; s.view.emit('pageshow'); assert.equal(s.queue.size, 0);
  assert.equal(s.instance.player.getValue(), value); s.instance.dispose();
});
check('Reduced motion change stops playback and preserves manual controls', () => {
  const s = mountedStudy(); s.elements['fold-forward'].emit('click'); s.tick(200);
  s.media.matches = true; s.media.emit('change'); assert.equal(s.queue.size, 0);
  s.elements['fold-forward'].emit('click'); assert.equal(s.instance.player.getValue(), 1); assert.equal(s.queue.size, 0);
  s.instance.dispose();
});
check('Context loss pauses and releases resources, restore recreates once', () => {
  const options = {}; const s = mountedStudy(options); const firstCount = s.created.length;
  s.elements['fold-forward'].emit('click'); options.lost = true;
  let prevented = false; s.canvas.emit('webglcontextlost', { preventDefault: () => { prevented = true; } });
  assert.ok(prevented); assert.equal(s.queue.size, 0); assert.equal(s.deleted.length, firstCount);
  assert.equal(s.elements['fold-error'].hidden, false);
  options.lost = false; s.canvas.emit('webglcontextrestored'); assert.equal(s.created.length, firstCount * 2);
  assert.equal(s.elements['fold-error'].hidden, true); s.instance.dispose();
  assert.equal(s.created.length, s.deleted.length);
});
check('Final page exit releases listeners, observers, GPU resources and RAF', () => {
  const s = mountedStudy(); s.elements['fold-forward'].emit('click'); s.view.emit('pagehide', { persisted: false });
  assert.equal(s.queue.size, 0); assert.equal(s.created.length, s.deleted.length);
  assert.ok(s.observers.every((observer) => !observer.active));
  for (const item of [...Object.values(s.elements), s.document, s.view, s.media]) assert.ok([...item.listeners.values()].every((set) => set.size === 0));
});
const folder = path.dirname(fileURLToPath(import.meta.url));
fs.writeFileSync(path.join(folder, 'results.json'), JSON.stringify({ kind: 'Geometry and simulated controller/WebGL lifecycle checks. Not GPU or browser QA.',
  vertices: mesh.count, triangles: mesh.indices.length / 3, maximumBound, results }, null, 2));
console.log(`${results.length}/${results.length} mesh, player and resource checks passed`);
