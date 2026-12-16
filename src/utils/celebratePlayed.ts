// The "Mark as played" celebration (#344): once a play is recorded, the button that recorded it
// bumps, a halo widens around it, two notes ♪ ♫ rise in a zigzag and a smaller ♩ leaves at a
// slant, about a second in all (variant "H", picked on the real page). Decorative: aria-hidden,
// no pointer events; the toast stays the announcement. The look is in index.css (played-*), its
// values in tokens.css.
// The layer is portalled on the body, placed over the button's rectangle (in page coordinates,
// measured on the next frame): inside the button's subtree, a glass-effect ancestor would become
// its containing block. Each call is its own celebration, and cleans itself up. Under reduced
// motion it draws nothing at all.
const NOTES = [
  { glyph: '♪', className: 'played-note played-note-first' },
  { glyph: '♫', className: 'played-note played-note-second' },
  { glyph: '♩', className: 'played-note played-note-slant' },
];

// Past the longest animation (the ♫: its stagger plus its duration), in case an animationend
// never comes (the tab hidden, the motion setting changed mid-way).
const CLEANUP_MS = 3000;

export function celebratePlayed(button: HTMLElement | null) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  // Measured on the next frame: the mark's own updates (a "No duration" notice above the
  // selection bar…) may still move the button when the mark resolves.
  requestAnimationFrame(() => { if (button?.isConnected) draw(button); });
}

function draw(button: HTMLElement) {
  const rect = button.getBoundingClientRect();
  const layer = document.createElement('div');
  layer.className = 'played-celebration';
  layer.setAttribute('aria-hidden', 'true');
  // In page coordinates, so a scroll during the celebration moves it with the button.
  Object.assign(layer.style, { left: `${rect.left + window.scrollX}px`, top: `${rect.top + window.scrollY}px`, width: `${rect.width}px`, height: `${rect.height}px` });

  const halo = document.createElement('span');
  halo.className = 'played-halo';
  layer.append(halo);
  for (const { glyph, className } of NOTES) {
    const note = document.createElement('span');
    note.className = className;
    note.textContent = glyph;
    layer.append(note);
  }

  let running = layer.childElementCount;
  const remove = () => layer.remove();
  layer.addEventListener('animationend', () => { if (--running === 0) remove(); });
  window.setTimeout(remove, CLEANUP_MS);
  document.body.append(layer);

  // Restart the bump if it is still running from a mark just before.
  button.classList.remove('played-bump');
  void button.offsetWidth;
  button.classList.add('played-bump');
  button.addEventListener('animationend', () => button.classList.remove('played-bump'), { once: true });
}
