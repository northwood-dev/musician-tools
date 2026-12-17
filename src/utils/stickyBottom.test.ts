import { registerStickyBottom } from './stickyBottom';

// #351: what is stuck at the bottom publishes how much of it it covers as --sticky-bottom, so the
// toast can sit above it. jsdom lays nothing out: each element says where it is; the screen is
// 800 px high, 1rem 16 px, the band a toast takes 5rem (80 px); the bar sticks 8 px off the bottom.
const SCREEN = 800;
const realInnerHeight = window.innerHeight;
const realRaf = window.requestAnimationFrame;
beforeAll(() => {
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: SCREEN });
  // run a scheduled publish at once
  window.requestAnimationFrame = (callback: FrameRequestCallback) => { callback(0); return 1; };
});
afterAll(() => {
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: realInnerHeight });
  window.requestAnimationFrame = realRaf;
});

function bar(top: number, height = 64) {
  const el = document.createElement('div');
  el.style.bottom = '8px';
  document.body.appendChild(el);
  const place = (nextTop: number) => {
    el.getBoundingClientRect = () => ({ top: nextTop, bottom: nextTop + height, height } as DOMRect);
  };
  place(top);
  return { el, moveTo: (nextTop: number) => { place(nextTop); window.dispatchEvent(new Event('scroll')); } };
}
const published = () => document.documentElement.style.getPropertyValue('--sticky-bottom');
const STUCK_TOP = SCREEN - 8 - 64; // 728

test('stuck: its own height', () => {
  const unregister = registerStickyBottom(bar(STUCK_TOP).el);
  expect(published()).toBe('64px');
  unregister();
  expect(published()).toBe('0px');
});

test('resting a little higher, where a toast would land on it: the toast still goes above it', () => {
  const unregister = registerStickyBottom(bar(STUCK_TOP - 20).el);
  // bottom at 772, within the band (720+): from its top (708) to its sticky place (792) = 84
  expect(published()).toBe('84px');
  unregister();
});

test('resting far up (a short list, or scrolled to the end): 0, the toast keeps its place', () => {
  const unregister = registerStickyBottom(bar(300).el);
  expect(published()).toBe('0px');
  unregister();
});

test('off screen below: 0', () => {
  const unregister = registerStickyBottom(bar(SCREEN + 10).el);
  expect(published()).toBe('0px');
  unregister();
});

test('a scroll is followed', () => {
  const { el, moveTo } = bar(300);
  const unregister = registerStickyBottom(el);
  expect(published()).toBe('0px');
  moveTo(STUCK_TOP);
  expect(published()).toBe('64px');
  unregister();
});

test('two elements: the largest cover', () => {
  const a = registerStickyBottom(bar(STUCK_TOP).el);
  const b = registerStickyBottom(bar(SCREEN - 8 - 20, 20).el);
  expect(published()).toBe('64px');
  a();
  expect(published()).toBe('20px');
  b();
});
