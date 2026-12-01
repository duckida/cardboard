import { useEffect, useRef } from 'react';
import type { Card, VideoConfig } from '@shared/types';
import { useDisplay } from '@/display/DisplayContext';

export function VideoCard({ card }: { card: Card }) {
  const cfg = card.config as VideoConfig;
  const { autoplay = true, loopVideos, editing, onMediaEnded, onMediaDuration } = useDisplay();
  const ref = useRef<HTMLVideoElement>(null);
  const reportsToPage = Boolean(card.fullscreen) && !editing;
  // A fullscreen video page repeats only when pages are not rotating; while
  // rotating it stops at the end so the page can move on immediately.
  const loop = loopVideos && card.fullscreen ? true : cfg.loop;

  // Some browsers ignore the muted attribute on first render, which makes
  // autoplay fail. Setting this property before play() keeps silent looping
  // videos working on TVs.
  useEffect(() => {
    const video = ref.current;
    if (!video || !autoplay) return;
    video.muted = cfg.muted;
    if (cfg.url) void video.play().catch(() => undefined);
  }, [cfg.url, cfg.muted, autoplay]);

  if (!cfg.url) {
    return <div className="cb-empty">Add a video URL in Control. Direct MP4 or WebM files work best.</div>;
  }

  return (
    <div className="cb-video">
      <video
        key={cfg.url}
        ref={ref}
        src={cfg.url}
        poster={cfg.poster || undefined}
        className="cb-video-el"
        style={{ objectFit: cfg.fit }}
        autoPlay={autoplay}
        playsInline
        muted={cfg.muted}
        loop={loop}
        controls={cfg.controls}
        preload={autoplay ? 'auto' : 'metadata'}
        onLoadedMetadata={(event) => {
          if (!reportsToPage) return;
          const seconds = event.currentTarget.duration;
          if (Number.isFinite(seconds) && seconds > 0) onMediaDuration?.(seconds);
        }}
        onEnded={() => {
          if (reportsToPage) onMediaEnded?.();
        }}
      />
    </div>
  );
}
