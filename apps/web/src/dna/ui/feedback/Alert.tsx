import type { ComponentType, ReactNode } from 'react';
import { AlertCircleIcon, CircleCheckIcon, InfoCircleIcon } from '../../icons/icons.js';
import type { IconProps } from '../../icons/Icon.js';

type Tone = 'error' | 'success' | 'info';

export interface AlertProps {
  readonly tone: Tone;
  /**
   * For an alert placed inside a live region the page already has (so its text is announced when it appears): no role of its
   * own, instead of announcing twice.
   */
  readonly silent?: boolean;
  /**
   * An icon of its own in place of the tone's: for an answer that the site cannot confirm, a letter and not a tick (rule 6 of
   * docs/design/auth.md). The colour and the edge are still the tone's.
   */
  readonly icon?: ComponentType<IconProps>;
  readonly children: ReactNode;
}

// The tone is the edge and the icon, never the fill: the text stays `ink` on the card, so it is read at full contrast, and the
// icon and the words say the same thing as the colour. One information alert for the whole site (docs/design/auth.md).
const tones: Record<
  Tone,
  { readonly edge: string; readonly tint: string; readonly Icon: ComponentType<IconProps> }
> = {
  error: { edge: 'border-down', tint: 'text-down', Icon: AlertCircleIcon },
  success: { edge: 'border-brand', tint: 'text-brand', Icon: CircleCheckIcon },
  info: { edge: 'border-line-strong', tint: 'text-muted', Icon: InfoCircleIcon },
};

/**
 * A note about what just happened: an icon and words in a bordered box. Errors interrupt (`alert`); good news and information are
 * announced politely (`status`). It appears without the spring's overshoot: an alert never bounces.
 */
export const Alert = ({ tone, silent = false, icon, children }: AlertProps) => {
  const { edge, tint, Icon: toneIcon } = tones[tone];
  const Icon = icon ?? toneIcon;

  return (
    <div
      role={silent ? undefined : tone === 'error' ? 'alert' : 'status'}
      className={`error-in flex items-start gap-3 rounded-alert border-[1.5px] bg-surface px-4 py-3.5 text-small text-ink ${edge}`}
    >
      <Icon className={`mt-px ${tint}`} />
      <div className="min-w-0">{children}</div>
    </div>
  );
};
