import { useCallback, useEffect, useState } from 'react';
// ...existing code...
// ...existing code...
import { instrumentService, type Instrument, type CreateInstrumentDTO, type UpdateInstrumentDTO } from '../services/instrumentService';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { instrumentTypeOptions } from '../constants/instrumentTypes';
import { useInlineRowSave } from '../hooks/useInlineRowSave';
import { ErrorBanner } from '../components/ErrorBanner';
import { Page } from '../components/Page';
import { EmptyState } from '../components/EmptyState';
import { ListSkeleton } from '../components/ListSkeleton';
import { LoadFailed } from '../components/LoadFailed';
import { Card } from '../components/Card';
import { Select } from '../components/Select';

// The type is optional. An instrument saved with a type the list no longer offers keeps it listed,
// so its menu still shows it (#304).
const typeOptionsWith = (current: string) =>
  current && !instrumentTypeOptions.includes(current) ? [current, ...instrumentTypeOptions] : instrumentTypeOptions;

type InstrumentRowForm = { name: string; type: string; brand: string; model: string };

const rowFormOf = (item: Instrument): InstrumentRowForm => ({
  name: item.name,
  type: item.type || '',
  brand: item.brand || '',
  model: item.model || '',
});

function MyInstrumentsPage() {
  // const { logout } = useAuth();
  const [list, setList] = useState<Instrument[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [deleteUid, setDeleteUid] = useState<string | null>(null);
  const row = useInlineRowSave<InstrumentRowForm>({
    initialForm: { name: '', type: '', brand: '', model: '' },
    save: async (uid, form) => {
      const payload: UpdateInstrumentDTO = {
        name: form.name.trim() || undefined,
        // Always sent: an empty string tells the API to clear the field
        // (undefined would be dropped by JSON.stringify and leave it unchanged).
        type: form.type,
        brand: form.brand,
        model: form.model,
      };
      const updated = await instrumentService.update(uid, payload);
      setList(prev => prev.map(i => (i.uid === uid ? updated : i)));
    },
    setError,
    validationError: form => (form.name.trim() ? null : 'Name is required'),
    toErrorMessage: () => 'Failed to update instrument',
    leftPageErrorMessage: 'Your instrument changes could not be saved.',
  });

  // #222: a failed load says so in the list (LoadFailed, with Retry), never as an empty list
  // and not in the page banner — that one is for failed saves.
  const loadList = useCallback(async () => {
    setLoadFailed(false);
    setLoading(true);
    try {
      setList(await instrumentService.getAll());
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      setLoading(true);
      const payload: CreateInstrumentDTO = { name: name.trim(), type: type || undefined, brand: brand || undefined, model: model || undefined };
      const created = await instrumentService.create(payload);
      setList(prev => [created, ...prev]);
      setName('');
      setType('');
      setBrand('');
      setModel('');
    } catch {
      setError('Failed to add instrument');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteUid) return;
    try {
      setLoading(true);
      await instrumentService.remove(deleteUid);
      setList(prev => prev.filter(i => i.uid !== deleteUid));
      setDeleteUid(null);
    } catch {
      setError('Failed to delete instrument');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-app text-text">
      <ConfirmDialog
        isOpen={!!deleteUid}
        title="Delete instrument"
        message="Are you sure you want to delete this instrument?"
        confirmText="Delete"
        cancelText="Cancel"
        isDangerous
        onConfirm={handleDelete}
        onCancel={() => setDeleteUid(null)}
      />
      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <Page width="wide" title="My instruments" className="space-y-between-xl">

        <Card className="space-y-between-lg">
          <form onSubmit={handleAdd} className="grid grid-cols-1 md:grid-cols-5 gap-between-sm">
            <Select
              aria-label="Type"
              value={type}
              onValueChange={setType}
              options={instrumentTypeOptions}
              placeholder="Select type"
              clearLabel="No type"
              size="sm"
              disabled={loading}
            />
            <input
              placeholder="Name (ex. 5 strings bass)"
              value={name}
              onChange={e => setName(e.target.value)}
              className="input-base text-sm"
              disabled={loading}
            />
            <input
              placeholder="Brand (ex Fender)"
              value={brand}
              onChange={e => setBrand(e.target.value)}
              className="input-base text-sm"
              disabled={loading}
            />
            <input
              placeholder="Model (ex. Stratocaster)"
              value={model}
              onChange={e => setModel(e.target.value)}
              className="input-base text-sm"
              disabled={loading}
            />
            <button
              type="submit"
              className="btn-primary justify-center"
              disabled={loading || row.savingRow || !name.trim()}
            >
              Add
            </button>
            {/* Notes field removed */}
          </form>

          <LoadFailed failed={loadFailed} onRetry={loadList}>Couldn't load your instruments.</LoadFailed>
          {loading ? (
            <ListSkeleton rows={4} label="Loading…" />
          ) : loadFailed ? null : list.length === 0 ? (
            <EmptyState>No instruments saved yet.</EmptyState>
          ) : (
            <Card padding="none" className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-surface-muted text-text hover:bg-surface-hover">
                    <tr>
                      <th className="text-left p-inside-sm border-b border-border uppercase text-xs font-semibold tracking-wide">Type</th>
                      <th className="text-left p-inside-sm border-b border-border uppercase text-xs font-semibold tracking-wide">Name</th>
                      <th className="text-left p-inside-sm border-b border-border uppercase text-xs font-semibold tracking-wide">Brand</th>
                      <th className="text-left p-inside-sm border-b border-border uppercase text-xs font-semibold tracking-wide">Model</th>
                      <th className="text-right p-inside-sm border-b border-border uppercase text-xs font-semibold tracking-wide">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map(item => (
                      row.editingUid === item.uid ? (
                        <tr key={item.uid} className="bg-info-soft border border-info-soft-border">
                          <td className="p-inside-sm align-top">
                            <Select
                              aria-label="Type"
                              value={row.form.type}
                              onValueChange={value => row.setField('type', value)}
                              options={typeOptionsWith(row.form.type)}
                              placeholder="Select type"
                              clearLabel="No type"
                              size="sm"
                              disabled={loading || row.savingRow}
                            />
                          </td>
                          <td className="p-inside-sm align-top">
                            <input
                              value={row.form.name}
                              onChange={e => row.setField('name', e.target.value)}
                              className="input-base text-sm"
                              disabled={loading || row.savingRow}
                            />
                          </td>
                          <td className="p-inside-sm align-top">
                            <input
                              value={row.form.brand}
                              onChange={e => row.setField('brand', e.target.value)}
                              className="input-base text-sm"
                              disabled={loading || row.savingRow}
                            />
                          </td>
                          <td className="p-inside-sm align-top">
                            <input
                              value={row.form.model}
                              onChange={e => row.setField('model', e.target.value)}
                              className="input-base text-sm"
                              disabled={loading || row.savingRow}
                            />
                          </td>
                          <td className="p-inside-sm align-top text-right">
                            <div className="flex justify-end gap-between-sm">
                              <button
                                type="button"
                                className="btn-secondary btn-sm"
                                onClick={row.cancel}
                                disabled={loading || row.savingRow}
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                className="btn-primary btn-sm"
                                onClick={row.saveAndClose}
                                disabled={loading || row.savingRow || !row.form.name.trim()}
                              >
                                Save
                              </button>
                            </div>
                          </td>
                        </tr>
                      ) : (
                        <tr key={item.uid} className="border-b border-border hover:bg-surface-hover">
                          <td className="p-inside-sm align-middle">{item.type || '-'}</td>
                          <td className="p-inside-sm align-middle">{item.name}</td>
                          <td className="p-inside-sm align-middle">{item.brand || '-'}</td>
                          <td className="p-inside-sm align-middle">{item.model || '-'}</td>
                          <td className="p-inside-sm align-middle text-right">
                            <div className="flex justify-end gap-between-sm">
                              <button
                                type="button"
                                className="btn-secondary btn-sm"
                                onClick={() => row.openRow(item.uid, rowFormOf(item))}
                                disabled={loading || row.savingRow}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="btn-danger btn-sm"
                                onClick={() => setDeleteUid(item.uid)}
                                disabled={loading || row.savingRow}
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </Card>
      </Page>
    </div>
  );
}

export default MyInstrumentsPage;
