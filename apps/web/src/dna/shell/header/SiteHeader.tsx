import { useState } from 'react';
import { useMenuDisclosure } from '../../../hooks/useMenuDisclosure.js';
import { useProductLinks } from '../../../hooks/useProductLinks.js';
import { Menu2Icon, XIcon } from '../../icons/icons.js';
import { Alert } from '../../ui/feedback/Alert.js';
import { AccountLink } from './AccountLink.js';
import { BrandLink } from './BrandLink.js';
import { HeaderLinks } from './HeaderLinks.js';
import { HeaderMenu } from './HeaderMenu.js';
import { iconButton, MOST_LINKS_IN_A_NARROW_BAR, PLACE } from './headerStyles.js';
import { SignOutButton } from './SignOutButton.js';
import { ThemeButton } from './ThemeButton.js';

/**
 * The bar at the top of every page of the new look (docs/design/home.md): Or's mark and the site's name, the product links (only for
 * an account that can use them), the person's name, the way out, the theme button, and the menu that carries the links on a narrow
 * screen. A visitor gets the mark, the name and the theme button; someone signed in but not verified gets no links into the product.
 * A sign-out that failed is an alert under the bar, never shown as done (S9).
 */
export const SiteHeader = () => {
  const links = useProductLinks();
  const place = links !== null && links.length > MOST_LINKS_IN_A_NARROW_BAR ? 'many' : 'regular';
  const { open, toggle, barRef, buttonRef } = useMenuDisclosure();
  const [signOutFailed, setSignOutFailed] = useState(false);

  return (
    <header className="sticky top-0 z-10 border-b border-line bg-surface/90 backdrop-blur">
      <nav ref={barRef} aria-label="ראשי" className="mx-auto w-full max-w-5xl px-4">
        <div className="flex min-h-16 items-center justify-between gap-2">
          <BrandLink />
          <div className="flex min-w-0 items-center gap-1">
            {links !== null && <HeaderLinks links={links} place={place} />}
            <AccountLink />
            <SignOutButton onFailed={setSignOutFailed} />
            <ThemeButton />
            {links !== null && (
              <button
                ref={buttonRef}
                type="button"
                onClick={toggle}
                aria-expanded={open}
                aria-controls="mobile-menu"
                aria-label="תפריט"
                className={`${iconButton} ${PLACE[place].menuButton}`}
              >
                {open ? <XIcon /> : <Menu2Icon />}
              </button>
            )}
          </div>
        </div>
        {signOutFailed && (
          <div className="pb-3">
            <Alert tone="error">
              לא הצלחנו להתנתק, והחשבון עדיין פתוח בדפדפן הזה. בדקו את החיבור ונסו שוב.
            </Alert>
          </div>
        )}
        {links !== null && open && <HeaderMenu links={links} place={place} />}
      </nav>
    </header>
  );
};
