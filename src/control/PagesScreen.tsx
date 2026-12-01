import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  GripVertical,
  Image,
  Layers,
  MonitorPlay,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Trash2,
  Video,
} from 'lucide-react';
import type { Card, Page } from '@shared/types';
import { defaultCardConfig } from '@shared/schemas';
import { isVideoPage } from '@shared/pages';
import { newId } from '@shared/ids';
import { useBoard } from '@/lib/board';
import { cn } from '@/lib/cn';
import { Button, EmptyState, Input, Modal, Panel, SectionHeading, Toggle } from '@/components/ui';
import { useFeedback } from './Feedback';
import { MenuButton, MenuDivider, MenuItem } from './Menu';
import { PageStage } from './PageStage';
import { syncRotationPages } from './common';

export function PagesScreen({
  onOpenPage,
  onOpenSettings,
}: {
  onOpenPage: (pageId: string) => void;
  onOpenSettings: () => void;
}) {
  const { config, mutate } = useBoard();
  const { confirm, toast } = useFeedback();
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const renameCancelled = useRef(false);

  if (!config) return null;

  const pages = config.pages ?? [];
  const rotation = config.settings.rotation;
  const hasCalendar = Boolean(config.settings.calendar.url.trim());

  const addPage = (kind: 'blank' | 'image' | 'video') => {
    const id = newId('page');
    const baseName =
      kind === 'image'
        ? 'Photo page'
        : kind === 'video'
          ? 'Video page'
          : pages.length === 0
            ? 'Home'
            : `Page ${pages.length + 1}`;
    let name = baseName;
    let suffix = 2;
    while (pages.some((page) => page.name === name)) {
      name = `${baseName} ${suffix}`;
      suffix += 1;
    }

    const { cols, rows } = config.theme.grid;
    const cards: Card[] =
      kind === 'blank'
        ? []
        : [
            {
              id: newId('card'),
              type: kind,
              layout: { x: 0, y: 0, w: cols, h: rows },
              visible: true,
              fullscreen: true,
              config: {
                ...defaultCardConfig(kind),
                ...(kind === 'video' ? { loop: false } : {}),
              },
            },
          ];

    mutate((draft) => {
      draft.pages.push({ id, name, transition: 'fade', cards });
      syncRotationPages(draft);
    });
    setAddOpen(false);
    onOpenPage(id);
  };

  const reorder = (id: string, insertAt: number) => {
    mutate((draft) => {
      const from = draft.pages.findIndex((page) => page.id === id);
      if (from < 0) return;
      let target = insertAt;
      if (from < target) target -= 1;
      target = Math.max(0, Math.min(draft.pages.length - 1, target));
      if (target === from) return;
      const [page] = draft.pages.splice(from, 1);
      draft.pages.splice(target, 0, page);
      syncRotationPages(draft);
    });
  };

  const move = (id: string, direction: -1 | 1) => {
    const index = pages.findIndex((page) => page.id === id);
    if (index < 0) return;
    reorder(id, direction === -1 ? index - 1 : index + 2);
  };

  const duplicate = (page: Page) => {
    const copy = structuredClone(page);
    copy.id = newId('page');
    copy.name = `${page.name} copy`;
    copy.cards = copy.cards.map((card) => ({ ...card, id: newId('card') }));
    mutate((draft) => {
      const index = draft.pages.findIndex((item) => item.id === page.id);
      draft.pages.splice(index + 1, 0, copy);
      syncRotationPages(draft);
    });
    toast(`“${page.name}” was duplicated.`, 'success');
  };

  const removePage = async (page: Page) => {
    if (pages.length <= 1) return;
    const ok = await confirm({
      title: `Delete “${page.name}”?`,
      body:
        page.cards.length > 0
          ? `This removes the page and its ${page.cards.length} item${page.cards.length === 1 ? '' : 's'}. You can undo this.`
          : 'This page is empty. You can undo this.',
      confirmLabel: 'Delete page',
      destructive: true,
    });
    if (!ok) return;
    mutate((draft) => {
      draft.pages = draft.pages.filter((item) => item.id !== page.id);
      syncRotationPages(draft);
      if (!draft.pages.some((item) => item.id === draft.settings.defaultPageId)) {
        draft.settings.defaultPageId = draft.pages[0]?.id ?? '';
      }
    });
    toast('Page deleted.', 'success');
  };

  const openRename = (page: Page) => {
    renameCancelled.current = false;
    setRenameId(page.id);
    setRenameValue(page.name);
  };

  const saveRename = () => {
    if (renameCancelled.current) {
      renameCancelled.current = false;
      return;
    }
    const name = renameValue.trim();
    if (!renameId) return;
    setRenameId(null);
    if (!name) return;
    mutate((draft) => {
      const page = draft.pages.find((item) => item.id === renameId);
      if (page) page.name = name;
    });
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-7">
      <SectionHeading
        title="Your pages"
        description="A page is one screenful of information. Open a page to change what’s on it, or add another page and let screens take turns."
        action={
          <Button variant="primary" onClick={() => setAddOpen(true)}>
            <Plus size={16} /> Add a page
          </Button>
        }
      />

      <Panel className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
              <Layers size={20} />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-ink">Play pages in a loop</div>
              <p className="mt-0.5 max-w-xl text-[13px] leading-relaxed text-muted">
                {rotation.enabled
                  ? 'Screens move through your pages in order, using the time set on each page below.'
                  : `Off — screens stay on your start page${pages.length > 1 ? '. Turn this on to show every page.' : '.'}`}
              </p>
            </div>
          </div>
          <Toggle
            checked={rotation.enabled}
            onChange={(enabled) =>
              mutate((draft) => {
                draft.settings.rotation.enabled = enabled;
                syncRotationPages(draft);
              })
            }
            label="Play pages in a loop"
          />
        </div>

        {rotation.enabled && pages.length < 2 ? (
          <p className="mt-4 border-t border-line pt-4 text-[12px] text-muted">
            Add a second page and screens will start taking turns.
          </p>
        ) : null}
      </Panel>

      {pages.length === 0 ? (
        <EmptyState
          icon={<Layers size={28} />}
          title="No pages yet"
          body="Add your first page, then put a clock, photos or your school calendar on it."
          action={
            <Button variant="primary" onClick={() => setAddOpen(true)}>
              <Plus size={16} /> Add a page
            </Button>
          }
        />
      ) : (
        <div>
          {dragId ? (
            <p className="mb-3 text-[13px] font-medium text-accent">Drop a page where you want it in the order.</p>
          ) : (
            <p className="mb-3 text-[12px] text-muted">Drag the grip to change the order. Screens follow this order when looping.</p>
          )}

          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {pages.map((page, index) => {
              const isStart = page.id === config.settings.defaultPageId;
              const videoPage = isVideoPage(page);
              const showLine = dropIndex === index;
              const showEndLine = dropIndex === pages.length && index === pages.length - 1;
              return (
                <div key={page.id} className="relative">
                  {showLine ? <div className="absolute -left-2.5 bottom-2 top-2 w-1 rounded-full bg-accent" /> : null}
                  <article
                    onDragOver={(event) => {
                      if (!dragId) return;
                      event.preventDefault();
                      const rect = event.currentTarget.getBoundingClientRect();
                      setDropIndex(event.clientX > rect.left + rect.width / 2 ? index + 1 : index);
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      if (dragId && dropIndex != null) reorder(dragId, dropIndex);
                      setDragId(null);
                      setDropIndex(null);
                    }}
                    className={cn(
                      'group relative rounded-3xl border bg-white shadow-[0_1px_2px_rgba(32,37,31,0.04)] transition',
                      dragId === page.id ? 'border-accent/40 opacity-60' : 'border-line hover:border-[#d6d0c2]',
                      dropIndex === index && 'border-accent/40',
                    )}
                  >
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => onOpenPage(page.id)}
                        className="block w-full text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/20"
                        aria-label={`Edit ${page.name}`}
                      >
                        <PageStage page={page} rounded="rounded-t-3xl" autoplay={false} />
                      </button>

                      <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-2">
                        <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-lg bg-black/55 px-2 text-[11px] font-semibold text-white backdrop-blur">
                          {index + 1}
                        </span>
                        {isStart ? (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-white/95 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-ink shadow-sm">
                            <Star size={10} className="fill-amber-400 text-amber-400" /> Start
                          </span>
                        ) : null}
                      </div>

                      <div
                        className="absolute right-2.5 top-2.5 rounded-xl bg-white/95 shadow-sm backdrop-blur"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <MenuButton label={`Options for ${page.name}`}>
                          <MenuItem icon={<Pencil size={15} />} onSelect={() => openRename(page)}>
                            Rename
                          </MenuItem>
                          <MenuItem icon={<Copy size={15} />} onSelect={() => duplicate(page)}>
                            Duplicate
                          </MenuItem>
                          <MenuItem
                            icon={<Star size={15} />}
                            onSelect={() => {
                              mutate((draft) => {
                                draft.settings.defaultPageId = page.id;
                              });
                              toast(`“${page.name}” is now the start page.`, 'success');
                            }}
                            disabled={isStart}
                          >
                            {isStart ? 'This is the start page' : 'Make start page'}
                          </MenuItem>
                          <MenuDivider />
                          <MenuItem
                            icon={<ArrowLeft size={15} />}
                            onSelect={() => move(page.id, -1)}
                            disabled={index === 0}
                          >
                            Move earlier
                          </MenuItem>
                          <MenuItem
                            icon={<ArrowRight size={15} />}
                            onSelect={() => move(page.id, 1)}
                            disabled={index === pages.length - 1}
                          >
                            Move later
                          </MenuItem>
                          <MenuDivider />
                          <MenuItem
                            icon={<Trash2 size={15} />}
                            danger
                            onSelect={() => void removePage(page)}
                            disabled={pages.length <= 1}
                          >
                            Delete page
                          </MenuItem>
                        </MenuButton>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 p-4">
                      {renameId === page.id ? (
                        <Input
                          value={renameValue}
                          onChange={(event) => setRenameValue(event.target.value)}
                          onBlur={saveRename}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              event.currentTarget.blur();
                            } else if (event.key === 'Escape') {
                              renameCancelled.current = true;
                              setRenameId(null);
                            }
                          }}
                          autoFocus
                          maxLength={60}
                          aria-label="Page name"
                          className="h-9 min-w-0 flex-1"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenPage(page.id)}
                          className="min-w-0 flex-1 text-left focus-visible:outline-none"
                        >
                          <div className="truncate text-sm font-semibold text-ink">{page.name}</div>
                          <div className="mt-0.5 text-[12px] text-muted">
                            {page.cards.length === 0
                              ? 'Empty page'
                              : `${page.cards.length} item${page.cards.length === 1 ? '' : 's'}`}
                          </div>
                        </button>
                      )}

                      <Button size="sm" variant="secondary" onClick={() => onOpenPage(page.id)}>
                        Edit
                      </Button>

                      <button
                        type="button"
                        draggable
                        aria-label={`Drag ${page.name} to reorder`}
                        title="Drag to reorder"
                        onDragStart={(event) => {
                          setDragId(page.id);
                          setDropIndex(index);
                          event.dataTransfer.effectAllowed = 'move';
                          event.dataTransfer.setData('text/plain', page.id);
                        }}
                        onDragEnd={() => {
                          setDragId(null);
                          setDropIndex(null);
                        }}
                        className="flex h-8 w-7 shrink-0 cursor-grab items-center justify-center rounded-lg text-muted transition hover:bg-[#f1eee7] hover:text-ink active:cursor-grabbing"
                      >
                        <GripVertical size={15} />
                      </button>
                    </div>

                    <div className="border-t border-line px-4 py-2.5">
                      <PageDurationField
                        page={page}
                        isVideo={videoPage}
                        defaultSeconds={rotation.intervalSec}
                        onChange={(seconds) =>
                          mutate((draft) => {
                            const target = draft.pages.find((item) => item.id === page.id);
                            if (target) target.rotationSec = seconds;
                          })
                        }
                      />
                    </div>
                  </article>
                  {showEndLine ? (
                    <div className="absolute -bottom-3 left-1/2 h-1 w-16 -translate-x-1/2 rounded-full bg-accent" />
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {!hasCalendar ? (
        <Panel className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex min-w-0 items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#fdf8ea] text-[#8a6516]">
              <Sparkles size={20} />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-ink">Connect your school calendar</div>
              <p className="mt-0.5 max-w-xl text-[13px] leading-relaxed text-muted">
                Add your SOCS calendar link once and timetable cards will fill in automatically.
              </p>
            </div>
          </div>
          <Button variant="secondary" onClick={onOpenSettings}>
            Open settings
          </Button>
        </Panel>
      ) : null}

      <div className="hidden items-center gap-2 text-[12px] text-muted sm:flex">
        <MonitorPlay size={15} />
        Changes appear on screens within a few seconds.
      </div>

      <AddPageModal open={addOpen} onClose={() => setAddOpen(false)} onAdd={addPage} />
    </div>
  );
}

const PAGE_KINDS: {
  kind: 'blank' | 'image' | 'video';
  title: string;
  description: string;
  icon: typeof Image;
}[] = [
  {
    kind: 'blank',
    title: 'Blank page',
    description: 'Add clocks, photos, messages and more yourself.',
    icon: Layers,
  },
  {
    kind: 'image',
    title: 'Photo page',
    description: 'One photo filling the whole screen. Add the photo next.',
    icon: Image,
  },
  {
    kind: 'video',
    title: 'Video page',
    description: 'One video filling the whole screen. Upload a file or paste a link next; the page moves on when the video ends.',
    icon: Video,
  },
];

function AddPageModal({
  open,
  onClose,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (kind: 'blank' | 'image' | 'video') => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add a page"
      description="Start from scratch, or make the whole page a photo or a video."
    >
      <div className="space-y-2.5 pb-1">
        {PAGE_KINDS.map((option) => {
          const Icon = option.icon;
          return (
            <button
              key={option.kind}
              type="button"
              onClick={() => onAdd(option.kind)}
              className="group flex w-full items-start gap-3.5 rounded-2xl border border-line bg-white p-3.5 text-left transition hover:border-accent/40 hover:bg-accent-soft/40 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent transition group-hover:bg-accent group-hover:text-white">
                <Icon size={20} />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-ink">{option.title}</span>
                <span className="mt-0.5 block text-[12px] leading-snug text-muted">{option.description}</span>
              </span>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

function PageDurationField({
  page,
  isVideo,
  defaultSeconds,
  onChange,
}: {
  page: Page;
  isVideo: boolean;
  defaultSeconds: number;
  onChange: (seconds: number | undefined) => void;
}) {
  const [draft, setDraft] = useState(page.rotationSec != null ? String(page.rotationSec) : '');

  useEffect(() => {
    setDraft(page.rotationSec != null ? String(page.rotationSec) : '');
  }, [page.id, page.rotationSec]);

  const commit = () => {
    const raw = draft.trim();
    if (!raw) {
      setDraft('');
      if (page.rotationSec !== undefined) onChange(undefined);
      return;
    }
    const value = Number(raw);
    if (!Number.isFinite(value)) {
      setDraft(page.rotationSec != null ? String(page.rotationSec) : '');
      return;
    }
    const next = Math.max(5, Math.min(3600, Math.round(value)));
    setDraft(String(next));
    if (next !== page.rotationSec) onChange(next);
  };

  const usingVideoLength = isVideo && page.rotationSec == null;

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
      <span className="text-[12px] font-medium text-muted">Time on screen</span>
      <div className="ml-auto flex items-center gap-1.5">
        <input
          type="number"
          inputMode="numeric"
          min={5}
          max={3600}
          value={draft}
          placeholder={isVideo ? 'Video' : String(defaultSeconds)}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
          aria-label={`Time ${page.name} stays on screen, in seconds`}
          title={isVideo ? 'Leave blank to use the length of the video.' : 'Seconds this page stays on screen.'}
          className="h-8 w-16 rounded-lg border border-line bg-white px-2 text-right text-[12px] font-semibold tabular-nums text-ink outline-none transition placeholder:font-normal placeholder:text-[#a9a79f] focus:border-accent/60 focus:ring-4 focus:ring-accent/10"
        />
        <span className="text-[12px] text-muted">sec</span>
        {isVideo ? (
          <button
            type="button"
            onClick={() => {
              setDraft('');
              onChange(undefined);
            }}
            title="Use the length of the video"
            className={cn(
              'h-8 rounded-lg border px-2 text-[11px] font-semibold transition',
              usingVideoLength
                ? 'border-accent/30 bg-accent-soft text-accent'
                : 'border-line bg-white text-muted hover:text-ink',
            )}
          >
            Video length
          </button>
        ) : null}
      </div>
      <p className="w-full text-[11px] leading-snug text-muted">
        {usingVideoLength
          ? 'Moves on when the video ends.'
          : draft
            ? `Shows for ${draft} seconds, then moves on.`
            : `Blank uses the default of ${defaultSeconds} seconds.`}
      </p>
    </div>
  );
}
