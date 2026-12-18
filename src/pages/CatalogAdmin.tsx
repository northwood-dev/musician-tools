import { useEffect, useRef, useState } from 'react';
import { Navigate, useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { catalogService, CatalogConflictError, CatalogNotFoundError } from '../services/catalogService';
import type { CreateCatalogDTO, CatalogSong, CatalogFacets } from '../services/catalogService';
import { useAutosave, type SaveStatus } from '../hooks/useAutosave';
import { AutocompleteInput } from '../components/AutocompleteInput';
import { songService } from '../services/songService';
import { parseDurationToSeconds, formatSecondsToMmss } from '../utils/duration';
import { keyOptions, modeOptions, timeSignatureOptions, genreOptions, languageOptions } from '../utils/songFieldOptions';
import { DuplicateBanner } from '../components/DuplicateBanner';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { LoadFailed } from '../components/LoadFailed';
import { useToast } from '../contexts/ToastContext';
import { StreamingLinksEditor } from '../components/StreamingLinksEditor';
import { listOf } from '../utils/listOf';
import { Page, PageTitle } from '../components/Page';
import { Card } from '../components/Card';
import { Field } from '../components/Field';
import { Select } from '../components/Select';
import { RemovableChip } from '../components/Chip';
import { songLabel } from '../utils/songLabel';

// Curator-only admin screen to create a Catalog entry (story 19.2). Utilitarian
// (DL-14): reuses the design-system utilities, restricted to the INTRINSIC fields
// (DL-17) — no instrument/personal fields. Auto-fill reuses songService.lookupMetadata
// and merges NON-destructively (never overwrites a typed value).

const emptyForm: CreateCatalogDTO = {
  title: '',
  artist: '',
  album: '',
  key: '',
  bpm: null,
  mode: '',
  timeSignature: '',
  durationSeconds: null,
  language: [],
  genre: [],
  streamingLinks: [],
  pitchStandard: 440,
};

// Map a fetched CatalogSong -> the editable form DTO (story 19.5 edit mode). Drops
// uid/timestamps, coerces nullable columns to the form's empty representation, and
// clones streamingLinks so editing never mutates the fetched object.
const mapEntryToForm = (e: CatalogSong): CreateCatalogDTO => ({
  title: e.title ?? '',
  artist: e.artist ?? '',
  album: e.album ?? '',
  key: e.key ?? '',
  bpm: e.bpm ?? null,
  mode: e.mode ?? '',
  timeSignature: e.timeSignature ?? '',
  durationSeconds: e.durationSeconds ?? null,
  language: listOf(e.language),
  genre: listOf(e.genre),
  streamingLinks: (e.streamingLinks ?? []).map(l => ({ ...l })),
  pitchStandard: e.pitchStandard ?? 440,
});

export default function CatalogAdmin() {
  const { user } = useAuth();

  const [form, setForm] = useState<CreateCatalogDTO>(emptyForm);
  const [metadataLoading, setMetadataLoading] = useState(false);
  const [metadataSource, setMetadataSource] = useState<string | null>(null);
  const toast = useToast();
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  // Duration is entered as m:ss (like the SongForm). durationText is the source while
  // typing; committed to form.durationSeconds on blur. Re-sync when the underlying
  // value changes out-of-band (auto-fill, reset) without clobbering in-progress typing.
  const [durationText, setDurationText] = useState('');
  useEffect(() => {
    const parsed = parseDurationToSeconds(durationText);
    if (parsed !== (form.durationSeconds ?? null)) {
      setDurationText(form.durationSeconds != null ? formatSecondsToMmss(form.durationSeconds) : '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.durationSeconds]);

  // Edit mode (story 19.5): /catalog/admin/:uid reuses this form to update an
  // existing fiche in place. No uid = create mode (story 19.2, unchanged).
  const { uid } = useParams();
  const isEdit = Boolean(uid);
  // #215: the Suggestions line this draft was accepted from (Accept opens it with ?suggestion=).
  const [searchParams] = useSearchParams();
  const suggestionId = searchParams.get('suggestion') || undefined;
  const navigate = useNavigate();
  const [loading, setLoading] = useState(isEdit);
  const [notFound, setNotFound] = useState(false);
  // #379: a failed load stays in place, with Retry (#352) — not a toast over an empty form.
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Story 19.6 — autosave + draft/publish. `workingUid` is the entry being autosaved
  // (from the route in edit mode; set after the lazy create in create mode). `isDraft`
  // drives the Publish button. Refs guard re-entrancy / self-clobber (StrictMode-safe).
  const [workingUid, setWorkingUid] = useState<string | null>(uid ?? null);
  const [isDraft, setIsDraft] = useState(true); // a fresh entry is a draft until published
  // saveStatus is owned here (shown on the right of the page title); the shared useAutosave hook
  // only DRIVES it. Widened to the hook's SaveStatus union — 'conflict' is never used here.
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [publishing, setPublishing] = useState(false);
  const [dupMessage, setDupMessage] = useState<string | null>(null); // duplicate exists → block save + hide Publish
  const creatingRef = useRef(false); // domain double-create guard (workingUid state lags the lazy create)
  const justCreatedRef = useRef(false);
  // form JSON as last loaded/saved (review F3). INVARIANT: every write to
  // baselineRef.current MUST be paired with a setState in the same tick — useAutosave
  // reads `baseline` at render time (not the live ref), so a write without a re-render
  // would silently leave the hook's no-op check comparing against a stale baseline.
  const baselineRef = useRef<string>(JSON.stringify(emptyForm));
  const dupRef = useRef(false); // a duplicate (title, artist) already exists → block autosave (19.6 revised)

  // Pre-fill the form from the existing entry. `active` guard makes it StrictMode-
  // safe (double-mount) and cancels a stale response if the uid changes mid-flight.
  useEffect(() => {
    if (!uid) return;
    setWorkingUid(uid);
    // We just created this draft ourselves (lazy create) → the form is already in sync;
    // refetching would clobber in-progress typing. Clear the flag and skip the load.
    if (justCreatedRef.current) {
      justCreatedRef.current = false;
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setNotFound(false);
    setLoadFailed(false);
    catalogService.getCatalogEntry(uid)
      .then(entry => {
        if (!active) return;
        const mapped = mapEntryToForm(entry);
        setForm(mapped);
        baselineRef.current = JSON.stringify(mapped); // loaded content is already saved (F3)
        setDurationText(mapped.durationSeconds != null ? formatSecondsToMmss(mapped.durationSeconds) : '');
        setIsDraft(entry.publishedAt == null);
        setLoading(false);
      })
      .catch(err => {
        if (!active) return;
        if (err instanceof CatalogNotFoundError) {
          setNotFound(true);
        } else {
          setLoadFailed(true);
        }
        setLoading(false);
      });
    return () => { active = false; };
  }, [uid, reloadToken]);

  // Autosave (19.6) via the shared useAutosave engine (story 19.7). The FIRST non-empty
  // change in create mode lazily POSTs a draft, then we switch to edit mode (navigate
  // replace); afterwards every change PUTs. No manual Save button. The hook owns the
  // debounce / in-flight lock / baseline no-op / unmount flush; the callbacks below are
  // the Catalog-specific bits (the network call, the add→edit navigate, the dup rule).
  useAutosave<CreateCatalogDTO>({
    form,
    editingUid: workingUid,
    baseline: baselineRef.current, // owned here (loaded/saved snapshots), read for the no-op skip (F3)
    deps: [form],
    unmount: 'edit-only-save', // never CREATE a draft on unmount (F2) — only flush an edit
    scheduleWhen: () => !loading && !!(form.title || '').trim(), // no title / still loading → nothing to persist (F2)
    flushWhen: () => true, // unused (no manual flush) — the unmount path is edit-only
    blockedStatus: () => {
      if (!(form.title || '').trim()) return 'block'; // a title is the entry's identity — never autosave without one (F2)
      if (dupRef.current) return 'idle'; // a duplicate exists → never persist it (19.6 revised)
      return null;
    },
    setSaveStatus,
    onCreate: async (f, snapshot) => {
      if (!creatingRef.current) {
        creatingRef.current = true;
        const created = await catalogService.createCatalogEntry(f);
        justCreatedRef.current = true;
        setWorkingUid(created.uid);
        navigate(`/catalog/admin/${created.uid}`, { replace: true });
      }
      baselineRef.current = snapshot; // this content is now persisted (F3)
      return { finalize: true };
    },
    onUpdate: async (uidToSave, f, snapshot) => {
      await catalogService.updateCatalogEntry(uidToSave, f);
      baselineRef.current = snapshot; // this content is now persisted (F3)
    },
    onError: (err) => {
      creatingRef.current = false; // allow the next change to retry
      if (err instanceof CatalogConflictError) {
        // Backstop: the client dup-check missed a race → the GLOBAL unique index rejected
        // it. Block + surface (don't hammer the server on every keystroke).
        dupRef.current = true;
        setDupMessage('This artist and title already exist in the Catalog.');
        return 'idle';
      }
      return 'error';
    },
    // #392: an edit that fails once the editor is gone (saved on leaving, or still in flight)
    // is said on the page the curator arrives on.
    onNotSavedAfterLeaving: (reason, f) => {
      const name = songLabel({ title: f.title ?? '', artist: f.artist });
      // 'idle' is the duplicate here (blockedStatus, or the server's 409); 'block' an emptied title.
      if (reason === 'idle') toast.error(`Couldn't save your changes to "${name}": this artist and title already exist in the Catalog.`);
      else if (reason === 'error') toast.error(`Couldn't save your changes to "${name}".`);
    },
  });

  // Distinct catalog artists/albums for the field autocomplete (19.6 QA — parity with
  // the Song form). Optional: degrades to a plain input on failure.
  const [facets, setFacets] = useState<CatalogFacets | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    catalogService.getFacets(ctrl.signal, true).then(setFacets).catch(() => { /* autocomplete is optional */ });
    return () => ctrl.abort();
  }, []);

  // Duplicate guard (19.12): while typing, ask the server if the EXACT folded
  // (title, artist) key already exists in the Catalog (drafts AND published — curator
  // check). A match BLOCKS the autosave (dupRef) and hides Publish. This replaces the
  // 19.6 best-effort list+substring+client-fold (which could miss a dup past the first
  // 10 rows). The GLOBAL unique index 409 stays the backstop at save time.
  useEffect(() => {
    // Fail-open on every edit: unblock autosave immediately (review F1). The debounced
    // check below re-sets dupRef if it's still a dup (500ms < the 1200ms autosave); on
    // a check error/abort we stay unblocked and the server's GLOBAL unique index 409s
    // as the backstop — never a wedged form.
    dupRef.current = false;
    const title = (form.title || '').trim();
    if (!title) { setDupMessage(null); return; }
    const artist = (form.artist || '').trim();
    const ctrl = new AbortController();
    // The banner and the autosave block are one fact: they only ever clear together. A save's
    // 409 can set the block after this edit lifted it, so the check must lift it again.
    const clearDuplicate = () => {
      dupRef.current = false;
      setDupMessage(null);
    };
    const t = setTimeout(() => {
      catalogService.checkCatalogExists(title, artist, workingUid ?? undefined, ctrl.signal)
        .then(res => {
          if (ctrl.signal.aborted) return; // a newer check decides
          if (res.exists) {
            dupRef.current = true;
            setDupMessage(`"${songLabel({ title, artist })}" already exists in the Catalog.`);
          } else {
            clearDuplicate();
          }
        })
        .catch(() => {
          // Checked on OUR signal, not on the error's name: apiFetch's timeout is an AbortError
          // too, and that is a real failure, so the screen must match the fail-open form.
          if (!ctrl.signal.aborted) clearDuplicate();
        });
    }, 500);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [form.title, form.artist, workingUid]);

  // Role gate: a non-curator never sees the form (route is auth-gated; this adds
  // the role check). Not a 404 oracle — the admin surface is a privilege gate.
  if (!user?.isCurator) {
    return <Navigate to="/" replace />;
  }

  // Edit mode: loading / not-found interstitials (calm deep-link handling, AC8).
  // Loading, or a failed load (#379, #385): one page, so the failed-load region stays mounted
  // through Retry (LoadFailed's rule: a live region appearing with its message is not reliably
  // announced).
  if (isEdit && (loading || loadFailed)) {
    return (
      <Page width="content" back={{ label: 'Manage the Catalog', to: '/catalog/manage' }}>
        <PageTitle className="sr-only">Catalog entry</PageTitle>
        <LoadFailed failed={!loading && loadFailed} onRetry={() => setReloadToken(t => t + 1)}>Couldn't load the catalog entry.</LoadFailed>
        {loading && <p className="text-text-subtle">Loading…</p>}
      </Page>
    );
  }
  if (isEdit && notFound) {
    return (
      <Page width="content" title="Catalog entry not found" back={{ label: 'Manage the Catalog', to: '/catalog/manage' }}>
        <p className="text-sm text-text-subtle">It may have been removed from the Catalog.</p>
      </Page>
    );
  }

  const setField = <K extends keyof CreateCatalogDTO>(key: K, value: CreateCatalogDTO[K]) => {
    setForm(prev => ({ ...prev, [key]: value }));
    setConflictMessage(null);
  };

  // Never let a NaN reach a controlled input (React warns) or the INTEGER column.
  const parseNumber = (value: string): number | null => {
    if (value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  };

  const handleAutoFill = async () => {
    const title = (form.title || '').trim();
    const artist = (form.artist || '').trim();
    // Guard against no title/artist AND against an in-flight lookup/save (a save
    // resolving mid-lookup resets the form → the pending merge would ghost-fill it).
    if (!title || !artist || metadataLoading || publishing) return;

    setMetadataLoading(true);
    try {
      const meta = await songService.lookupMetadata(title, artist);
      setMetadataSource(meta?.source || null);

      // Merge inside the functional updater against prev (not the render closure), and
      // tolerate a metadata-less (null) response. Auto-fill adds no streaming link (#35).
      setForm(prev => {
        return {
          ...prev,
          bpm: prev.bpm ?? meta?.bpm ?? null,
          key: prev.key || meta?.key || '',
          mode: prev.mode || meta?.mode || '',
          timeSignature: prev.timeSignature || meta?.timeSignature || '',
          album: prev.album || meta?.album || '',
          durationSeconds: prev.durationSeconds ?? meta?.durationSeconds ?? null,
          genre: (Array.isArray(prev.genre) && prev.genre.length > 0)
            ? prev.genre
            : (Array.isArray(meta?.genres) && meta.genres.length > 0 ? meta.genres : prev.genre),
        };
      });
    } catch {
      toast.error("Couldn't auto-fill the metadata. Try again later.");
    } finally {
      setMetadataLoading(false);
    }
  };

  // Publish a draft (19.6): flush the latest content, then flip to published. A 409
  // (a published entry already owns the canonical key) surfaces the amber
  // DuplicateBanner and the entry stays a draft.
  const handlePublish = async () => {
    if (!workingUid || publishing) return;
    setPublishing(true);
    setConflictMessage(null);
    try {
      await catalogService.updateCatalogEntry(workingUid, form);
      if (suggestionId) {
        // #215: publishing links the suggesters' songs; back to the queue for the next one.
        await catalogService.publishCatalogEntry(workingUid, suggestionId);
        navigate('/catalog/manage/suggestions');
      } else {
        await catalogService.publishCatalogEntry(workingUid);
        navigate('/catalog/manage');
      }
    } catch (err) {
      if (err instanceof CatalogConflictError) {
        const t = (form.title || '').trim();
        const a = (form.artist || '').trim();
        setConflictMessage(a ? `A "${t}" by ${a} is already published in the Catalog.` : `A "${t}" is already published in the Catalog.`);
      } else {
        toast.error("Couldn't publish the catalog entry. Try again.");
      }
      setPublishing(false);
    }
  };

  // Delete the entry being edited (curator). A 404 (already gone) is treated as done. #379: a
  // failure rejects, so it shows in the window, which stays open for a retry (#352).
  const handleDelete = async () => {
    if (!uid) return;
    setDeleting(true);
    try {
      await catalogService.deleteCatalogEntry(uid);
      navigate('/catalog/manage');
    } catch (err) {
      if (err instanceof CatalogNotFoundError) { navigate('/catalog/manage'); return; }
      setDeleting(false);
      throw err;
    }
  };

  // Single-value dropdown (key/mode/timeSignature). An out-of-list value (e.g. from auto-fill)
  // still shows: the Select brick lists it, so nothing is silently dropped.
  const renderSelect = (param: 'key' | 'mode' | 'timeSignature', label: string, options: string[]) => {
    const value = (form[param] as string | null) ?? '';
    return (
      <Field label={label}>
        {control => (
          <Select
            {...control}
            value={value}
            onValueChange={v => { setForm(prev => ({ ...prev, [param]: v || null }) as CreateCatalogDTO); setConflictMessage(null); }}
            options={options}
            emptyLabel="—"
          />
        )}
      </Field>
    );
  };

  // Multi-select dropdown + removable chips (genre/language) — same values as the SongForm.
  const renderMulti = (param: 'genre' | 'language', label: string, options: string[]) => {
    const selected = listOf(form[param] as string[] | string | null);
    const change = (next: string[]) => { setForm(prev => ({ ...prev, [param]: next }) as CreateCatalogDTO); setConflictMessage(null); };
    return (
      <Field label={label}>
        {control => <>
          {/* An action menu: kept at "" so it returns to its prompt after each pick. */}
          <Select
            {...control}
            value=""
            onValueChange={v => { if (v && !selected.includes(v)) change([...selected, v]); }}
            options={options.filter(o => !selected.includes(o))}
            placeholder={`Add ${label.toLowerCase()}…`}
          />
          {selected.length > 0 && (
            <div className="flex flex-wrap gap-between-sm mt-between-sm">
              {selected.map(v => (
                <RemovableChip key={v} label={v} onRemove={() => change(selected.filter(x => x !== v))} />
              ))}
            </div>
          )}
        </>}
      </Field>
    );
  };

  return (
    <Page
      width="content"
      title={isEdit ? 'Edit catalog entry' : 'Curate the Catalog'}
      description={isEdit ? 'Update this shared song entry. Only intrinsic song fields — no instrument settings.' : 'Add a shared song entry. Only intrinsic song fields — no instrument settings.'}
      back={{ label: 'Manage the Catalog', to: '/catalog/manage' }}
      // Autosave: nothing to cancel, just leave by the link above; the save status and
      // Publish sit on the right of the title (#285: the sticky bar is gone).
      actions={
        <>
          <span className="text-xs text-text-subtle" aria-live="polite">
            {saveStatus === 'saving' ? 'Saving…' : saveStatus === 'saved' ? 'Saved ✓' : saveStatus === 'error' ? 'Save failed' : ''}
          </span>
          {isDraft && !dupMessage && (
            <button type="button" className="btn-primary" onClick={handlePublish} disabled={!workingUid || publishing || !(form.title || '').trim()}>
              {publishing ? 'Publishing…' : 'Publish'}
            </button>
          )}
        </>
      }
    >

      <Card as="form" onSubmit={e => e.preventDefault()} className="sm:p-inside-xl flex flex-col gap-between-lg">
        {/* Artist first (DL-18), then Title — same field order as the Song edit form. */}
        <Field label="Artist">
          {control => (
            <AutocompleteInput
              id={control.id}
              value={form.artist ?? ''}
              onValueChange={(v) => setField('artist', v)}
              suggestions={facets?.artist ?? []}
            />
          )}
        </Field>

        <Field label="Title">
          {control => (
            <input
              {...control}
              className="input-base"
              value={form.title}
              onChange={e => setField('title', e.target.value)}
              required
            />
          )}
        </Field>

        {/* Duplicate block right after artist+title (same component + spot as SongForm):
            the entry already exists (draft or published) → save is blocked and Publish
            hidden until the curator changes the title/artist. */}
        {(conflictMessage || dupMessage) && (
          <DuplicateBanner><p>{conflictMessage || dupMessage}</p></DuplicateBanner>
        )}

        <div>
          <button
            type="button"
            className="btn-secondary"
            onClick={handleAutoFill}
            disabled={metadataLoading || publishing || !(form.title || '').trim() || !(form.artist || '').trim()}
          >
            {metadataLoading ? 'Auto-filling…' : 'Auto-fill metadata'}
          </button>
          {metadataSource && <span className="ml-between-sm text-xs text-text-subtle">source: {metadataSource}</span>}
        </div>

        {/* Genre → Album → Language, then the numeric grids — mirrors SongForm. */}
        {renderMulti('genre', 'Genre', genreOptions)}

        <Field label="Album">
          {control => (
            <AutocompleteInput
              id={control.id}
              value={form.album ?? ''}
              onValueChange={(v) => setField('album', v)}
              suggestions={facets?.album ?? []}
            />
          )}
        </Field>

        {renderMulti('language', 'Language', languageOptions)}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-between-lg">
          <Field label="Duration (m:ss)">
            {control => (
              <input
                {...control}
                className="input-base"
                placeholder="3:45"
                value={durationText}
                onChange={e => setDurationText(e.target.value)}
                onBlur={() => { const s = parseDurationToSeconds(durationText); setField('durationSeconds', s); setDurationText(s != null ? formatSecondsToMmss(s) : ''); }}
              />
            )}
          </Field>
          <Field label="BPM">
            {control => <input {...control} type="number" className="input-base" value={form.bpm ?? ''} onChange={e => setField('bpm', parseNumber(e.target.value))} />}
          </Field>
          {renderSelect('timeSignature', 'Time signature', timeSignatureOptions)}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-between-lg">
          {renderSelect('key', 'Key', keyOptions)}
          {renderSelect('mode', 'Mode', modeOptions)}
          <Field label="Pitch standard (Hz)">
            {control => <input {...control} type="number" className="input-base" value={form.pitchStandard ?? ''} onChange={e => setField('pitchStandard', parseNumber(e.target.value))} />}
          </Field>
        </div>

        <StreamingLinksEditor
          mode="catalog"
          links={form.streamingLinks || []}
          onChange={(links) => setForm(prev => ({ ...prev, streamingLinks: links }))}
        />

        {isEdit && (
          <div className="pt-inside-sm">
            <button
              type="button"
              className="btn-danger"
              onClick={() => setDeleteOpen(true)}
              disabled={deleting}
            >
              Delete
            </button>
          </div>
        )}
      </Card>

      {isEdit && (
        <ConfirmDialog
          isOpen={deleteOpen}
          title="Delete catalog entry"
          message={`Delete ${(form.title || '').trim() ? `"${songLabel({ title: form.title, artist: form.artist })}"` : 'this entry'} from the Catalog? Users who already added this song keep their own copy.`}
          confirmText={deleting ? 'Deleting…' : 'Delete'}
          cancelText="Cancel"
          isDangerous
          onConfirm={handleDelete}
          onCancel={() => setDeleteOpen(false)}
          errorMessage="Couldn't delete the catalog entry."
        />
      )}

    </Page>
  );
}
