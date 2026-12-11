import { useId } from 'react';
import { Dialog } from './Dialog';
import { setShortcutsEnabled, useShortcutsEnabled } from '../hooks/useShortcutsEnabled';

// #187 / #202: the "Keyboard shortcuts" help, opened by "?" or the footer link. On the
// Dialog block (#203): modal, Escape / ✕ / backdrop close it, focus goes back.
const SHORTCUTS: { keys: string; action: string; where: string }[] = [
  { keys: '/', action: 'Search', where: 'Songlist, Catalog' },
  { keys: 'n', action: 'Add a song', where: 'Songlist' },
  { keys: 'Esc', action: 'Back to the songlist', where: 'Song page' },
  { keys: '?', action: 'This help', where: 'Everywhere' },
];

export function KeyboardShortcutsHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  const hintId = useId();
  const enabled = useShortcutsEnabled();
  return (
    <Dialog open={open} onClose={onClose} title="Keyboard shortcuts" size="md">
      <table className="w-full text-sm">
        <tbody>
          {SHORTCUTS.map(s => (
            <tr key={s.keys} className="border-t border-border-subtle">
              <td className="py-inside-sm pr-inside-md w-12">
                <kbd className="rounded-sm border border-border-strong bg-surface-hover px-inside-sm py-inside-xs font-mono text-xs">{s.keys}</kbd>
              </td>
              <td className="py-inside-sm">{s.action}</td>
              <td className="py-inside-sm text-right text-text-subtle">{s.where}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <label className="flex items-center justify-between gap-between-md border-t border-border-subtle mt-between-lg pt-inside-lg text-sm">
        <span>
          Keyboard shortcuts: <strong>{enabled ? 'On' : 'Off'}</strong>
          <span id={hintId} className="block text-xs text-text-subtle">Turn them off if single keys get in your way (screen reader, voice control). “?” keeps working.</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label="Keyboard shortcuts"
          aria-describedby={hintId}
          checked={enabled}
          onChange={e => setShortcutsEnabled(e.target.checked)}
        />
      </label>
    </Dialog>
  );
}
