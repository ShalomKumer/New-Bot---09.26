import { useEffect } from 'react';
import { SITE_NAME } from '../lib/site.js';

/**
 * Keeps the tab's title in step with the page. The route changes without a page load, so the tab, the history and a
 * screen reader's title follow the heading. `documentTitle` is for a page whose heading must not reach the history: a
 * greeting by name would stay in the history of a shared device after the person signed out (iron rule S9).
 */
export const useDocumentTitle = (title: string, documentTitle?: string): void => {
  useEffect(() => {
    const shown = documentTitle ?? title;
    document.title = shown === SITE_NAME ? SITE_NAME : `${shown} · ${SITE_NAME}`;
  }, [title, documentTitle]);
};
