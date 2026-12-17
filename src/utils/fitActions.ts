// Priority+ for the selection bar (#351, #362): how many secondary actions fit next to the main
// one, the rest going into the Actions menu. Widths in pixels, as measured in the page.
//   room         the width the actions have
//   gap          the space between two of them
//   primary      the main action's width (0 when there is none): it always shows
//   actions      the Actions button's width
//   secondaries  the secondary actions' widths, most important first: the last one leaves first
//   alwaysMenu   the Actions button shows anyway (a destructive action lives in it)
// Returns how many secondaries show, from the most important. Nothing measured yet (room 0: no
// layout, a first render) shows them all: the bar must never start empty.
export function fitActions({ room, gap, primary, actions, secondaries, alwaysMenu }: {
  room: number;
  gap: number;
  primary: number;
  actions: number;
  secondaries: number[];
  alwaysMenu: boolean;
}): number {
  if (room <= 0) return secondaries.length;
  for (let shown = secondaries.length; shown > 0; shown--) {
    const widths = [primary, ...secondaries.slice(0, shown), alwaysMenu || shown < secondaries.length ? actions : 0].filter(w => w > 0);
    const total = widths.reduce((sum, w) => sum + w, 0) + gap * (widths.length - 1);
    if (total <= room) return shown;
  }
  return 0;
}
