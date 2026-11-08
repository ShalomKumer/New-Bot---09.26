import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../../../contexts/AuthContext.js';
import { useTheme } from '../../../contexts/ThemeContext.js';
import { Alert } from '../../ui/Alert.js';
import { CloseIcon, MenuIcon, MoonIcon, SunIcon } from '../../ui/icons.js';

const iconButton =
  'flex size-10 items-center justify-center rounded-full text-ink-muted transition-colors ' +
  'hover:bg-surface-secondary hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 ' +
  'focus-visible:outline-accent';

const ThemeToggle = () => {
  const { theme, toggleTheme } = useTheme();
  const dark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={dark ? 'מצב בהיר' : 'מצב כהה'}
      aria-pressed={dark}
      className={iconButton}
    >
      {dark ? <SunIcon /> : <MoonIcon />}
    </button>
  );
};

const navLinkBase =
  'shrink-0 rounded-full px-3 py-1.5 text-sm font-medium tracking-tight text-ink-muted transition-colors hover:bg-surface-secondary hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

/**
 * Where the links leave the menu and sit in the bar itself. A regular user's two links fit from `sm`; an admin's
 * six (and the name, and the way out) need about 770px, so below `lg` they stay in the menu - between 640 and 768
 * the bar would otherwise be wider than the screen.
 */
const INLINE_FROM = {
  sm: { link: 'hidden sm:inline', menuButton: 'sm:hidden', menu: 'sm:hidden' },
  lg: { link: 'hidden lg:inline', menuButton: 'lg:hidden', menu: 'lg:hidden' },
} as const;
/** More links than this and the bar is too narrow for them below `lg`. */
const MAX_LINKS_INLINE_FROM_SM = 3;

const menuLink =
  'flex h-11 items-center rounded-xl px-3 text-base font-medium tracking-tight text-ink transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

interface ProductLink {
  readonly to: string;
  readonly label: string;
}

/**
 * Links to product pages: only meaningful once the account can actually use them.
 * `null` for a visitor or an unverified user, who get no product navigation at all.
 */
const useProductLinks = (): readonly ProductLink[] | null => {
  const { user } = useAuth();
  if (user === null || !user.emailVerified) return null;

  return [
    { to: '/strategies', label: 'אסטרטגיות' },
    { to: '/bots', label: 'בוטים' },
    // Presentation only: the API closes the admin routes to anyone but an admin with two-factor.
    ...(user.role === 'admin' && user.twoFactorEnabled
      ? [
          { to: '/admin/users', label: 'משתמשים' },
          { to: '/admin/consents', label: 'הסכמות' },
          { to: '/admin/messages', label: 'פניות' },
          { to: '/admin/audit', label: 'יומן אבטחה' },
        ]
      : []),
  ];
};

/** The links sit in the bar itself from the width `INLINE_FROM` says; below that the menu carries them. */
const ProductLinks = ({
  links,
  inlineFrom,
}: {
  readonly links: readonly ProductLink[];
  readonly inlineFrom: keyof typeof INLINE_FROM;
}) => (
  <>
    {links.map((link) => (
      <NavLink
        key={link.to}
        to={link.to}
        className={`${navLinkBase} ${INLINE_FROM[inlineFrom].link}`}
      >
        {link.label}
      </NavLink>
    ))}
  </>
);

interface SessionMenuProps {
  /** Told when a sign-out starts (false) and when the API could not end it (true). */
  readonly onSignOutFailed: (failed: boolean) => void;
}

const SessionMenu = ({ onSignOutFailed }: SessionMenuProps) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);

  if (user === null) return null;

  const handleLogout = async () => {
    if (leaving) return;
    setLeaving(true);
    onSignOutFailed(false);
    try {
      await logout();
    } catch {
      // The API did not end the sign-in, so the account is still open in this browser: say so, never
      // walk away as if it were done (iron rule S9). The button stays where it was, ready for another try.
      setLeaving(false);
      onSignOutFailed(true);
      return;
    }
    navigate('/', { replace: true });
  };

  return (
    <>
      {user.emailVerified ? (
        // The name is the way to the account page; the accessible name says where it goes.
        <NavLink
          to="/account"
          aria-label={`החשבון של ${user.displayName}`}
          className="hidden min-w-0 shrink truncate rounded-full px-3 py-1.5 text-sm text-ink-muted transition-colors hover:bg-surface-secondary hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:inline"
        >
          {user.displayName}
        </NavLink>
      ) : (
        <span className="hidden truncate text-sm text-ink-muted sm:inline">{user.displayName}</span>
      )}
      <button
        type="button"
        onClick={handleLogout}
        // Not `disabled`: a button that goes disabled can drop the focus of the keyboard user who pressed it.
        aria-disabled={leaving || undefined}
        className="h-9 rounded-full px-3 text-sm font-medium tracking-tight text-ink-muted transition-colors hover:bg-surface-secondary hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-disabled:opacity-50"
      >
        התנתקות
      </button>
    </>
  );
};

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
