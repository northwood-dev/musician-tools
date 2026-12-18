import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Dialog } from './Dialog';
import { Notice } from './Notice';
import { FormError } from './FormError';
import type { CatalogSuggestionLine, MergeDecision, MergeDecisions, SuggestionDifference } from '../services/catalogService';
import { formatSecondsToMmss } from '../utils/duration';
import { Card } from './Card';
import { plural } from '../utils/plural';

// #237: "Merge into the Catalog entry" — the song is already published, and some suggested values
// differ from the entry. Each differing field is decided: accept ONE suggested value (it corrects
// the entry) or reject (the entry keeps its value). Merge waits until every field is decided, so
// nothing is applied unseen. A suggested value equal to the entry's is not an "Accept" (it would
// change nothing): its users show on the Reject choice instead. When the group changed while
// the dialog was open, the page passes the line again with its current differences and a
// `notice`: the choices start over (the form is keyed by the differences).

const FIELD_LABEL: Record<SuggestionDifference['field'], string> = {
  key: 'Key',
  mode: 'Mode',
  bpm: 'BPM',
  timeSignature: 'Time signature',
  durationSeconds: 'Duration',
  language: 'Languages',
  genre: 'Genres',
  pitchStandard: 'Pitch standard',
  album: 'Album',
};

function show(field: SuggestionDifference['field'], value: SuggestionDifference['catalog']): string {
  if (value == null) return 'nothing';
  if (Array.isArray(value)) return value.join(', ');
  if (field === 'durationSeconds' && typeof value === 'number') return formatSecondsToMmss(value);
  return String(value);
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const usersLabel = (users: number) => `${users} ${plural(users, 'user')}`;

export function MergeSuggestionDialog({
  line,
  notice = null,
  error = null,
  errorAttempt,
  busy,
  onCancel,
  onMerge,
}: {
  /** The line to merge; null = closed. */
  line: CatalogSuggestionLine | null;
  /** Why the dialog is shown again (the group changed), if it is. */
  notice?: string | null;
  /** Why the last Merge failed: shown in the dialog, above its buttons (#379, #352). */
  error?: string | null;
  /** Bumped on each Merge, so a repeated failure is announced again (FormError's `attempt`). */
  errorAttempt?: number;
  busy: boolean;
  onCancel: () => void;
  onMerge: (decisions: MergeDecisions) => void;
}) {
  return (
    <Dialog open={line !== null} onClose={() => { if (!busy) onCancel(); }} title="Merge into the Catalog entry" size="md">
      {line && (
        <MergeForm
          key={`${line.id} ${JSON.stringify(line.catalog?.differences)}`}
          line={line}
          notice={notice}
          error={error}
          errorAttempt={errorAttempt}
          busy={busy}
          onCancel={onCancel}
          onMerge={onMerge}
        />
      )}
    </Dialog>
  );
}

function MergeForm({ line, notice, error, errorAttempt, busy, onCancel, onMerge }: {
  line: CatalogSuggestionLine;
  notice: string | null;
  error: string | null;
  errorAttempt?: number;
  busy: boolean;
  onCancel: () => void;
  onMerge: (decisions: MergeDecisions) => void;
}) {
  const differences = line.catalog?.differences ?? [];
  const [decisions, setDecisions] = useState<MergeDecisions>({});
  const allDecided = differences.every(d => decisions[d.field] !== undefined);

  return (
    <form
      className="flex flex-col gap-between-lg"
      onSubmit={(e) => { e.preventDefault(); if (allDecided && !busy) onMerge(decisions); }}
    >
      {notice && <Notice tone="warning">{notice}</Notice>}
      <p className="text-sm text-text-muted">
        Decide each value that differs. Accepting one corrects the Catalog entry; then the suggesters&apos; songs are tied to it.
        Suggesters who left a value empty will be offered the Catalog&apos;s value.
      </p>
      {differences.map(difference => {
        const label = FIELD_LABEL[difference.field];
        const keptBy = difference.suggested.find(s => same(s.value, difference.catalog));
        const others = difference.suggested.filter(s => !same(s.value, difference.catalog));
        const name = `merge-${difference.field}`;
        const current = decisions[difference.field];
        const choose = (decision: MergeDecision) => setDecisions(prev => ({ ...prev, [difference.field]: decision }));
        return (
          <Card as="fieldset" key={difference.field} tone="nested">
            <legend className="px-inside-xs text-sm font-medium text-text">{label}</legend>
            <p className="text-sm text-text-muted mb-between-sm">Catalog: {show(difference.field, difference.catalog)}</p>
            <div className="flex flex-col gap-between-xs">
              {others.map(option => (
                <label key={JSON.stringify(option.value)} className="flex items-center gap-between-sm text-sm min-h-tap-target cursor-pointer">
                  <input
                    type="radio"
                    name={name}
                    checked={typeof current === 'object' && same(current.accept, option.value)}
                    onChange={() => choose({ accept: option.value })}
                    disabled={busy}
                  />
                  Accept {show(difference.field, option.value)} ({usersLabel(option.users)})
                </label>
              ))}
              <label className="flex items-center gap-between-sm text-sm min-h-tap-target cursor-pointer">
                <input
                  type="radio"
                  name={name}
                  checked={current === 'reject'}
                  onChange={() => choose('reject')}
                  disabled={busy}
                />
                Reject — keep {show(difference.field, difference.catalog)}{keptBy ? ` (${usersLabel(keptBy.users)})` : ''}
              </label>
            </div>
          </Card>
        );
      })}
      <FormError message={error} attempt={errorAttempt} />
      <div className="flex flex-wrap items-center justify-between gap-between-sm">
        <Link to={`/catalog/admin/${line.catalog?.uid}`} className="btn-link">Edit the Catalog entry</Link>
        <div className="flex gap-between-sm">
          <button type="button" className="btn-secondary" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={!allDecided || busy}>
            {busy ? 'Merging…' : 'Merge'}
          </button>
        </div>
      </div>
    </form>
  );
}
