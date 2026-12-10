import type { MouseEvent } from 'react';
import { useTheme } from '../../../../contexts/ThemeContext.js';
import { MoonIcon, SunIcon } from '../../../../dna/icons/icons.js';
import { menuRow } from '../../../../dna/shell/header/headerStyles.js';
import { themeSwitchLabel } from '../../../../dna/shell/header/ThemeButton.js';
import { HOME_BAR_SECTIONS, HOME_HEADINGS, HOME_SECTION_IDS } from '../../../../home/content.js';

/** The theme switch as a row: on the narrowest screens the bar has no room for its button, so the menu holds it. */
const ThemeRow = () => {
  const { theme, toggleTheme } = useTheme();
  const dark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-pressed={dark}
      className={`${menuRow} w-full cursor-pointer gap-3`}
    >
      {dark ? <SunIcon /> : <MoonIcon />}
      {themeSwitchLabel(dark)}
    </button>
  );
};

/**
 * The menu of a narrow screen: the sections of the page, and (under 360 px, where the bar has no room for its button) the theme
 * switch. Sign-in and register are in the bar at every width, so they are not here. The caller opens and closes it and jumps.
 */
export const VisitorBarMenu = ({
  onJump,
}: {
  readonly onJump: (id: string) => (event: MouseEvent<HTMLAnchorElement>) => void;
}) => (
  <ul role="list" id="visitor-menu" className="flex flex-col gap-1 pb-3 min-[880px]:hidden">
    {HOME_BAR_SECTIONS.map((section) => (
      <li key={section}>
        <a
          href={`#${HOME_SECTION_IDS[section]}`}
          onClick={onJump(HOME_SECTION_IDS[section])}
          className={menuRow}
        >
          {HOME_HEADINGS[section]}
        </a>
      </li>
    ))}
    <li className="mt-1 border-t border-line pt-2 min-[360px]:hidden">
      <ThemeRow />
    </li>
  </ul>
);
