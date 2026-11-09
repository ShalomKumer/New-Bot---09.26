import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

type Announce = (message: string) => void;

const AnnouncerContext = createContext<Announce | undefined>(undefined);

/** Long enough to be read out; short enough that the words are not left lying in the page. */
const CLEAR_AFTER_MS = 5000;

export interface AnnouncerProviderProps {
  readonly children: ReactNode;
}

/**
 * The one polite live region of the page. A change that has no text of its own on screen - a name
 * saved, a bot switched on, "copied" - is told to a screen reader through `useAnnounce()`; there is
 * a single region, so announcements never pile up on each other. Errors are not sent here: they
 * are an `Alert`, which interrupts.
 */
export const AnnouncerProvider = ({ children }: AnnouncerProviderProps) => {
  const [announcement, setAnnouncement] = useState({ text: '', count: 0 });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const announce = useCallback<Announce>((text) => {
    clearTimeout(timer.current);
    setAnnouncement((current) => ({ text, count: current.count + 1 }));
    timer.current = setTimeout(
      () => setAnnouncement((current) => ({ text: '', count: current.count + 1 })),
      CLEAR_AFTER_MS,
    );
  }, []);

  return (
    <AnnouncerContext.Provider value={announce}>
      {children}
      {/* The same words twice in a row (two copies) must be heard twice: a screen reader speaks a
          change, so every other announcement ends in a no-break space to make the text differ. */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement.text}
        {announcement.text !== '' && announcement.count % 2 === 0 ? ' ' : ''}
      </div>
    </AnnouncerContext.Provider>
  );
};

/** Tells a screen reader a short message through the page's one live region; only inside an `AnnouncerProvider`. */
export const useAnnounce = (): Announce => {
  const context = useContext(AnnouncerContext);
  if (context === undefined) {
    throw new Error('useAnnounce must be used within an AnnouncerProvider');
  }
  return context;
};
