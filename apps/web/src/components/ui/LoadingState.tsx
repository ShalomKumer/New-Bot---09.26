import { SpinnerIcon } from './icons.js';

/** What a page shows while it waits for its data: a spinner that a screen reader announces as loading. */
export const LoadingState = () => (
  <div role="status" aria-label="טוען" className="flex justify-center py-10">
    <SpinnerIcon className="size-8 text-ink-muted" />
  </div>
);
