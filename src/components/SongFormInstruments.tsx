import { useState } from 'react';
import type { SongPlay } from '../services/songPlayService';
import { instrumentTechniquesMap, instrumentTuningsMap } from '../constants/instrumentTypes';
import { instrumentLinkError } from '../utils/streamingLinks';
import { CloseButton } from './CloseButton';
import { Chip, ToggleChip } from './Chip';
import { LastPlayedValue } from './LastPlayedValue';
import { Disclosure } from './Disclosure';
import { Field, FieldError } from './Field';
import { Select } from './Select';
import { cn } from '../utils/cn';
import { Card } from './Card';
import { ConfirmDialog } from './ConfirmDialog';

// The caption over a group of controls (stars, chips, link fields): not a field's label.
const GROUP_CAPTION = 'block text-sm font-medium text-text-muted mb-between-sm';

interface SongFormInstrumentsProps {
  // Instruments data
  currentInstruments: string[];
  capo: number | null;
  instrumentDifficulty: Record<string, number | null>;
  instrumentTuning: Record<string, string | null>;
  currentTechniques: string[];
  instrumentLinks: Record<string, Array<{ label?: string; url: string }>> | null;
  myInstrumentUid: string | undefined;
  
  // Callbacks
  onChangeInstruments: (instruments: string[]) => void;
  onSetInstrumentDifficulty?: (instrumentType: string, difficulty: number | null) => void;
  onSetCapo?: (capo: number | null) => void;
  onSetInstrumentTuning?: (instrumentType: string, tuning: string | null) => void;
  onToggleTechnique: (technique: string) => void;
  onSetInstrumentLinksForInstrument?: (instrumentType: string, links: Array<{ label?: string; url: string }>) => void;
  onSetMyInstrumentUid: (uid: string | undefined) => void;
  onMarkAsPlayedNow?: (instrumentType: string) => void;
  
  // Additional data
  myInstruments?: Array<{ uid: string; name: string; type?: string | null }>;
  songPlays?: SongPlay[];
  /** #242: this song's plays didn't load — "?" (unknown), not "-" (never played). */
  playsUnknown?: boolean;
  formatLastPlayed?: (dateString: string | undefined) => string;
  mode: 'add' | 'edit';
  loading: boolean;
  
  // UI state
  expandedInstruments: Set<string>;
  setExpandedInstruments: (instruments: Set<string>) => void;
}

const getAvailableTechniques = (instrumentType: string) => {
  if (!instrumentType) return [];
  const list = instrumentTechniquesMap[instrumentType] || [];
  return [...list].sort((a, b) => a.localeCompare(b));
};

const getAvailableTunings = (instrumentType: string) => {
  if (!instrumentType) return [];
  return instrumentTuningsMap[instrumentType] || [];
};

const getLastPlayedForInstrument = (instrumentType: string, plays: SongPlay[] = [], formatter: (date: string | undefined) => string = (d) => d || '-'): string => {
  if (!plays || plays.length === 0) return '-';
  const instrumentPlays = plays.filter(p => p.instrumentType === instrumentType);
  if (instrumentPlays.length === 0) return '-';
  return formatter(instrumentPlays[0].playedAt);
};

export default function SongFormInstruments(props: SongFormInstrumentsProps) {
  const {
    currentInstruments,
    capo,
    instrumentDifficulty,
    instrumentTuning,
    currentTechniques,
    instrumentLinks,
    myInstrumentUid,
    onChangeInstruments,
    onSetInstrumentDifficulty,
    onSetCapo,
    onSetInstrumentTuning,
    onToggleTechnique,
    onSetInstrumentLinksForInstrument,
    onSetMyInstrumentUid,
    onMarkAsPlayedNow,
    myInstruments,
    songPlays,
    playsUnknown = false,
    formatLastPlayed,
    mode,
    loading,
    expandedInstruments,
    setExpandedInstruments,
  } = props;

  const [newLinkInputs, setNewLinkInputs] = useState<Record<string, { label: string; url: string }>>({});
  // Why the last link typed for an instrument was refused (#111), shown under its link fields.
  const [linkErrors, setLinkErrors] = useState<Record<string, string | null>>({});
  const [hoveredDifficulty, setHoveredDifficulty] = useState<Record<string, number | null>>({});
  // The instrument whose removal awaits confirmation (#326).
  const [pendingRemoval, setPendingRemoval] = useState<string | null>(null);

  const removeInstrument = (instrumentType: string) => {
    onChangeInstruments(currentInstruments.filter(i => i !== instrumentType));
    const next = new Set(expandedInstruments);
    next.delete(instrumentType);
    setExpandedInstruments(next);
  };

  return (
    <div className="space-y-between-sm">
      {currentInstruments.map((instrumentType) => {
        const isExpanded = expandedInstruments.has(instrumentType);
        const filteredMyInstruments = instrumentType && myInstruments && myInstruments.length > 0
          ? myInstruments.filter(mi => (mi.type || '').toLowerCase() === instrumentType.toLowerCase())
          : [];
        const instrumentTechniques = getAvailableTechniques(instrumentType);
        
        return (
          // A card inside the form's card (#285); the body shares its surface.
          <Card key={instrumentType} tone="nested" padding="none" className="overflow-hidden">
          <Disclosure
            className="divide-y divide-border-rest"
            title={instrumentType}
            open={isExpanded}
            onToggle={() => {
              const next = new Set(expandedInstruments);
              if (next.has(instrumentType)) {
                next.delete(instrumentType);
              } else {
                next.add(instrumentType);
              }
              setExpandedInstruments(next);
            }}
            bodyClassName="p-inside-lg space-y-between-md"
            aside={<>
            {formatLastPlayed && (
              <span className="text-sm text-text-muted whitespace-nowrap">
                Last played: <span className="font-medium"><LastPlayedValue unknown={playsUnknown} value={getLastPlayedForInstrument(instrumentType, songPlays, formatLastPlayed)} /></span>
              </span>
            )}
            {onMarkAsPlayedNow && mode === 'edit' && (
              <button
                type="button"
                className="btn-primary btn-sm whitespace-nowrap"
                onClick={(e) => {
                  e.stopPropagation();
                  onMarkAsPlayedNow(instrumentType);
                }}
                disabled={loading}
                title="Mark this instrument as played"
              >
                Mark as played
              </button>
            )}
            </>}
          >
            {/* Difficulty */}
            <div>
              <span className={GROUP_CAPTION}>Difficulty</span>
              <div className="flex items-center gap-between-sm">
                {[1, 2, 3, 4, 5].map((val) => {
                  const current = instrumentDifficulty[instrumentType] ?? null;
                  const hovered = hoveredDifficulty[instrumentType];
                  const filled = (hovered !== null && hovered !== undefined) ? (val <= hovered) : (current !== null && val <= current);
                  return (
                    <button
                      key={val}
                      type="button"
                      className={cn('text-2xl focus:outline-hidden disabled:opacity-50', filled ? 'text-rating-on' : 'text-rating-off')}
                      onMouseEnter={() => setHoveredDifficulty(prev => ({ ...prev, [instrumentType]: val }))}
                      onMouseLeave={() => setHoveredDifficulty(prev => ({ ...prev, [instrumentType]: null }))}
                      onClick={() => {
                        if (onSetInstrumentDifficulty) {
                          const newVal = current === val ? null : val;
                          onSetInstrumentDifficulty(instrumentType, newVal);
                        }
                      }}
                      disabled={loading}
                      title={`Difficulty ${val}`}
                    >
                      ★
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tuning */}
            {getAvailableTunings(instrumentType).length > 0 && (
              <Field label="Tuning">
                {control => (
                  <Select
                    {...control}
                    // Named after its row, so two open rows' menus are told apart (#305).
                    aria-label={`${instrumentType} tuning`}
                    value={instrumentTuning[instrumentType] || ''}
                    onValueChange={(value) => {
                      if (onSetInstrumentTuning) {
                        onSetInstrumentTuning(instrumentType, value || null);
                      }
                    }}
                    options={getAvailableTunings(instrumentType)}
                    emptyLabel="Standard tuning"
                    disabled={loading}
                  />
                )}
              </Field>
            )}

            {/* Capo (Guitar only) */}
            {instrumentType === 'Guitar' && (
              <Field label="Capo">
                {control => (
                  <input
                    {...control}
                    className="input-base"
                    type="number"
                    min={1}
                    max={12}
                    step={1}
                    value={capo ?? ''}
                    onChange={(e) => {
                      if (onSetCapo) {
                        onSetCapo(e.target.value === '' ? null : Number(e.target.value));
                      }
                    }}
                    disabled={loading}
                  />
                )}
              </Field>
            )}

            {/* My Instrument */}
            {filteredMyInstruments.length > 0 && (
              <Field label="My Instrument">
                {control => (
                  <Select
                    {...control}
                    aria-label={`My ${instrumentType}`}
                    // The song links one instrument of mine; another type's reads as unlinked here.
                    value={filteredMyInstruments.find(mi => mi.uid === myInstrumentUid)?.uid ?? ''}
                    onValueChange={(value) => onSetMyInstrumentUid(value || undefined)}
                    options={filteredMyInstruments.map(mi => ({ value: mi.uid, label: mi.name }))}
                    placeholder="Select one of my instruments"
                    clearLabel="No instrument of mine"
                    disabled={loading}
                  />
                )}
              </Field>
            )}

            {/* Techniques */}
            {instrumentTechniques.length > 0 && (
              <div>
                <span className={GROUP_CAPTION}>Techniques</span>
                <div className="flex flex-wrap gap-between-sm">
                  {instrumentTechniques.map((tech) => {
                    const selected = currentTechniques.includes(tech);
                    return (
                      <ToggleChip key={tech} pressed={selected} onToggle={() => onToggleTechnique(tech)} disabled={loading} title={tech}>
                        {tech}
                      </ToggleChip>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Instrument Links */}
            <div>
              <span className={GROUP_CAPTION}>Links for {instrumentType}</span>
              {(instrumentLinks?.[instrumentType]?.length ?? 0) > 0 && (
                <div className="flex flex-wrap gap-between-sm mb-between-sm">
                  {(instrumentLinks?.[instrumentType] || []).map((link, idx) => (
                    <Chip key={`${link.url}-${idx}`} className="text-text">
                      <a
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:underline truncate max-w-48"
                      >
                        {link.label || link.url}
                      </a>
                      <CloseButton label="Remove link" onClick={() => {
                          const currentLinks = instrumentLinks?.[instrumentType] ?? [];
                          const nextLinks = currentLinks.filter((_, i) => i !== idx);
                          if (onSetInstrumentLinksForInstrument) {
                            onSetInstrumentLinksForInstrument(instrumentType, nextLinks);
                          }
                        }} disabled={loading} />
                    </Chip>
                  ))}
                </div>
              )}
              <div className="space-y-between-sm">
                <input
                  className="input-base"
                  type="text"
                  placeholder="Label (optional)"
                  value={(newLinkInputs[instrumentType]?.label) || ''}
                  onChange={(e) => { setNewLinkInputs(prev => ({ ...prev, [instrumentType]: { ...(prev[instrumentType] || { label: '', url: '' }), label: e.target.value } })); setLinkErrors(prev => ({ ...prev, [instrumentType]: null })); }}
                  disabled={loading}
                />
                <div className="flex gap-between-sm">
                  <input
                    className="input-base flex-1"
                    type="url"
                    placeholder="https://example.com"
                    value={(newLinkInputs[instrumentType]?.url) || ''}
                    onChange={(e) => { setNewLinkInputs(prev => ({ ...prev, [instrumentType]: { ...(prev[instrumentType] || { label: '', url: '' }), url: e.target.value } })); setLinkErrors(prev => ({ ...prev, [instrumentType]: null })); }}
                    disabled={loading}
                  />
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => {
                      const val = newLinkInputs[instrumentType] || { label: '', url: '' };
                      const url = (val.url || '').trim();
                      if (!url) return;
                      const label = (val.label || '').trim();
                      const currentLinks = instrumentLinks?.[instrumentType] ?? [];
                      const problem = instrumentLinkError(url, label, currentLinks.length);
                      if (problem) {
                        setLinkErrors(prev => ({ ...prev, [instrumentType]: problem }));
                        return;
                      }
                      setLinkErrors(prev => ({ ...prev, [instrumentType]: null }));
                      const nextLinks = [...currentLinks, { url, label: label || undefined }];
                      if (onSetInstrumentLinksForInstrument) {
                        onSetInstrumentLinksForInstrument(instrumentType, nextLinks);
                      }
                      setNewLinkInputs(prev => ({ ...prev, [instrumentType]: { label: '', url: '' } }));
                    }}
                    disabled={loading}
                  >
                    Add link
                  </button>
                </div>
                {linkErrors[instrumentType] && (
                  <FieldError>{linkErrors[instrumentType]}</FieldError>
                )}
                <p className="text-xs text-text-subtle">Add resources for this instrument (videos, tabs, lessons).</p>
              </div>
            </div>

            {/* Remove (#326): at the end of the opened row, after a confirmation. */}
            <div className="flex justify-end border-t border-border-subtle pt-inside-sm">
              <button
                type="button"
                className="btn-danger btn-sm"
                onClick={() => setPendingRemoval(instrumentType)}
                disabled={loading}
              >
                Remove {instrumentType}
              </button>
            </div>
          </Disclosure>
          </Card>
        );
      })}
      <ConfirmDialog
        isOpen={pendingRemoval !== null}
        title={`Remove ${pendingRemoval ?? ''}?`}
        message={`Remove ${pendingRemoval ?? ''} from this song? Its difficulty, tuning and links will be lost.`}
        confirmText="Remove"
        cancelText="Cancel"
        isDangerous
        onConfirm={() => {
          if (pendingRemoval) removeInstrument(pendingRemoval);
          setPendingRemoval(null);
        }}
        onCancel={() => setPendingRemoval(null)}
      />
    </div>
  );
}
