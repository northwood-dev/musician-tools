import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ListSkeleton } from '../components/ListSkeleton';
import { LoadFailed } from '../components/LoadFailed';
import { artistAliasService, ArtistAliasConflictError } from '../services/artistAliasService';
import type { ArtistAliasWithCount } from '../services/artistAliasService';
import { searchKey } from '../utils/searchKey';
import { LiveNotice } from '../components/LiveNotice';
import { Page } from '../components/Page';
import { Card } from '../components/Card';
import { Field } from '../components/Field';
import { EmptyState } from '../components/EmptyState';

// #76: curators manage the artist aliases search uses. To change one, remove it and add it
// again. The count of Catalog entries is what makes a broken alias visible: the artist is free
// text, so renaming it in the Catalog leaves the alias finding nothing, without any error.
export default function CatalogArtistAliases() {
  const { user } = useAuth();
  const isCurator = !!user?.isCurator;

  const [aliases, setAliases] = useState<ArtistAliasWithCount[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [alias, setAlias] = useState('');
  const [artist, setArtist] = useState('');
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const [toRemove, setToRemove] = useState<ArtistAliasWithCount | null>(null);

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setAliases(await artistAliasService.listWithCounts());
    } catch {
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => {
    if (isCurator) load();
  }, [isCurator, load]);

  if (!isCurator) {
    return <Navigate to="/" replace />;
  }

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setDoneMessage(null);
    const newAlias = alias.trim();
    const newArtist = artist.trim();
    if (!searchKey(newAlias) || !searchKey(newArtist)) {
      setError('Enter an alias and an artist, with at least one letter or digit.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await artistAliasService.create({ alias: newAlias, artist: newArtist });
      setAlias('');
      setArtist('');
      setDoneMessage(`Alias "${newAlias}" added.`);
      await load();
    } catch (err) {
      if (err instanceof ArtistAliasConflictError) {
        setError(err.existing
          ? `"${err.existing.alias}" already exists, for ${err.existing.artist}.`
          : 'This alias already exists.');
      } else {
        setError('Could not add this alias.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (!toRemove || removing) return;
    setRemoving(true);
    setDoneMessage(null);
    setError(null);
    try {
      await artistAliasService.remove(toRemove.uid);
      setDoneMessage(`Alias "${toRemove.alias}" removed.`);
      await load();
    } catch {
      setError(`Could not remove "${toRemove.alias}".`);
      await load(); // it may already be gone: show what is really there
    } finally {
      setRemoving(false);
      setToRemove(null);
    }
  };

  return (
    <Page
      width="content"
      title="Artist aliases"
      description="Typing an alias in full also searches for its artist, in the Catalog and in every Songlist. It never decides that two songs are the same."
    >

      <Card as="form" onSubmit={handleAdd} noValidate className="mb-between-xl grid gap-between-md sm:grid-cols-short-long-action sm:items-end">
        <Field label="Alias">
          {control => <input {...control} className="input-base" value={alias} maxLength={255} onChange={e => setAlias(e.target.value)} placeholder="RHCP" />}
        </Field>
        <Field label="Artist">
          {control => <input {...control} className="input-base" value={artist} maxLength={255} onChange={e => setArtist(e.target.value)} placeholder="Red Hot Chili Peppers" />}
        </Field>
        <button type="submit" className="btn-primary min-h-tap-target" disabled={saving}>
          {saving ? 'Adding…' : 'Add alias'}
        </button>
      </Card>

      <LiveNotice tone="error" className="mb-between-lg">{error}</LiveNotice>
      <LiveNotice tone="success" className="mb-between-lg">{doneMessage}</LiveNotice>

      <LoadFailed failed={loadFailed} onRetry={load}>Couldn't load the artist aliases.</LoadFailed>

      {!loadFailed && aliases === null && <ListSkeleton rows={6} />}

      {!loadFailed && aliases?.length === 0 && (
        <EmptyState>No aliases yet.</EmptyState>
      )}

      {!loadFailed && aliases !== null && aliases.length > 0 && (
        <div className="overflow-auto rounded-lg border border-border">
          <table className="min-w-full text-sm">
            <thead className="bg-surface-muted">
              <tr className="text-left text-text-subtle">
                <th scope="col" className="px-inside-md py-inside-sm font-medium">Alias</th>
                <th scope="col" className="px-inside-md py-inside-sm font-medium">Artist</th>
                <th scope="col" className="px-inside-md py-inside-sm font-medium">Catalog</th>
                <th scope="col" className="px-inside-md py-inside-sm"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {aliases.map(row => (
                <tr key={row.uid} className="border-t border-border-subtle">
                  <td className="px-inside-md py-inside-sm font-medium text-text">{row.alias}</td>
                  <td className="px-inside-md py-inside-sm text-text-muted">{row.artist}</td>
                  <td className="px-inside-md py-inside-sm whitespace-nowrap">
                    {row.entryCount === 0
                      ? <span className="font-medium text-warning"><span aria-hidden="true">⚠ </span>No Catalog entry found</span>
                      : <span className="text-text-muted">{row.entryCount} {row.entryCount === 1 ? 'entry' : 'entries'}</span>}
                  </td>
                  <td className="px-inside-md py-inside-sm text-right">
                    <button
                      type="button"
                      className="btn-secondary btn-sm min-h-tap-target"
                      aria-label={`Remove alias ${row.alias}`}
                      onClick={() => setToRemove(row)}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Link to="/catalog/manage" className="inline-block mt-between-xl text-sm text-accent-text hover:underline">← Manage the Catalog</Link>

      <ConfirmDialog
        isOpen={toRemove !== null}
        title="Remove this alias"
        message={toRemove ? `Remove "${toRemove.alias}"? Typing it will no longer search for ${toRemove.artist}.` : ''}
        confirmText={removing ? 'Removing…' : 'Remove'}
        cancelText="Cancel"
        onConfirm={handleRemove}
        onCancel={() => { if (!removing) setToRemove(null); }}
      />
    </Page>
  );
}
