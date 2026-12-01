import { describe, expect, it } from 'vitest';
import type { Card, Page } from '../shared/types';
import { followsVideoLength, isVideoPage, pageVideoCard } from '../shared/pages';

function videoCard(overrides: Partial<Card> = {}): Card {
  return {
    id: 'card',
    type: 'video',
    layout: { x: 0, y: 0, w: 24, h: 24 },
    visible: true,
    fullscreen: true,
    config: { url: 'https://example.com/clip.mp4', loop: false },
    ...overrides,
  };
}

function page(cards: Card[], rotationSec?: number): Page {
  return { id: 'page', name: 'Page', transition: 'fade', rotationSec, cards };
}

describe('page video helpers', () => {
  it('treats a fullscreen video card as a video page', () => {
    expect(isVideoPage(page([videoCard()]))).toBe(true);
    expect(pageVideoCard(page([videoCard()]))?.type).toBe('video');
  });

  it('ignores hidden and non-fullscreen videos', () => {
    expect(isVideoPage(page([videoCard({ visible: false })]))).toBe(false);
    expect(isVideoPage(page([videoCard({ fullscreen: false })]))).toBe(false);
  });

  it('follows the clip only when there is no fixed time and it does not loop', () => {
    expect(followsVideoLength(page([videoCard()]))).toBe(true);
    expect(followsVideoLength(page([videoCard()], 30))).toBe(false);
    expect(followsVideoLength(page([videoCard({ config: { url: 'https://example.com/clip.mp4', loop: true } })]))).toBe(false);
  });

  it('needs a video URL before following its length', () => {
    expect(followsVideoLength(page([videoCard({ config: { url: '', loop: false } })]))).toBe(false);
  });
});
