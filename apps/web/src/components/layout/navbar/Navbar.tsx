import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { Alert } from '../../ui/Alert.js';
import { CloseIcon, MenuIcon } from '../../ui/icons.js';
import { INLINE_FROM, MAX_LINKS_INLINE_FROM_SM, iconButton, menuLink } from './navbarStyles.js';
import { ProductLinks } from './ProductLinks.js';
import { SessionMenu } from './SessionMenu.js';
import { ThemeToggle } from './ThemeToggle.js';
import { useProductLinks } from './useProductLinks.js';

/**
 * The bar at the top of every page: the name, the product links, the sign-out, the theme switch, and the
 * menu that carries the links on a narrow screen.
 */
export const Navbar = () => {
  const links = useProductLinks();
  const inlineFrom = links !== null && links.length > MAX_LINKS_INLINE_FROM_SM ? 'lg' : 'sm';
  const location = useLocation();
  // The menu is open for one location only: any navigation - a link in the menu, back/forward, a
  // redirect - closes it. Forgetting the location (not just comparing it) matters: a history
  // entry keeps its key, so going Back to where it was opened must not reopen it.
  const [openAt, setOpenAt] = useState<string | null>(null);
  if (openAt !== null && openAt !== location.key) setOpenAt(null);
  const menuOpen = openAt !== null;
  const navRef = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const [signOutFailed, setSignOutFailed] = useState(false);

  // While open: Escape closes it wherever focus is (Safari does not focus a button on click),
  // and a tap outside the bar closes it. Focus goes back to the menu button only when it was in
  // the bar (or nowhere) - never pulled out of a form field the user moved on to.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const inBar = (node: Node | null) => node !== null && navRef.current?.contains(node) === true;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const active = document.activeElement;
      setOpenAt(null);
      if (active === null || active === document.body || inBar(active)) {
        menuButton.current?.focus();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!inBar(event.target as Node | null)) setOpenAt(null);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [menuOpen]);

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
                onClick={() => setOpenAt(menuOpen ? null : location.key)}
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
