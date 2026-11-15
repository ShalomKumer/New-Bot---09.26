import type { ComponentType } from 'react';
import type { IconProps } from '../../icons/Icon.js';
import * as icons from '../../icons/icons.js';
import { GallerySection } from '../GallerySection.js';

const ALL = Object.entries(icons as unknown as Record<string, ComponentType<IconProps>>);

/** Every icon of the set, with its component's name; the three that point a way are mirrored in this right-to-left page. */
export const IconsSection = () => (
  <GallerySection
    title="אייקונים"
    note="Tabler, הסט המתאר, 26 אייקונים. הצבע הוא צבע הטקסט שמסביבם. חץ אחורה, התנתקות וקישור שיוצא מהאתר מתהפכים בעברית."
  >
    <ul role="list" className="grid grid-cols-3 gap-3 sm:grid-cols-6 lg:grid-cols-9">
      {ALL.map(([name, Icon]) => (
        <li
          key={name}
          className="flex flex-col items-center gap-1 rounded-field border border-line p-2"
        >
          <Icon className="size-6 text-ink" />
          <span className="text-caption text-muted" dir="ltr">
            {name.replace(/Icon$/, '')}
          </span>
        </li>
      ))}
    </ul>
  </GallerySection>
);
