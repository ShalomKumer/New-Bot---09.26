import { useEffect, useState } from 'react';
import { SECTION_ID_PREFIX, sectionId } from './types.js';

/**
 * The section being read, as an index from 0, and a way to say which one a person has just chosen (docs/design/legal.md, round 1:
 * the index follows the reader). It is an addition: the links of the index work without it, and a browser without
 * `IntersectionObserver` simply keeps the first section, or the one chosen, marked.
 *
 * A section is "being read" while it crosses the middle line of the screen, a band with no height (`rootMargin` of -50% above and
 * below). A section that is longer than the screen is still the one being read, and a line between two sections picks the later.
 * When none crosses the line (above the first, below the last), the last one marked stays. `prefix` is the start of the sections' ids,
 * for a page that holds more than one document.
 */
export const useSectionInView = (
  count: number,
  prefix: string = SECTION_ID_PREFIX,
): readonly [number, (index: number) => void] => {
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const indexOf = new Map<Element, number>();
    const crossing = new Set<number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const index = indexOf.get(entry.target);
          if (index === undefined) continue;
          if (entry.isIntersecting) crossing.add(index);
          else crossing.delete(index);
        }
        if (crossing.size > 0) setActive(Math.max(...crossing));
      },
      { rootMargin: '-50% 0px -50% 0px' },
    );
    for (let index = 0; index < count; index += 1) {
      const section = document.getElementById(sectionId(index, prefix));
      if (section === null) continue;
      indexOf.set(section, index);
      observer.observe(section);
    }
    return () => observer.disconnect();
  }, [count, prefix]);

  return [active, setActive];
};
