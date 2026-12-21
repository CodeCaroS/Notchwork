import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Check, Plus, Trash2, X } from 'lucide-react';
import type { CollectionWithItems, Locale } from '../shared/types.ts';
import { getTranslations } from '../i18n/translations.ts';

interface CollectionsViewProps {
  locale: Locale;
  collections: CollectionWithItems[];
  loading: boolean;
  onCreateCollection: (title: string, description: string | null) => Promise<number | null>;
  onDeleteCollection: (id: number) => Promise<void>;
  onAddItem: (collectionId: number, content: string) => Promise<void>;
  onToggleItem: (itemId: number, done: boolean) => Promise<void>;
  onDeleteItem: (itemId: number) => Promise<void>;
  onSendItemToToday: (content: string) => Promise<void>;
  onLoadStarters: () => Promise<void>;
}

export function CollectionsView({
  locale,
  collections,
  loading,
  onCreateCollection,
  onDeleteCollection,
  onAddItem,
  onToggleItem,
  onDeleteItem,
  onSendItemToToday,
  onLoadStarters,
}: CollectionsViewProps) {
  const t = getTranslations(locale);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [newItemText, setNewItemText] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [listTitle, setListTitle] = useState('');
  const [listDesc, setListDesc] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (collections.length === 0) {
      setActiveId(null);
      return;
    }
    if (!activeId || !collections.some((c) => c.id === activeId)) {
      setActiveId(collections[0].id);
    }
  }, [collections, activeId]);

  const activeCollection = collections.find((c) => c.id === activeId) ?? null;

  const handleCreateList = async (e: FormEvent) => {
    e.preventDefault();
    const title = listTitle.trim();
    if (!title) return;
    setBusy(true);
    try {
      const createdId = await onCreateCollection(title, listDesc.trim() || null);
      if (createdId) setActiveId(createdId);
      setListTitle('');
      setListDesc('');
      setShowCreateModal(false);
    } finally {
      setBusy(false);
    }
  };

  const handleAddItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeCollection) return;
    const text = newItemText.trim();
    if (!text) return;
    setBusy(true);
    try {
      await onAddItem(activeCollection.id, text);
      setNewItemText('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-8">
      <div className="flex flex-col gap-3 border-b border-hairline pb-4 sm:gap-4 sm:pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-4xl font-semibold tracking-tight text-ink">
            {t.collections.title}
          </h1>
          <p className="mt-1.5 hidden text-sm text-ink-muted max-w-[60ch] sm:block">
            {t.collections.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-ink hover:bg-accent-hover transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{t.collections.newList}</span>
        </button>
      </div>

      {loading ? (
        <div className="h-64 rounded-xl border border-hairline bg-surface animate-pulse" />
      ) : collections.length === 0 ? (
        <div className="dot-paper rounded-xl border border-hairline bg-surface px-6 py-14 text-center space-y-4">
          <h2 className="font-display text-2xl font-semibold text-ink">
            {t.collections.emptyTitle}
          </h2>
          <p className="mx-auto max-w-md text-sm text-ink-muted leading-relaxed">
            {t.collections.emptyText}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="min-h-[44px] rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink hover:bg-accent-hover transition-colors"
            >
              {t.collections.newList}
            </button>
            <button
              type="button"
              onClick={() => void onLoadStarters()}
              className="min-h-[44px] rounded-lg border border-hairline bg-surface px-5 py-2.5 text-sm font-semibold text-ink hover:bg-surface-muted transition-colors"
            >
              {t.collections.loadStarters}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Left rail: Lists */}
          <aside className="lg:col-span-4 rounded-xl border border-hairline bg-surface divide-y divide-hairline">
            {collections.map((coll) => {
              const openCount = coll.items.filter((i) => !i.done).length;
              const isSelected = coll.id === activeId;
              return (
                <button
                  key={coll.id}
                  type="button"
                  onClick={() => setActiveId(coll.id)}
                  className={`w-full px-4 py-3.5 text-left transition-colors flex items-center justify-between gap-3 ${
                    isSelected
                      ? 'bg-accent/10 text-ink font-semibold'
                      : 'text-ink-muted hover:bg-surface-muted/50 hover:text-ink'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-sm truncate text-ink">{coll.title}</p>
                    {coll.description && (
                      <p className="text-xs text-ink-muted truncate mt-0.5">{coll.description}</p>
                    )}
                  </div>
                  <span className="font-mono text-xs tabular-nums text-ink-muted shrink-0">
                    {openCount === 0 && coll.items.length > 0 ? '✓' : openCount}
                  </span>
                </button>
              );
            })}
          </aside>

          {/* Right main: Active Collection */}
          {activeCollection && (
            <section className="lg:col-span-8 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-ink">
                    {activeCollection.title}
                  </h2>
                  {activeCollection.description && (
                    <p className="mt-1 text-sm text-ink-muted">{activeCollection.description}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(activeCollection.id)}
                  className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-hairline bg-surface text-ink-muted hover:text-danger transition-colors"
                  aria-label={t.common.delete}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={(e) => void handleAddItem(e)} className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={newItemText}
                  onChange={(e) => setNewItemText(e.target.value)}
                  maxLength={400}
                  placeholder={t.collections.addItemPlaceholder}
                  className="flex-1 min-h-[44px] rounded-lg border border-hairline bg-surface px-3.5 text-sm text-ink placeholder:text-ink-muted/75 focus-visible:outline-2 focus-visible:outline-accent"
                />
                <button
                  type="submit"
                  disabled={busy || newItemText.trim().length === 0}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-accent px-5 text-sm font-semibold text-accent-ink hover:bg-accent-hover disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{t.today.addButton}</span>
                </button>
              </form>

              <div className="rounded-xl border border-hairline bg-surface divide-y divide-hairline">
                {activeCollection.items.length === 0 ? (
                  <p className="px-5 py-10 text-center text-sm text-ink-muted">
                    {t.collections.noItems}
                  </p>
                ) : (
                  activeCollection.items.map((item) => (
                    <div
                      key={item.id}
                      className="group flex items-center gap-3 px-4 py-2.5 hover:bg-surface-muted/40 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => void onToggleItem(item.id, !item.done)}
                        aria-pressed={item.done}
                        className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border transition-colors ${
                          item.done
                            ? 'border-accent bg-accent text-accent-ink'
                            : 'border-ink-muted/50 bg-canvas hover:border-accent'
                        }`}
                      >
                        {item.done && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                      </button>

                      <span
                        className={`flex-1 min-w-0 text-sm break-words ${
                          item.done ? 'line-through text-ink-muted' : 'text-ink'
                        }`}
                      >
                        {item.content}
                      </span>

                      <div className="flex items-center gap-1 shrink-0 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity">
                        {!item.done && (
                          <button
                            type="button"
                            onClick={() => void onSendItemToToday(item.content)}
                            title={t.collections.sendToToday}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-hairline bg-canvas px-2.5 text-xs font-semibold text-ink hover:bg-surface-muted whitespace-nowrap"
                          >
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                            <span className="hidden sm:inline">{t.collections.sendToToday}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void onDeleteItem(item.id)}
                          aria-label={t.common.delete}
                          className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-md text-ink-muted hover:bg-surface-muted hover:text-danger"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}
        </div>
      )}

      {/* New Collection modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowCreateModal(false)}
        >
          <form
            onSubmit={(e) => void handleCreateList(e)}
            className="w-full max-w-md rounded-xl border border-hairline bg-surface p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <h2 className="font-display text-xl font-semibold text-ink">
                {t.collections.newList}
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted"
                aria-label={t.common.close}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label htmlFor="coll-title" className="block text-xs font-semibold text-ink mb-1.5">
                {t.collections.listTitleLabel}
              </label>
              <input
                id="coll-title"
                type="text"
                required
                autoFocus
                maxLength={80}
                value={listTitle}
                onChange={(e) => setListTitle(e.target.value)}
                placeholder={t.collections.listTitlePlaceholder}
                className="w-full min-h-[44px] rounded-lg border border-hairline bg-canvas px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-accent"
              />
            </div>
            <div>
              <label htmlFor="coll-desc" className="block text-xs font-semibold text-ink mb-1.5">
                {t.collections.listDescLabel}
              </label>
              <input
                id="coll-desc"
                type="text"
                maxLength={240}
                value={listDesc}
                onChange={(e) => setListDesc(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-hairline bg-canvas px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-accent"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="min-h-[42px] rounded-lg border border-hairline bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[42px] rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-accent-ink hover:bg-accent-hover disabled:opacity-60"
              >
                {t.common.save}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Collection confirm */}
      {confirmDeleteId !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setConfirmDeleteId(null)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-hairline bg-surface p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-lg font-semibold text-ink">
              {t.collections.deleteListConfirm}
            </h3>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="min-h-[40px] rounded-lg border border-hairline bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = confirmDeleteId;
                  setConfirmDeleteId(null);
                  void onDeleteCollection(id);
                }}
                className="min-h-[40px] rounded-lg bg-danger px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
              >
                {t.common.delete}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
