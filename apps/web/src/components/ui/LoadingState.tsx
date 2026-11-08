import { SpinnerIcon } from './icons.js';

export const LoadingState = () => (
  <div role="status" aria-label="טוען" className="flex justify-center py-10">
    <SpinnerIcon className="size-8 text-ink-muted" />
  </div>
);
