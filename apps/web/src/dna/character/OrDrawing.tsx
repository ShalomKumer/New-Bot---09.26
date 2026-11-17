import { useId } from 'react';
import { EYE_CENTRES, FACES, SHUT_EYES, SMILING_EYES, THOUGHT_DOTS, type Mood } from './faces.js';
import { STRAIGHT, type Gaze } from './gaze.js';
import type { OrReaction } from './useOrReaction.js';

export interface OrDrawingProps {
  /** `peek`: the large pose over a card, on its white blob, in the colours of the light theme. `mark`: the small one in the header, bare, in the theme's own. */
  readonly variant: 'peek' | 'mark';
  readonly mood?: Mood;
  readonly shut?: boolean;
  readonly gaze?: Gaze;
  /** Raised for each blink at a change of field; the eyes are drawn again with it. */
  readonly blinks?: number;
  readonly reaction?: OrReaction;
}

/** The body, as drawn in `docs/design/mascot.svg`. */
const BODY =
  'M72 68 C88 65 112 67 129 66 C133 66 134 70 133 74 C131 108 134 146 132 182 C132 186 129 188 125 187 C106 186 90 188 74 187 C70 187 68 184 68 180 C69 144 66 108 68 74 C68 70 69 68 72 68 Z';

/** The colours of each pose, from the tokens: the large pose never changes with the theme (it sits on white), the small one follows it. */
const PAINT = {
  peek: {
    fill: 'fill-or-fill',
    shadow: 'fill-or-shadow',
    line: 'stroke-fixed-ink',
  },
  mark: {
    fill: 'fill-or-mark-fill',
    shadow: 'fill-or-mark-shadow',
    line: 'stroke-ink',
  },
} as const;

/** The white blob the large pose sits on; the card hides its lower edge. */
const BLOB = 'M30 140 C22 100 30 52 62 30 C92 10 142 14 164 44 C186 74 182 112 176 140 Z';

/** What the cheer throws: five short lines around the head. */
const SPARKS = [
  'M60 72 L47 63',
  'M142 72 L155 63',
  'M70 44 L58 31',
  'M134 42 L146 29',
  'M101 22 L101 8',
];

const reactionClass = { hop: 'or-hop', cheer: 'or-cheer', droop: 'or-droop' } as const;

/**
 * Or, drawn: a green trading candle with dot eyes and a face that follows the mood. It is decoration - hidden from assistive
 * technology, and nothing it does carries information that is not in the words of the page. The movement is in
 * `character.css`; this holds the shapes.
 */
export const OrDrawing = ({
  variant,
  mood = 'calm',
  shut = false,
  gaze = STRAIGHT,
  blinks = 0,
  reaction = { kind: null, count: 0 },
}: OrDrawingProps) => {
  const grain = `grain-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const paint = PAINT[variant];
  const face = FACES[mood];
  const peek = variant === 'peek';
  // The eyes shut, or smiling, are lines; open, they are two dots that can turn.
  const lids = shut ? SHUT_EYES : face.eyes === 'smiling' ? SMILING_EYES : null;

  const candle = (
    <>
      <path
        d={BODY}
        transform="translate(10 9)"
        className={`${paint.shadow} stroke-none`}
        opacity=".92"
      />
      <g transform="translate(5 4)">
        <path d={BODY} className={`${paint.fill} stroke-none`} />
        {peek && (
          <path
            d={BODY}
            className="fill-fixed-ink stroke-none"
            opacity=".28"
            filter={`url(#${grain})`}
          />
        )}
      </g>
      <g
        fill="none"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={paint.line}
      >
        <path d={BODY} />
        <path d="M101 66 C100 56 103 48 100 38 C98 32 101 27 105 26" />
        <path d="M100 187 C101 197 99 205 100 214 M91 216 C97 215 103 216 109 215" />
      </g>
      {/* The face is drawn on the body, so it is the fixed dark ink in both poses (4.6 and 5.0:1 on the body of the mark, in light and in dark); only the outline meets the page. */}
      <g
        fill="none"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-fixed-ink"
      >
        <path d={face.brows[0]} />
        <path d={face.brows[1]} />
        <path d={face.mouth} />
      </g>
      <g className={peek && reaction.count === 0 ? 'or-eyes-arrive' : undefined}>
        <g
          key={blinks}
          className={blinks > 0 ? 'or-eyes-blink' : undefined}
          data-eyes={shut ? 'shut' : face.eyes}
        >
          {lids === null ? (
            <g
              className={`or-pupils fill-fixed-ink${mood === 'searching' ? ' or-look-around' : ''}`}
              style={{ transform: `translate(${gaze.x}px, ${gaze.y}px)` }}
            >
              {EYE_CENTRES.map(([cx, cy]) => (
                <circle key={cx} cx={cx} cy={cy} r="4.8" />
              ))}
            </g>
          ) : (
            <g fill="none" strokeWidth="3" strokeLinecap="round" className="stroke-fixed-ink">
              {lids.map((d) => (
                <path key={d} d={d} />
              ))}
            </g>
          )}
        </g>
      </g>
    </>
  );

  if (!peek) {
    return (
      <svg
        viewBox="50 20 100 120"
        aria-hidden="true"
        focusable="false"
        className="block h-auto w-full"
      >
        {candle}
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 200 140"
      aria-hidden="true"
      focusable="false"
      className="block h-auto w-full overflow-hidden"
    >
      <defs>
        <filter id={grain} x="0" y="0" width="100%" height="100%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="1.15"
            numOctaves="2"
            seed="4"
            stitchTiles="stitch"
            result="n"
          />
          <feColorMatrix
            in="n"
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2.4 0 0 0 -1.2"
            result="a"
          />
          <feComposite in="a" in2="SourceAlpha" operator="in" />
        </filter>
      </defs>
      <path d={BLOB} className="fill-paper stroke-fixed-ink/15" strokeWidth="1.5" />
      <g className="or-arrive">
        <g
          key={reaction.count}
          className={reaction.kind === null ? undefined : reactionClass[reaction.kind]}
          data-reaction={reaction.kind ?? undefined}
        >
          {candle}
          {mood === 'thinking' && (
            <g className="or-thought fill-fixed-ink">
              {THOUGHT_DOTS.map(([cx, cy]) => (
                <circle key={cx} cx={cx} cy={cy} r="3.4" />
              ))}
            </g>
          )}
          {reaction.kind === 'cheer' && (
            <g
              fill="none"
              strokeWidth="3.5"
              strokeLinecap="round"
              className="or-sparks stroke-or-shadow"
            >
              {SPARKS.map((d) => (
                <path key={d} d={d} />
              ))}
            </g>
          )}
        </g>
      </g>
    </svg>
  );
};
