import { useEffect, useState, type FormEvent } from 'react';
import { Button, ConfirmDialog, TextField } from '@codecaros/joinery-react';
import { ArrowRight, Check, Lightbulb, Plus, Trash2 } from 'lucide-react';
import { IdeaPicker } from './IdeaPicker.tsx';
import { Sheet } from './Sheet.tsx';
import type { CollectionWithItems, Locale } from '../shared/types.ts';
import { getTranslations } from '../i18n/translations.ts';
import { goalYear } from '../shared/ideas.ts';

interface CollectionsViewProps {
  locale: Locale;
  collections: CollectionWithItems[];
  loading: boolean;
  onCreateCollection: (title: string, description: string | null, items?: string[]) => Promise<number | null>;
  onDeleteCollection: (id: number) => Promise<void>;
  onAddItem: (collectionId: number, content: string) => Promise<boolean>;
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
  const [pickingGoals, setPickingGoals] = useState(false);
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
      if (!createdId) return; // keep what was typed
      setActiveId(createdId);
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
      if (await onAddItem(activeCollection.id, text)) setNewItemText('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-8">
      <div className="flex flex-col gap-3 border-b border-hairline pb-4 sm:gap-4 sm:pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="nw-title m-0 text-ink">
            <span className="nw-marked">{t.collections.title}</span>
          </h1>
          <p className="mt-1.5 hidden text-sm text-ink-muted max-w-[60ch] sm:block">
            {t.collections.subtitle}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 self-start">
          <Button variant="primary" onClick={() => setShowCreateModal(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t.collections.newList}</span>
          </Button>
          <Button variant="secondary" onClick={() => setPickingGoals(true)}>
            <Lightbulb className="h-4 w-4" aria-hidden="true" />
            <span>{t.collections.newGoals}</span>
          </Button>
        </div>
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
            <Button variant="primary" onClick={() => setShowCreateModal(true)}>
              {t.collections.newList}
            </Button>
            <Button variant="secondary" onClick={() => void onLoadStarters()}>
              {t.collections.loadStarters}
            </Button>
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

              <form
                onSubmit={(e) => void handleAddItem(e)}
                className="flex flex-col gap-2 sm:flex-row sm:items-end"
              >
                <TextField
                  id={`collection-add-${activeCollection.id}`}
                  label={t.collections.addItemLabel}
                  className="flex-1"
                  value={newItemText}
                  onChange={(e) => setNewItemText(e.target.value)}
                  maxLength={400}
                />
                <Button
                  variant="primary"
                  type="submit"
                  disabled={busy || newItemText.trim().length === 0}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{t.today.addButton}</span>
                </Button>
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
                        aria-label={item.content}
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
                          <Button
                            variant="secondary"
                            size="small"
                            onClick={() => void onSendItemToToday(item.content)}
                            title={t.collections.sendToToday}
                          >
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                            <span className="hidden sm:inline">{t.collections.sendToToday}</span>
                          </Button>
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

      {pickingGoals && (
        <IdeaPicker
          id="goal-ideas"
          locale={locale}
          title={t.collections.newGoals}
          nudge={t.collections.goalsNudge}
          max={12}
          confirmLabel={t.collections.goalsConfirm}
          listName={{
            label: t.collections.listTitleLabel,
            initial: t.collections.goalsName.replace('{year}', String(goalYear(new Date()))),
          }}
          onClose={() => setPickingGoals(false)}
          onConfirm={async (goals, { listName }) => {
            const createdId = await onCreateCollection(listName, null, goals);
            if (createdId === null) return false;
            setActiveId(createdId);
            return true;
          }}
        />
      )}

      {/* New Collection modal */}
      {showCreateModal && (
        <Sheet id="collection-new" title={t.collections.newList} closeLabel={t.common.close} onClose={() => setShowCreateModal(false)}>
          <form onSubmit={(e) => void handleCreateList(e)} className="space-y-4">            <div>
              <TextField
                id="coll-title"
                label={t.collections.listTitleLabel}
                type="text"
                required
                autoFocus
                maxLength={80}
                value={listTitle}
                onChange={(e) => setListTitle(e.target.value)}
                placeholder={t.collections.listTitlePlaceholder}
              />
            </div>
            <div>
              <TextField
                id="coll-desc"
                label={t.collections.listDescLabel}
                type="text"
                maxLength={240}
                value={listDesc}
                onChange={(e) => setListDesc(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setShowCreateModal(false)}>
                {t.common.cancel}
              </Button>
              <Button variant="primary" type="submit" disabled={busy}>
                {t.common.save}
              </Button>
            </div>
          </form>
        </Sheet>
      )}

      {/* Delete Collection confirm */}
      <ConfirmDialog
        id="collection-delete"
        open={confirmDeleteId !== null}
        title={t.collections.deleteListConfirm}
        cancelLabel={t.collections.keepList}
        confirmLabel={t.collections.deleteList}
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={() => {
          const id = confirmDeleteId;
          setConfirmDeleteId(null);
          if (id !== null) void onDeleteCollection(id);
        }}
      />
    </div>
  );
}
