import type { ComponentType, ReactNode } from 'react';
import { AlertCircleIcon, CheckIcon, XIcon } from '../../icons/icons.js';
import type { IconProps } from '../../icons/Icon.js';

/** In order, to notice, a problem, or a quiet fact (rule 20 of docs/design.md). */
export type FlagKind = 'ok' | 'notice' | 'problem' | 'quiet';

export interface FlagProps {
  readonly kind: FlagKind;
  /** The icon of the kind is the default; a quiet fact has none unless the state has one of its own (a pause, a power switch). */
  readonly icon?: ReactNode;
  /** The words: a flag is never only an edge or a colour. */
  readonly children: ReactNode;
}

// Words, an icon and an edge, so colour is never the only sign and the orange never marks a state. The edge is the kind, and its
// weight is the urgency: a thin quiet one for a fact, a green one for in order (the brand green, never the green of a gain), and a
// thick one for what needs a look (dark) and for a problem (red) - a problem is never lighter than a notice.
const kinds: Record<
  FlagKind,
  { readonly edge: string; readonly tint: string; readonly Icon: ComponentType<IconProps> | null }
> = {
  ok: { edge: 'border-[1.5px] border-brand', tint: 'text-brand', Icon: CheckIcon },
  notice: { edge: 'border-2 border-ink', tint: 'text-ink', Icon: AlertCircleIcon },
  problem: { edge: 'border-2 border-down', tint: 'text-down', Icon: XIcon },
  quiet: { edge: 'border border-line-strong', tint: 'text-muted', Icon: null },
};

/** A state of a thing, as a pill: an edge by its kind, an icon by its kind, and the words that say it. */
export const Flag = ({ kind, icon, children }: FlagProps) => {
  const { edge, tint, Icon } = kinds[kind];

  return (
    <span
      className={`inline-flex min-h-7 items-center gap-1.5 rounded-full bg-transparent px-3 py-0.5 text-small font-medium text-ink ${edge}`}
    >
      {icon !== undefined ? (
        <span className={`inline-flex ${tint}`}>{icon}</span>
      ) : Icon !== null ? (
        <Icon className={tint} />
      ) : null}
      {children}
    </span>
  );
};
