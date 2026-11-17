/**
 * The spacing of the control panel's column, and the one thing that depends on it. The region that says the notes is on the page from
 * the first render, before it has anything to say (a screen reader announces a change in a region, not a region that arrives with its
 * text), so it is empty most of the time, and an empty block in a column with a gap still takes one gap of room. Its negative bottom
 * margin takes that gap back. The two are whole class names so that Tailwind finds them, and the step of the one must be the step of
 * the other: `panelLayout.test.ts` fails when they are moved apart.
 */
export const PANEL_COLUMN = 'flex flex-col gap-6';
export const EMPTY_REGION_TAKES_ITS_GAP_BACK = 'empty:-mb-6';
