import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BoardConfig, Page, Screen } from '@shared/types';
import { followsVideoLength } from '@shared/pages';
import { getStore } from '@/lib/store';
import { useScreens } from '@/lib/hooks';
import { dayKey } from '@/lib/time';

function prettyName(id: string) {
  return id
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export interface DisplayState {
  page: Page | null;
  pages: Page[];
  screen: Screen | null;
  blank: boolean;
  identify: boolean;
  /** True when pages are not taking turns, so video pages should repeat. */
  loopVideos: boolean;
  goTo: (pageId: string) => void;
  onMediaEnded: () => void;
  onMediaDuration: (seconds: number) => void;
}

export function useDisplayController(screenId: string | undefined, config: BoardConfig | null): DisplayState {
  const store = getStore();
  const screens = useScreens();
  const screen = screenId ? screens.find((item) => item.id === screenId) ?? null : null;

  const pages = config?.pages ?? [];
  const settings = config?.settings;

  const [rotationIndex, setRotationIndex] = useState(0);
  const [override, setOverride] = useState<string | null>(null);
  const [blank, setBlank] = useState(false);
  const [identify, setIdentify] = useState(false);
  const [mediaDuration, setMediaDuration] = useState<{ pageId: string; seconds: number } | null>(null);
  const identifyTimer = useRef<number | null>(null);

  // Per-screen custom selection: null/undefined means use the default/main selection.
  const customPageIds = useMemo(() => {
    if (Array.isArray(screen?.pageIds)) return screen.pageIds;
    if (screen?.assignedPageId) return [screen.assignedPageId];
    return null;
  }, [screen?.pageIds, screen?.assignedPageId]);

  const defaultPage = pages.find((page) => page.id === settings?.defaultPageId) ?? pages[0];

  const rotationPages = useMemo(() => {
    if (!settings) return pages;
    if (customPageIds) {
      const included = new Set(customPageIds);
      const selected = pages.filter((page) => included.has(page.id));
      return selected.length > 0 ? selected : (defaultPage ? [defaultPage] : pages);
    }
    if (!settings.rotation.enabled) return defaultPage ? [defaultPage] : pages;
    // Rotation membership is a set; pages cycle in board order.
    const included = new Set(settings.rotation.pageIds);
    const selected = pages.filter((page) => included.has(page.id));
    return selected.length > 0 ? selected : (defaultPage ? [defaultPage] : pages);
  }, [pages, settings, customPageIds, defaultPage]);

  const rotating = rotationPages.length > 1;
  const rotated = rotating
    ? rotationPages[rotationIndex % rotationPages.length]
    : rotationPages[0] ?? defaultPage ?? null;
  const base = rotated ?? defaultPage ?? null;
  const page = (override && pages.find((item) => item.id === override)) || base;

  const currentRotationPage =
    rotationPages.length > 0 ? rotationPages[rotationIndex % rotationPages.length] : null;

  const onMediaDuration = useCallback(
    (seconds: number) => {
      if (!currentRotationPage) return;
      setMediaDuration({ pageId: currentRotationPage.id, seconds });
    },
    [currentRotationPage?.id],
  );

  const onMediaEnded = useCallback(() => {
    if (override) return;
    if (rotationPages.length < 2) return;
    const current = rotationPages[rotationIndex % rotationPages.length];
    if (!current || !followsVideoLength(current)) return;
    setRotationIndex((index) => index + 1);
  }, [override, rotationPages, rotationIndex]);

  // Keep the rotation index in range when the page list changes.
  useEffect(() => {
    if (rotationPages.length === 0) {
      if (rotationIndex !== 0) setRotationIndex(0);
      return;
    }
    if (rotationIndex >= rotationPages.length) setRotationIndex(0);
  }, [rotationPages.length, rotationIndex]);

  // Rotation — each page stays up for its own duration. Video pages without a
  // fixed time follow the clip, with a small buffer in case playback is blocked.
  useEffect(() => {
    if (override) return;
    if (rotationPages.length < 2) return;
    const current = rotationPages[rotationIndex % rotationPages.length];
    if (!current) return;

    const fallback = Math.max(5, settings?.rotation.intervalSec ?? 30);
    let seconds: number;
    if (current.rotationSec != null) {
      seconds = Math.max(5, current.rotationSec);
    } else if (followsVideoLength(current)) {
      const known = mediaDuration?.pageId === current.id ? mediaDuration.seconds : null;
      // Metadata normally arrives within a second or two; the fallback keeps a
      // broken or blocked video from freezing the rotation forever.
      seconds = known != null ? known + 2 : fallback;
    } else {
      seconds = fallback;
    }

    const timer = window.setTimeout(() => setRotationIndex((index) => index + 1), seconds * 1000);
    return () => window.clearTimeout(timer);
  }, [settings?.rotation.intervalSec, rotationPages, rotationIndex, override, mediaDuration]);

  // Presence + heartbeat
  useEffect(() => {
    if (!screenId) return;
    const send = () => {
      store
        .heartbeat(screenId, {
          lastSeen: Date.now(),
          pageId: page?.id,
          meta: {
            ua: navigator.userAgent,
            width: window.innerWidth,
            height: window.innerHeight,
          },
        })
        .catch(() => {});
    };
    void store.ensureScreen(screenId, prettyName(screenId)).then(send).catch(() => {});
    const timer = window.setInterval(send, 45000);
    return () => window.clearInterval(timer);
  }, [screenId, page?.id, store]);

  // Commands
  useEffect(() => {
    if (!screenId) return;
    const unsub = store.subscribeCommands(screenId, (command) => {
      switch (command.type) {
        case 'reload':
          window.location.reload();
          break;
        case 'goto': {
          const payload = command.payload as { pageId?: string } | string | undefined;
          const pageId = typeof payload === 'string' ? payload : payload?.pageId;
          if (pageId) setOverride(pageId);
          break;
        }
        case 'next':
          setOverride(null);
          setRotationIndex((index) => index + 1);
          break;
        case 'blank':
          setBlank(true);
          window.setTimeout(() => setBlank(false), 60000);
          break;
        case 'identify':
          setIdentify(true);
          if (identifyTimer.current) window.clearTimeout(identifyTimer.current);
          identifyTimer.current = window.setTimeout(() => setIdentify(false), 5000);
          break;
        case 'clear-cache':
          void (async () => {
            if ('caches' in window) {
              const keys = await caches.keys();
              await Promise.all(keys.map((key) => caches.delete(key)));
            }
            window.location.reload();
          })();
          break;
      }
      if (command.id) void store.clearCommand(screenId, command.id);
    });
    return unsub;
  }, [screenId, store]);

  // Nightly reload
  useEffect(() => {
    const at = settings?.maintenance.reloadAt;
    if (!at) return;
    const timer = window.setInterval(() => {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const today = dayKey(now, settings?.timezone ?? '');
      if (hhmm === at && localStorage.getItem('cb.lastReload') !== today) {
        localStorage.setItem('cb.lastReload', today);
        window.location.reload();
      }
    }, 30000);
    return () => window.clearInterval(timer);
  }, [settings?.maintenance.reloadAt, settings?.timezone]);

  return {
    page,
    pages,
    screen,
    blank,
    identify,
    loopVideos: !rotating || Boolean(override),
    goTo: (pageId: string) => setOverride(pageId),
    onMediaEnded,
    onMediaDuration,
  };
}
