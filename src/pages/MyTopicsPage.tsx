import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { topicService, type Topic, type CreateTopicDTO, type UpdateTopicDTO } from '../services/topicService';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { TOPIC_EDIT_PARAM } from '../utils/liveNames';
import { useInlineRowSave } from '../hooks/useInlineRowSave';
import { FormError } from '../components/FormError';
import { Page } from '../components/Page';
import { Card } from '../components/Card';
import { Field } from '../components/Field';
import { EmptyState } from '../components/EmptyState';
import { ListSkeleton } from '../components/ListSkeleton';
import { LoadFailed } from '../components/LoadFailed';

const topicRowId = (uid: string) => `topic-${uid}`;

type TopicRowForm = { name: string; category: string };

const rowFormOf = (item: Topic): TopicRowForm => ({ name: item.name, category: item.category || '' });

// The server's answer when the name is taken (case and accents aside).
const isDuplicateTopic = (err: unknown) => err instanceof Error && err.message === 'Topic already exists';

function MyTopicsPage() {
  const [list, setList] = useState<Topic[]>([]);
  const [loading, setLoading] = useState(false);
  // #378: the Add bar's error shows in the card, under the bar (#352).
  const [addError, setAddError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [deleteUid, setDeleteUid] = useState<string | null>(null);
  const [listLoaded, setListLoaded] = useState(false);
  // #16: the session history links a topic entry here as ?edit=<uid>
  const [searchParams, setSearchParams] = useSearchParams();
  const editParam = searchParams.get(TOPIC_EDIT_PARAM);
  const row = useInlineRowSave<TopicRowForm>({
    initialForm: { name: '', category: '' },
    save: async (uid, form) => {
      // Always send category: an empty string tells the API to clear it
      // (undefined would be dropped by JSON.stringify and leave it unchanged).
      const payload: UpdateTopicDTO = { name: form.name.trim() || undefined, category: form.category.trim() };
      const updated = await topicService.update(uid, payload);
      setList(prev => prev.map(t => (t.uid === uid ? updated : t)));
    },
    validationError: form => (form.name.trim() ? null : "The name can't be empty."),
    toErrorMessage: err => (isDuplicateTopic(err)
      ? "Couldn't save the topic: it already exists."
      : "Couldn't save the topic."),
    leftPageErrorMessage: "Couldn't save your topic changes.",
  });
  const { openRow, savingRow } = row;

  // #222: a failed load says so in the list (LoadFailed, with Retry), never as an empty list
  // and not in the page banner — that one is for failed saves.
  const loadList = useCallback(async () => {
    setLoadFailed(false);
    setLoading(true);
    try {
      setList(await topicService.getAll());
      // Only a SUCCESSFUL load releases a pending ?edit= link: consumed by a failure, the
      // link would be gone by the time Retry brings the topic it points to (#218 review).
      setListLoaded(true);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

  // Once the topics are loaded, bring the deep-linked row into view and open it
  // for editing (the system topic is not editable: shown, not opened), then
  // consume ?edit= right away: a reload never reopens the editor, an unknown uid
  // leaves no trace, and the next link (a new value) is handled the same way.
  useEffect(() => {
    // During a row save the link waits: it needs that save to finish before opening its row.
    if (!editParam || !listLoaded || savingRow) return;
    const target = list.find(t => t.uid === editParam);
    const scrollToTarget = () => {
      if (target) document.getElementById(topicRowId(target.uid))?.scrollIntoView?.({ block: 'center' });
    };
    if (target && !target.isSystem) {
      void openRow(target.uid, rowFormOf(target)).then(opened => { if (opened) scrollToTarget(); });
    } else {
      scrollToTarget();
    }
    setSearchParams(prev => {
      prev.delete(TOPIC_EDIT_PARAM);
      return prev;
    }, { replace: true });
  }, [editParam, listLoaded, list, savingRow, openRow, setSearchParams]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      setLoading(true);
      setAddError(null);
      const payload: CreateTopicDTO = { name: name.trim(), category: category.trim() || undefined };
      const created = await topicService.create(payload);
      setList(prev => [created, ...prev]);
      setName('');
      setCategory('');
    } catch (err) {
      setAddError(isDuplicateTopic(err)
        ? "Couldn't add the topic: it already exists."
        : "Couldn't add the topic. Try again.");
    } finally {
      setLoading(false);
    }
  };

  // #378: the window stays open during the request (it blocks a second press itself) and
  // closes on success; a failure rejects, so it shows in the window (#352). No page `loading`:
  // it would swap the list for its skeleton behind the open window.
  const handleDelete = async () => {
    if (!deleteUid) return;
    const uid = deleteUid;
    await topicService.remove(uid);
    setList(prev => prev.filter(t => t.uid !== uid));
    setDeleteUid(null);
  };

  return (
    <div className="min-h-screen text-text">
      <ConfirmDialog
        isOpen={!!deleteUid}
        title="Delete topic"
        message={`Are you sure you want to delete "${list.find(t => t.uid === deleteUid)?.name ?? 'this topic'}"?`}
        confirmText="Delete"
        cancelText="Cancel"
        isDangerous
        errorMessage="Couldn't delete the topic."
        onConfirm={handleDelete}
        onCancel={() => setDeleteUid(null)}
      />
      <Page width="wide" title="My topics" className="space-y-between-xl">

        <Card className="space-y-between-lg">
          <form onSubmit={handleAdd} className="grid grid-cols-1 md:grid-cols-3 gap-between-sm">
            <Field label="Name" labelStyle="caps" id="topic-name">
              {control => (
                <input
                  {...control}
                  placeholder="e.g. Pentatonic scale"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  className="input-base text-sm"
                  maxLength={255}
                  disabled={loading}
                />
              )}
            </Field>
            <Field label="Category" labelStyle="caps" id="topic-category">
              {control => (
                <input
                  {...control}
                  placeholder="e.g. Technique (optional)"
                  value={category}
                  onChange={e => setCategory(e.target.value)}
                  className="input-base text-sm"
                  maxLength={255}
                  disabled={loading}
                />
              )}
            </Field>
            <div className="flex flex-col justify-end">
              <button
                type="submit"
                className="btn-primary justify-center"
                disabled={loading || row.savingRow || !name.trim()}
              >
                Add
              </button>
            </div>
          </form>
          <FormError message={addError} />

          <LoadFailed failed={loadFailed} onRetry={loadList}>Couldn't load your topics.</LoadFailed>
          {loading ? (
            <ListSkeleton rows={4} label="Loading…" />
          ) : loadFailed ? null : list.length === 0 ? (
            <EmptyState>No topics saved yet.</EmptyState>
          ) : (
            <Card padding="none" className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-surface-muted text-text hover:bg-surface-hover">
                    <tr>
                      <th className="text-left p-inside-sm border-b border-border uppercase text-xs font-semibold tracking-wide">Name</th>
                      <th className="text-left p-inside-sm border-b border-border uppercase text-xs font-semibold tracking-wide">Category</th>
                      <th className="text-right p-inside-sm border-b border-border uppercase text-xs font-semibold tracking-wide">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map(item => (
                      row.editingUid === item.uid ? (
                        <tr key={item.uid} id={topicRowId(item.uid)} className="bg-info-soft border border-info-soft-border">
                          <td className="p-inside-sm align-top">
                            <input
                              aria-label="Edit name"
                              value={row.form.name}
                              onChange={e => row.setField('name', e.target.value)}
                              className="input-base text-sm"
                              maxLength={255}
                              disabled={loading || row.savingRow}
                            />
                          </td>
                          <td className="p-inside-sm align-top">
                            <input
                              aria-label="Edit category"
                              value={row.form.category}
                              onChange={e => row.setField('category', e.target.value)}
                              className="input-base text-sm"
                              maxLength={255}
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
                        <tr key={item.uid} id={topicRowId(item.uid)} className="border-b border-border hover:bg-surface-hover">
                          <td className="p-inside-sm align-middle">{item.name}</td>
                          <td className="p-inside-sm align-middle">{item.category || '-'}</td>
                          <td className="p-inside-sm align-middle text-right">
                            {/* Story 8.2: the system "Free practice" topic can't be
                                renamed or deleted (the backend blocks it too) —
                                show a discreet badge instead of the actions. */}
                            {item.isSystem ? (
                              <span className="inline-flex items-center rounded-full px-inside-sm py-inside-xs text-xs font-medium text-text-subtle bg-surface-muted">
                                System
                              </span>
                            ) : (
                              <div className="flex justify-end gap-between-sm">
                                <button
                                  type="button"
                                  aria-label={`Edit ${item.name}`}
                                  className="btn-secondary btn-sm"
                                  onClick={() => row.openRow(item.uid, rowFormOf(item))}
                                  disabled={loading || row.savingRow}
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Delete ${item.name}`}
                                  className="btn-danger btn-sm"
                                  onClick={() => setDeleteUid(item.uid)}
                                  disabled={loading || row.savingRow}
                                >
                                  Delete
                                </button>
                              </div>
                            )}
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

export default MyTopicsPage;
