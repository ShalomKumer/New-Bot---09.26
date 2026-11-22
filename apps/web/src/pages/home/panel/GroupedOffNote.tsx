import { Fragment } from 'react';
import { Num } from '../../../dna/ui/Num.js';
import { GROUPED_OFF } from '../../../home/panelContent.js';
import type { OffStrategies } from './offStrategies.js';

/**
 * The words of the one note for several bots whose strategy was switched off: "5 בוטים הופסקו, כי האסטרטגיה שלהם הושבתה ...: A, B, C ועוד
 * 2 בוטים." The count and every name are set apart (`<bdi>`): a name begins in Latin letters and ends in Hebrew, and a comma or an
 * "ו-" beside it must not move into the other script. A name is set apart as right to left (`dir="rtl"`): left alone, `<bdi>` takes the
 * direction of the first letter, and a name that begins in Latin letters read left to right here and right to left in the row of its
 * bot (the browser walk of 2026-11-22). Three names or fewer are joined with "ו-" before the last; more than three end in
 * "ועוד N בוטים".
 */
export const GroupedOffNote = ({ summary }: { readonly summary: OffStrategies }) => {
  const { bots, named, more } = summary;

  return (
    <>
      <span className="font-semibold">
        <Num>{bots}</Num> {GROUPED_OFF.stopped}
      </span>
      {GROUPED_OFF.because}
      {named.map((name, index) => {
        const separator =
          index === 0
            ? ''
            : index === named.length - 1 && more === 0
              ? GROUPED_OFF.and
              : GROUPED_OFF.comma;
        return (
          <Fragment key={name}>
            {separator}
            <bdi dir="rtl">{name}</bdi>
          </Fragment>
        );
      })}
      {more > 0 && GROUPED_OFF.andMore(more)}
      {GROUPED_OFF.end}
    </>
  );
};
