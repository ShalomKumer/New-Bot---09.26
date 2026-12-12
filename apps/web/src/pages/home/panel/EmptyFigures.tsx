import {
  EMPTY_FIGURE_LABELS,
  EMPTY_FIGURE_NONE,
  EMPTY_FIGURES_NOTE,
  HOME_MONEY_LIST_LABEL,
} from '../../../home/panelContent.js';

/**
 * The four figures of the money for a person with no bots: ONE card, the four names in a row (two by two on a phone) with a dash where the figure
 * will be and the line that says when it will come. The dash is only for the eyes; a screen reader hears "אין עדיין". No figure of money is
 * invented, not even a zero: a zero would say the bots hold nothing, and there are no bots.
 */
export const EmptyFigures = () => (
  <div className="flex flex-col gap-3.5 rounded-card border border-line bg-surface px-5 py-4 shadow-(--sh-card)">
    <ul
      role="list"
      aria-label={HOME_MONEY_LIST_LABEL}
      className="grid grid-cols-2 gap-y-4 min-[720px]:grid-cols-4"
    >
      {EMPTY_FIGURE_LABELS.map((label) => (
        <li
          key={label}
          className="flex min-w-0 flex-col gap-1.5 px-2 min-[720px]:border-s min-[720px]:border-line min-[720px]:px-5 min-[720px]:first:border-s-0"
        >
          <p className="text-small text-muted">{label}</p>
          <p className="text-title leading-none font-semibold text-muted">
            <span aria-hidden="true">—</span>
            <span className="sr-only">{EMPTY_FIGURE_NONE}</span>
          </p>
        </li>
      ))}
    </ul>
    <p className="border-t border-line pt-3.5 text-small text-muted">{EMPTY_FIGURES_NOTE}</p>
  </div>
);
