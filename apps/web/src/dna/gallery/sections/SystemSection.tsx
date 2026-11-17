import type { ReactNode } from 'react';
import { ApiError, NetworkError } from '../../../api/http.js';
import { LoadingState } from '../../system/LoadingState.js';
import { PageLoadError } from '../../system/PageLoadError.js';
import { QuietLinks } from '../../system/QuietLinks.js';
import { SectionLoadError } from '../../system/SectionLoadError.js';
import { GallerySection } from '../GallerySection.js';

const NO_CONNECTION = new NetworkError();
const LOCKED = new ApiError(429, 'ACCOUNT_LOCKED', 'sample');

const noop = () => undefined;

const Sample = ({ label, children }: { readonly label: string; readonly children: ReactNode }) => (
  <div className="flex flex-col gap-2">
    <h3 className="text-label font-semibold text-muted">{label}</h3>
    {children}
  </div>
);

/**
 * What a page shows when it is waiting or when it did not load (docs/design/system-pages.md): the loading state inside a page, the card of
 * a page that did not load with and without a retry and with and without Or, a part that did not load, and the quiet links. The full-window
 * check and the page of a missing address are pages, and are seen as pages.
 */
export const SystemSection = () => (
  <GallerySection
    title="עמודי מערכת"
    note="טעינה ושגיאות. ניסיון חוזר מוצע רק איפה שהוא יכול להצליח: אין חיבור, השירות לא זמין, משהו שלא צפינו. אף פעם לא אחרי 'יותר מדי בקשות' או נעילה. הדמות רק כשהעמוד מבקש אותה, ולא באזור המפעיל או בעמוד של כסף."
  >
    <Sample label="טעינה בתוך עמוד (אחרי 8 שניות היא אומרת שזה לוקח זמן ומציעה רענון)">
      <LoadingState onRefresh={noop} />
    </Sample>

    <Sample label="עמוד שלא נטען: אין חיבור, עם ניסיון חוזר">
      <PageLoadError error={NO_CONNECTION} onRetry={noop} />
    </Sample>

    <Sample label="עמוד שלא נטען: חשבון נעול, בלי ניסיון חוזר">
      <PageLoadError error={LOCKED} onRetry={noop} />
    </Sample>

    <Sample label="עמוד שלא נטען, עם הדמות העצובה (לעמוד שאינו של כסף, של חוק או של המפעיל)">
      <PageLoadError error={NO_CONNECTION} onRetry={noop} character />
    </Sample>

    <Sample label="קטע שלא נטען בתוך עמוד">
      <SectionLoadError error={NO_CONNECTION} onRetry={noop} />
    </Sample>

    <Sample label="הקישורים השקטים מתחת לכפתור">
      <QuietLinks
        links={[
          { to: '/help', label: 'עזרה' },
          { to: '/contact', label: 'יצירת קשר' },
        ]}
      />
    </Sample>
  </GallerySection>
);
