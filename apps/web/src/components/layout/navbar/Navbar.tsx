import { useState } from 'react';
import { Link, NavLink } from 'react-router';
import { useMenuDisclosure } from '../../../hooks/useMenuDisclosure.js';
import { useProductLinks } from '../../../hooks/useProductLinks.js';
import { Alert } from '../../ui/Alert.js';
import { CloseIcon, MenuIcon } from '../../ui/icons.js';
import { INLINE_FROM, MAX_LINKS_INLINE_FROM_SM, iconButton, menuLink } from './navbarStyles.js';
import { ProductLinks } from './ProductLinks.js';
import { SessionMenu } from './SessionMenu.js';
import { ThemeToggle } from './ThemeToggle.js';

/**
 * The bar at the top of every page: the name, the product links, the sign-out, the theme switch, and the
 * menu that carries the links on a narrow screen.
 */
export const Navbar = () => {
  const links = useProductLinks();
  const inlineFrom = links !== null && links.length > MAX_LINKS_INLINE_FROM_SM ? 'lg' : 'sm';
  const {
    open: menuOpen,
    toggle: toggleMenu,
    barRef: navRef,
    buttonRef: menuButton,
  } = useMenuDisclosure();
  const [signOutFailed, setSignOutFailed] = useState(false);

  return (
    <header className="sticky top-0 z-10 border-b border-line bg-surface/80 backdrop-blur">
      <nav ref={navRef} aria-label="ראשי" className="mx-auto w-full max-w-5xl px-4">
        <div className="flex h-14 items-center justify-between gap-4">
          <Link
            to="/"
            className="shrink-0 text-lg font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
          >
            מסחר אוטומטי
          </Link>
          <div className="flex min-w-0 items-center gap-2">
            {links !== null && <ProductLinks links={links} inlineFrom={inlineFrom} />}
            <SessionMenu onSignOutFailed={setSignOutFailed} />
            <ThemeToggle />
            {links !== null && (
              <button
                ref={menuButton}
                type="button"
                onClick={toggleMenu}
                aria-expanded={menuOpen}
                aria-controls="mobile-menu"
                aria-label="תפריט"
                className={`${iconButton} ${INLINE_FROM[inlineFrom].menuButton}`}
              >
                {menuOpen ? <CloseIcon /> : <MenuIcon />}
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
        {links !== null && menuOpen && (
          <ul
            role="list"
            id="mobile-menu"
            className={`flex flex-col gap-1 pb-3 ${INLINE_FROM[inlineFrom].menu}`}
          >
            {links.map((link) => (
              <li key={link.to}>
                <NavLink to={link.to} className={menuLink}>
                  {link.label}
                </NavLink>
              </li>
            ))}
            <li>
              <NavLink to="/account" className={menuLink}>
                החשבון שלי
              </NavLink>
            </li>
          </ul>
        )}
      </nav>
    </header>
  );
};
