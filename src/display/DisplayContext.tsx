import { createContext, useContext } from 'react';
import type { Theme } from '@shared/types';

export interface DisplayContextValue {
  theme: Theme;
  lite: boolean;
  editing: boolean;
  /**
   * False for thumbnails and other static previews, so videos do not start
   * playing just because a page list is on screen.
   */
  autoplay?: boolean;
  /**
   * When pages are not rotating there is nothing to advance to, so a fullscreen
   * video page repeats instead of freezing on its last frame.
   */
  loopVideos?: boolean;
  screenId?: string;
  pageId: string;
  /** Called when the page's fullscreen video reaches its end. */
  onMediaEnded?: () => void;
  /** Reports the fullscreen video's length once the browser knows it. */
  onMediaDuration?: (seconds: number) => void;
}

export const DisplayContext = createContext<DisplayContextValue>({
  theme: {} as Theme,
  lite: false,
  editing: false,
  autoplay: true,
  pageId: '',
});

export function useDisplay() {
  return useContext(DisplayContext);
}
