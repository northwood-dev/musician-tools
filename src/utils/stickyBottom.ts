import { useEffect, type RefObject } from 'react';

// What is stuck at the bottom of the screen (#351): the selection bar today. What must stay clear
// of it reads the CSS variable --sticky-bottom on the document: the toast sits above it (the
// `above-sticky` spacing in tokens.css: --sticky-bottom + 1.5rem).
// A sticky element only holds the bottom of the screen part of the time: placed after its list,
// it rests under it once the list has scrolled by, possibly far up the page. So each registered
// element says how much of the bottom it covers, on every resize (ResizeObserver) and scroll:
//   - stuck, or resting low enough that a toast at its usual place would land on it (its bottom
//     within BAND of the screen's): the height from its top to its sticky place (its own height
//     when stuck), so the toast's 1.5rem lands above it;
//   - higher up, or off screen: 0, the toast keeps its usual place.
// The variable is the largest cover, 0px when nothing is registered.
// CSS anchor positioning would do this without script, but not in every browser yet.

// The band a toast takes at its usual place: 1.5rem off the bottom plus its own line, with room.
const BAND_REM = 5;

const elements = new Set<Element>();
let observer: ResizeObserver | null = null;
let frame = 0;

function cover(element: Element): number {
  const rect = element.getBoundingClientRect();
  const screen = window.innerHeight;
  if (rect.height === 0 || rect.top >= screen) return 0;
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  if (rect.bottom < screen - BAND_REM * rem) return 0;
  const stuckAt = parseFloat(getComputedStyle(element).bottom) || 0;
  return Math.max(0, screen - stuckAt - rect.top);
}

function publish() {
  frame = 0;
  let largest = 0;
  for (const element of elements) largest = Math.max(largest, cover(element));
  document.documentElement.style.setProperty('--sticky-bottom', `${Math.round(largest)}px`);
}

function schedule() {
  if (!frame) frame = requestAnimationFrame(publish);
}

export function registerStickyBottom(element: Element): () => void {
  if (elements.size === 0) {
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
  }
  elements.add(element);
  observer ??= new ResizeObserver(schedule);
  observer.observe(element);
  publish();
  return () => {
    elements.delete(element);
    observer?.unobserve(element);
    if (elements.size === 0) {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    }
    publish();
  };
}

export function useStickyBottom(ref: RefObject<Element | null>) {
  useEffect(() => {
    if (!ref.current) return undefined;
    return registerStickyBottom(ref.current);
  }, [ref]);
}
