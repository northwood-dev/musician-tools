import { useEffect, type RefObject } from 'react';

// What is stuck at the bottom of the screen (#351): the selection bar today. Each registered
// element is measured (ResizeObserver) and the total height is published as the CSS variable
// --sticky-bottom on the document, 0px when nothing is registered. What must stay clear of it
// reads the variable: the toast sits above it (the `above-sticky` spacing in tokens.css).
// CSS anchor positioning would do this without script, but not in every browser yet.
const heights = new Map<Element, number>();
let observer: ResizeObserver | null = null;

function publish() {
  let total = 0;
  for (const height of heights.values()) total += height;
  document.documentElement.style.setProperty('--sticky-bottom', `${total}px`);
}

function observe(): ResizeObserver {
  observer ??= new ResizeObserver(entries => {
    for (const entry of entries) {
      if (heights.has(entry.target)) heights.set(entry.target, entry.target.getBoundingClientRect().height);
    }
    publish();
  });
  return observer;
}

// Registers an element; the returned function unregisters it.
export function registerStickyBottom(element: Element): () => void {
  heights.set(element, element.getBoundingClientRect().height);
  observe().observe(element);
  publish();
  return () => {
    heights.delete(element);
    observer?.unobserve(element);
    publish();
  };
}

// The element behind `ref` counts as stuck at the bottom while it is mounted.
export function useStickyBottom(ref: RefObject<Element | null>) {
  useEffect(() => {
    if (!ref.current) return undefined;
    return registerStickyBottom(ref.current);
  }, [ref]);
}
