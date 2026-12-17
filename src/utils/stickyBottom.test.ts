import { registerStickyBottom } from './stickyBottom';

// #351: what is stuck at the bottom publishes its height as --sticky-bottom, so the toast can
// sit above it. jsdom lays nothing out: each element says its height, and a stubbed
// ResizeObserver lets the test resize it.
type Callback = (entries: { target: Element }[]) => void;
let resize: Callback = () => {};
const RealResizeObserver = globalThis.ResizeObserver;

beforeAll(() => {
  globalThis.ResizeObserver = class {
    constructor(callback: Callback) { resize = callback; }
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});
afterAll(() => { globalThis.ResizeObserver = RealResizeObserver; });

function element(height: number) {
  const el = document.createElement('div');
  el.getBoundingClientRect = () => ({ height } as DOMRect);
  return { el, setHeight: (next: number) => { el.getBoundingClientRect = () => ({ height: next } as DOMRect); resize([{ target: el }]); } };
}
const published = () => document.documentElement.style.getPropertyValue('--sticky-bottom');

test('nothing registered: 0px', () => {
  const unregister = registerStickyBottom(element(10).el);
  unregister();
  expect(published()).toBe('0px');
});

test('a registered element publishes its height, and 0px once it leaves', () => {
  const { el } = element(64);
  const unregister = registerStickyBottom(el);
  expect(published()).toBe('64px');
  unregister();
  expect(published()).toBe('0px');
});

test('two elements add up', () => {
  const a = registerStickyBottom(element(64).el);
  const b = registerStickyBottom(element(20).el);
  expect(published()).toBe('84px');
  a();
  expect(published()).toBe('20px');
  b();
});

test('a resize is followed (the bar wraps onto a second line)', () => {
  const { el, setHeight } = element(64);
  const unregister = registerStickyBottom(el);
  setHeight(120);
  expect(published()).toBe('120px');
  unregister();
});
