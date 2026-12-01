import type { Card, Page } from './types';

/**
 * The fullscreen video card that makes a page a "video page".
 *
 * Adding a video from the Pages screen creates a page whose whole screen is one
 * of these. We use the same check to decide that the page should advance when
 * the clip finishes rather than on a fixed timer.
 */
export function pageVideoCard(page: Page): Card | null {
  return (
    page.cards.find(
      (card) => card.visible && card.fullscreen && card.type === 'video',
    ) ?? null
  );
}

export function isVideoPage(page: Page): boolean {
  return pageVideoCard(page) !== null;
}

/** True when the page has no fixed time and should follow its video's length. */
export function followsVideoLength(page: Page): boolean {
  if (page.rotationSec != null) return false;
  const video = pageVideoCard(page);
  if (!video) return false;
  const url = String(video.config?.url ?? '').trim();
  // A looping video never ends, so it can never tell us when to move on.
  return Boolean(url) && video.config?.loop !== true;
}
