import { HOME_HEADINGS, HOME_SECTION_IDS, HOME_STEPS } from '../../../home/content.js';
import { Num } from '../../../dna/ui/Num.js';
import { Sticker } from '../../../dna/ui/surfaces/Sticker.js';
import { CARD_HEADING, JUMP_TARGET, SECTION_HEADING } from '../../../dna/ui/headingStyles.js';

/**
 * How it works, in three cards on white paper with a strip of tape, leaning a little (at most 1.2 degrees) and straightening when the
 * pointer is over one or the focus is inside: the one place on this page where the DNA allows a sticker, because it is onboarding and
 * not money (docs/design/home.md, round 1). The numbers are text, not list markers: the list has none. On a phone the number sits
 * beside the words; from 720 px the three stand side by side with the number above.
 */
export const StepStickers = () => (
  <section aria-labelledby={HOME_SECTION_IDS.how} className="flex flex-col gap-4">
    <h2 id={HOME_SECTION_IDS.how} tabIndex={-1} className={`${SECTION_HEADING} ${JUMP_TARGET}`}>
      {HOME_HEADINGS.how}
    </h2>
    {/* Tailwind's reset removes the markers, and with them the list for Safari's screen reader: the role puts it back. The padding
        above is the room the tape needs, so that it is not cut. */}
    <ol role="list" className="grid gap-7 pt-2.5 min-[720px]:grid-cols-3">
      {HOME_STEPS.map((step, index) => (
        <li key={step.id}>
          <Sticker fill="paper" tilt={index % 2 === 0 ? 'start' : 'end'} className="h-full">
            <div className="flex items-start gap-3.5 min-[720px]:flex-col">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-butter font-semibold">
                <Num>{index + 1}</Num>
              </span>
              <div className="flex flex-col gap-1.5">
                <h3 className={CARD_HEADING}>{step.title}</h3>
                <p className="leading-7">{step.text}</p>
              </div>
            </div>
          </Sticker>
        </li>
      ))}
    </ol>
  </section>
);
