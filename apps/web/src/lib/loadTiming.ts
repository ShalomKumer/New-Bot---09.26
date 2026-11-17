/** How long a full-window check shows nothing, so that a quick one does not flash a screen (docs/design/system-pages.md, rule 5). */
export const LOADING_FLASH_MS = 400;

/** How long a load runs before the page says it is taking long and offers a refresh: a load that never ends and never says so is a trap. */
export const LOADING_LONG_MS = 8000;
