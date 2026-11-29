const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '../..');
const localRequire = createRequire(path.resolve(root, '../../frontend/package.json'));
const esbuild = localRequire('esbuild');
const results = [];

async function compile(file) {
  const bundle = await esbuild.build({ entryPoints: [path.join(root, file)], bundle: true,
    write: false, format: 'cjs', platform: 'node', external: ['react', 'framer-motion', 'lucide-react'],
    plugins: [{ name: 'test-assets', setup(build) {
      build.onLoad({ filter: /\.png$/ }, (args) => ({ contents: `export default ${JSON.stringify(args.path)}`, loader: 'js' }));
      build.onResolve({ filter: /StageTransitionContext\.jsx$/ }, () => ({ path: 'motion-context', external: true }));
    } }] });
  return bundle.outputFiles[0].text;
}

function runtime(code, options = {}) {
  const effects = [];
  const timers = new Map();
  const listeners = new Map();
  let serial = 0;
  const on = (type, fn) => { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); };
  const off = (type, fn) => listeners.get(type)?.delete(fn);
  const react = { createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
    useRef: (value) => ({ current: value }), useState: (value) => [typeof value === 'function' ? value() : value, () => {}],
    useEffect: (fn) => effects.push(fn), useLayoutEffect: (fn) => effects.push(fn) };
  const document = { hidden: false, addEventListener: on, removeEventListener: off };
  const window = { setTimeout: (fn) => { timers.set(++serial, fn); return serial; },
    clearTimeout: (id) => timers.delete(id), addEventListener: on, removeEventListener: off };
  const observers = [];
  class ResizeObserver { constructor(fn) { this.fn = fn; this.active = false; observers.push(this); }
    observe() { this.active = true; } disconnect() { this.active = false; } }
  const mod = { exports: {} };
  vm.runInNewContext(code, { module: mod, exports: mod.exports, window, document, ResizeObserver,
    require: (id) => id === 'react' ? react : id === 'motion-context' ? { useStageTransition: () => ({ libraryArrival: true, instant: false }) }
      : id === 'framer-motion' ? { motion: new Proxy({}, { get: (_, name) => name }) }
        : id === 'lucide-react' ? new Proxy({}, { get: (_, name) => name }) : require(id),
    ...options }, { filename: 'motion-test-bundle.cjs' });
  return { exported: mod.exports, effects, timers, listeners, observers, document, window };
}

function scene(code, options = {}) {
  const rt = runtime(code);
  const animations = [];
  const makeAnimation = (frames, timing) => {
    let resolve, reject;
    const finished = new Promise((a, b) => { resolve = a; reject = b; });
    // Observe all rejections, including simulated cancellation of child animations.
    finished.catch(() => {});
    const animation = { frames, timing, finished, resolve, cancelled: false,
      cancel() { this.cancelled = true; reject(new Error('cancelled')); } };
    animations.push(animation);
    return animation;
  };
  const images = [0, 1, 2, 3].map((index) => ({ style: {}, complete: !options.missingAll && !(options.missingMiddle && index === 1),
    naturalWidth: index === 2 ? 1774 : index === 3 ? 1300 : 1573,
    naturalHeight: index === 2 ? 887 : index === 3 ? 527 : 1000, animate: makeAnimation }));
  const layer = { style: {}, querySelectorAll: () => images, animate: makeAnimation };
  const original = { complete: true, naturalWidth: 1573, naturalHeight: 1000, style: {},
    getBoundingClientRect: () => ({ width: 660, height: 500, right: 800, bottom: 850 }) };
  const rootEl = { dataset: { stageScreen: 'S02' }, clientWidth: 1440, clientHeight: 740,
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    querySelector: () => options.noTarget ? null : { getBoundingClientRect: () => ({ left: 52, bottom: 708, width: 432, height: options.short ? 150 : 175.126 }) } };
  if (options.failedWAAPI) layer.animate = () => { throw new Error('WAAPI unavailable'); };
  if (options.hidden) rt.document.hidden = true;
  let finishes = 0;
  const tree = rt.exported.default({ rootRef: { current: rootEl }, spiralRef: { current: original }, onFinish: () => finishes++ });
  tree.props.ref.current = layer;
  const cleanup = rt.effects[0]();
  return { ...rt, animations, images, layer, original, rootEl, cleanup, count: () => finishes };
}

async function check(name, fn) { await fn(); results.push({ name, pass: true }); }
function nodes(tree) { return [tree, ...(tree?.props?.children || []).flat(Infinity).filter(Boolean).flatMap((n) => typeof n === 'object' ? nodes(n) : [])]; }

(async () => {
  const bridgeCode = await compile('src/stage/LibraryPaperBridge.jsx');
  const loginCode = await compile('src/screens/S01Login.jsx');
  await check('Normal fold settles once, clears resources, old paper stays hidden', async () => {
    const s = scene(bridgeCode); assert.equal(s.animations.length, 5);
    assert.equal(s.original.style.visibility, 'hidden');
    assert.equal(s.animations[0].timing.duration + s.animations[0].timing.delay, 900);
    s.animations[0].resolve(); await Promise.resolve();
    assert.equal(s.count(), 1); assert.equal(s.timers.size, 0);
    assert.ok(s.observers.every((o) => !o.active));
    s.cleanup(); await Promise.resolve(); assert.equal(s.count(), 1);
    assert.equal(s.original.style.visibility, 'hidden');
  });
  await check('Short viewport uses contained fan width, preserving aspect', () => {
    const s = scene(bridgeCode, { short: true });
    assert.equal(parseFloat(s.images[3].style.width), 150 * 1300 / 527);
    assert.ok(Math.abs(parseFloat(s.images[3].style.height) - 150) < 0.001); s.cleanup();
  });
  await check('Missing intermediate pose falls back to two endpoints', () => {
    const s = scene(bridgeCode, { missingMiddle: true }); assert.equal(s.animations.length, 3); s.cleanup();
  });
  for (const [name, option] of [['Missing endpoints', { missingAll: true }], ['Missing target', { noTarget: true }],
    ['Hidden document', { hidden: true }], ['WAAPI failure', { failedWAAPI: true }]]) {
    await check(`${name} settles without blocking navigation`, () => { const s = scene(bridgeCode, option); assert.equal(s.count(), 1); s.cleanup?.(); });
  }
  await check('Resize settles once and disconnects observer', () => {
    const s = scene(bridgeCode); s.rootEl.clientWidth = 1366; s.observers[0].fn();
    assert.equal(s.count(), 1); assert.ok(!s.observers[0].active); s.cleanup();
  });
  await check('Hiding tab settles, listeners are released', () => {
    const s = scene(bridgeCode); s.document.hidden = true;
    [...s.listeners.get('visibilitychange')][0](); assert.equal(s.count(), 1);
    assert.ok([...s.listeners.values()].every((set) => set.size === 0)); s.cleanup();
  });
  await check('Interrupted navigation restores retained S01, ignores late finish', async () => {
    const s = scene(bridgeCode); s.rootEl.dataset.stageScreen = 'S01'; s.cleanup();
    s.animations[0].resolve(); await Promise.resolve(); assert.equal(s.count(), 0);
    assert.equal(s.original.style.visibility, ''); assert.equal(s.timers.size, 0);
  });
  await check('Watchdog settles a stalled animation', () => {
    const s = scene(bridgeCode); [...s.timers.values()][0](); assert.equal(s.count(), 1); s.cleanup();
  });
  for (const detail of [0, 1]) {
    await check(`Login detail=${detail}: repeated Google clicks schedule one navigation`, () => {
      const rt = runtime(loginCode); const calls = [];
      const tree = rt.exported.default({ initialState: 'default', onBack() {}, onLoginSuccess: (options) => calls.push(options) });
      const button = nodes(tree).find((n) => n.props?.onClick?.name === 'handleGoogleClick');
      button.props.onClick({ detail }); button.props.onClick({ detail });
      assert.equal(rt.timers.size, 1); [...rt.timers.values()][0]();
      assert.equal(calls.length, 1); assert.equal(calls[0].instant, detail === 0);
    });
  }
  await check('Leaving login before 650ms cancels pending navigation', () => {
    const rt = runtime(loginCode); const tree = rt.exported.default({ onBack() {}, onLoginSuccess() { throw Error('late navigation'); } });
    const cleanups = rt.effects.map((fn) => fn());
    nodes(tree).find((n) => n.props?.onClick?.name === 'handleGoogleClick').props.onClick({ detail: 1 });
    cleanups.forEach((fn) => fn?.()); assert.equal(rt.timers.size, 0);
  });
  fs.writeFileSync(path.join(__dirname, 'results.json'), JSON.stringify({ kind: 'In-memory hook and WAAPI lifecycle harness, not browser QA', results }, null, 2));
  console.log(`${results.length}/${results.length} motion lifecycle checks passed`);
})().catch((error) => { console.error(error); process.exitCode = 1; });
