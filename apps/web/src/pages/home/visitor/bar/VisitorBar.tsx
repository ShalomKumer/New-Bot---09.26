import type { MouseEvent } from 'react';
import { Link } from 'react-router';
import { Menu2Icon, XIcon } from '../../../../dna/icons/icons.js';
import { BrandLink } from '../../../../dna/shell/header/BrandLink.js';
import { barLink, iconButton } from '../../../../dna/shell/header/headerStyles.js';
import { ThemeButton } from '../../../../dna/shell/header/ThemeButton.js';
import { buttonClassName } from '../../../../dna/ui/buttons/buttonStyles.js';
import {
  HOME_BAR_SECTIONS,
  HOME_BAR_WORDS,
  HOME_HEADINGS,
  HOME_SECTION_IDS,
} from '../../../../home/content.js';
import { useMenuDisclosure } from '../../../../hooks/useMenuDisclosure.js';
import { jumpToSection } from './jumpToSection.js';
import { VisitorBarMenu } from './VisitorBarMenu.js';

// The width at which the sections sit in the bar and the menu button leaves it. Three links, the name, the two ways in and the theme
// button need about 800 px of bar (measured in the browser); the sections are in the menu below it.
const SECTIONS_IN_BAR = 'min-[880px]';

// "התחברות" is a word of the bar, not a pill with a fill: 44 px high, and narrower below 400 px so the mark, the two ways in and the
// menu button fit at 320 px (the theme switch is in the menu there, under 360 px).
const signInLink =
  'press-motion inline-flex min-h-11 shrink-0 items-center rounded-full px-3 text-label font-semibold text-ink hover:bg-surface-2 min-[400px]:px-4';

/**
 * The bar of the visitor's home page (docs/design/home.md, "The opening of 2026-12-10"): a card that floats at the top and stays there,
 * with Or's mark and the site's name, the sections of the page as links (from 880 px; below it a menu holds them), "התחברות" and the
 * orange "הרשמה" - the page's one filled button, because the opening has none (rule 9 of docs/design.md) - and the theme switch.
 * The other pages of a visitor keep the usual bar. A link to a section is a real `#` link that also moves the focus to the heading
 * (`jumpToSection`), and shuts the menu, which a jump on the same page would not.
 */
export const VisitorBar = () => {
  const { open, toggle, close, barRef, buttonRef } = useMenuDisclosure();

  const onJump = (id: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (jumpToSection(event, id)) close();
  };

  return (
    <header data-visitor-bar="" className="sticky top-0 z-10 px-2 pt-3.5 min-[400px]:px-4">
      <nav
        ref={barRef}
        aria-label="ראשי"
        className="mx-auto w-full max-w-5xl rounded-dialog border border-line bg-surface px-3 shadow-(--sh-card)"
      >
        <div className="flex min-h-16 items-center gap-1">
          <BrandLink />
          <ul
            role="list"
            aria-label={HOME_BAR_WORDS.sections}
            className={`ms-3 hidden items-center gap-0.5 ${SECTIONS_IN_BAR}:flex`}
          >
            {HOME_BAR_SECTIONS.map((section) => (
              <li key={section}>
                <a
                  href={`#${HOME_SECTION_IDS[section]}`}
                  onClick={onJump(HOME_SECTION_IDS[section])}
                  className={`${barLink} inline-flex`}
                >
                  {HOME_HEADINGS[section]}
                </a>
              </li>
            ))}
          </ul>
          <div className="ms-auto flex items-center gap-1">
            <Link to="/login" className={signInLink}>
              {HOME_BAR_WORDS.signIn}
            </Link>
            <Link to="/register" className={buttonClassName('primary', 'shrink-0', 'compact')}>
              {HOME_BAR_WORDS.register}
            </Link>
            <div className="max-[359px]:hidden">
              <ThemeButton />
            </div>
            <button
              ref={buttonRef}
              type="button"
              onClick={toggle}
              aria-expanded={open}
              aria-controls="visitor-menu"
              aria-label={HOME_BAR_WORDS.menu}
              className={`${iconButton} ${SECTIONS_IN_BAR}:hidden`}
            >
              {open ? <XIcon /> : <Menu2Icon />}
            </button>
          </div>
        </div>
        {open && <VisitorBarMenu onJump={onJump} />}
      </nav>
    </header>
  );
};
