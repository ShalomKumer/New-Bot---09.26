import { CopyButton } from '../ui/buttons/CopyButton.js';

/**
 * A secret shown once, with a button that copies it (docs/design/trading.md, round 4: the webhook secret after a strategy is made and
 * after it is replaced). The text is selectable in one press, set left to right, and breaks anywhere so that it never widens the page.
 */
export interface SecretBoxProps {
  readonly secret: string;
  /** What is copied, for the copy button's name, when the page has another copy button beside this one (the alert message's). */
  readonly copySubject?: string;
}

export const SecretBox = ({ secret, copySubject }: SecretBoxProps) => (
  <div className="flex flex-wrap items-center gap-3">
    <code
      dir="ltr"
      className="min-w-0 flex-1 select-all break-all rounded-alert border border-line bg-surface-2 px-4 py-2.5 font-mono text-label"
    >
      {secret}
    </code>
    <CopyButton value={secret} {...(copySubject !== undefined ? { subject: copySubject } : {})} />
  </div>
);
