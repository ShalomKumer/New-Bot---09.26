import { useId } from 'react';
import type { BoardShape } from './boardLayout.js';

/**
 * The dashed wires of a drawing, one curve from the strategy to the site and one from the site to each bot, each ending in an arrow
 * head. They are decoration for the eye (the words of the figure say what they say), so the picture is hidden from assistive
 * technology. The stroke and the head take the ink token, and the marker has an id of its own: the page holds both drawings, and a
 * head that two pictures share would go with the one that is hidden.
 */
export const BoardWires = ({ shape }: { readonly shape: BoardShape }) => {
  const head = `board-head-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const wires = [shape.signalWire, ...shape.targets.map((target) => target.wire)];

  return (
    <svg
      data-board-wires=""
      aria-hidden="true"
      focusable="false"
      width={shape.width}
      height={shape.height}
      viewBox={`0 0 ${shape.width} ${shape.height}`}
      className="pointer-events-none absolute left-0 top-0 overflow-visible fill-none stroke-ink"
    >
      <defs>
        <marker
          id={head}
          viewBox="0 0 10 10"
          refX="6"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto"
        >
          <path d="M0 0L10 5L0 10z" className="fill-ink stroke-none" />
        </marker>
      </defs>
      {wires.map((wire) => (
        <path
          key={wire}
          d={wire}
          markerEnd={`url(#${head})`}
          strokeWidth={2.5}
          strokeDasharray="9 8"
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
};
