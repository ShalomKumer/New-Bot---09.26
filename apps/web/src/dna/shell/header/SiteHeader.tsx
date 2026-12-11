import { useState } from 'react';
import { useAmounts } from '../../../contexts/amounts/AmountsContext.js';
import { useAuth } from '../../../contexts/AuthContext.js';
import { useUnreadCount } from '../../../contexts/UnreadCountContext.js';
import { useWaitingDecisions } from '../../../contexts/WaitingDecisionsContext.js';
import { useBarLinks } from '../../../hooks/useBarLinks.js';
import { useMenuDisclosure } from '../../../hooks/useMenuDisclosure.js';
import { SIGN_OUT_FAILED_MESSAGE, useSignOut } from '../../../hooks/useSignOut.js';
import { AMOUNTS_NOT_SAVED } from '../../../lib/money/amountWords.js';
import { waitingSignWords } from '../../../lib/bots/decisionWords.js';
import { signWords } from '../../../lib/signWords.js';
import { Menu2Icon, XIcon } from '../../icons/icons.js';
import { Alert } from '../../ui/feedback/Alert.js';
import { AccountLink } from './AccountLink.js';
import { BrandLink } from './BrandLink.js';
import { CountBadge } from './CountSign.js';
import { HeaderLinks, type BarSigns } from './HeaderLinks.js';
import { HeaderMenu } from './HeaderMenu.js';
import { HideAmountsButton } from './HideAmountsButton.js';
import { barButton, iconButton, PLACE, placeOf } from './headerStyles.js';
import { SignOutButton } from './SignOutButton.js';
import { ThemeButton } from './ThemeButton.js';

/**
 * The bar at the top of every page of the new look (docs/design/home.md): Or's mark and the site's name, the product links (only for
 * an account that can use them), the person's name, the way out, the theme button, and the menu that carries the links - and the way
 * out - on a narrow screen. A visitor gets the mark, the name and the theme button; someone signed in but not verified gets no links
 * into the product, only their conversations with the support. The link of the conversations carries the bar's number (`CountSign`;
 * on a narrow screen a badge on the menu button). The sign-out is one act (`useSignOut`) with two buttons: the bar's, from the width
 * where the links are in the bar, and the menu's last row below it. A sign-out that failed is an alert under the bar, never shown as
 * done (S9).
 */
export const SiteHeader = () => {
  const links = useBarLinks();
  const { user } = useAuth();
  const { notSaved } = useAmounts();
  const { count, kind } = useUnreadCount();
  const waiting = useWaitingDecisions();
  const signs: BarSigns = {
    messages: { count, words: signWords(kind, count) },
    decisions: { count: waiting.count, words: waitingSignWords(waiting.count) },
  };
  // On a narrow screen the links are in the menu, and the menu button carries both numbers as ONE: their sum, and the words of each.
  const menuCount = count + waiting.count;
  const menuWords = [
    count > 0 ? signs.messages.words : null,
    waiting.count > 0 ? signs.decisions.words : null,
  ]
    .filter((words) => words !== null)
    .join(', ');
  const place = links === null ? 'regular' : placeOf(links.length);
  const { open, toggle, barRef, buttonRef } = useMenuDisclosure();
  const [signOutFailed, setSignOutFailed] = useState(false);
  const { leaving, signOut } = useSignOut(setSignOutFailed);

  return (
    <header className="sticky top-0 z-10 border-b border-line bg-surface/90 backdrop-blur">
      <nav ref={barRef} aria-label="ראשי" className="mx-auto w-full max-w-5xl px-4">
        <div className="flex min-h-16 items-center justify-between gap-2">
          <BrandLink />
          <div className="flex min-w-0 items-center gap-1">
            {links !== null && <HeaderLinks links={links} place={place} signs={signs} />}
            <AccountLink place={place} />
            <SignOutButton
              leaving={leaving}
              onSignOut={signOut}
              className={`${barButton} ${PLACE[place].link}`}
            />
            {user?.emailVerified === true && <HideAmountsButton />}
            <ThemeButton />
            {links !== null && (
              <button
                ref={buttonRef}
                type="button"
                onClick={toggle}
                aria-expanded={open}
                aria-controls="mobile-menu"
                aria-label={menuCount === 0 ? 'תפריט' : `תפריט, ${menuWords}`}
                className={`${iconButton} relative ${PLACE[place].menuButton}`}
              >
                {open ? <XIcon /> : <Menu2Icon />}
                <CountBadge count={menuCount} />
              </button>
            )}
          </div>
        </div>
        {notSaved && (
          <div className="pb-3">
            <Alert tone="info">{AMOUNTS_NOT_SAVED}</Alert>
          </div>
        )}
        {signOutFailed && (
          <div className="pb-3">
            <Alert tone="error">{SIGN_OUT_FAILED_MESSAGE}</Alert>
          </div>
        )}
        {links !== null && open && (
          <HeaderMenu
            links={links}
            place={place}
            signs={signs}
            withAccount={user?.emailVerified === true}
            leaving={leaving}
            onSignOut={signOut}
          />
        )}
      </nav>
    </header>
  );
};
