import type { ReactNode } from 'react';
import { ApiError, NetworkError } from '../../../api/http.js';
import { LoadingState } from '../../system/LoadingState.js';
import { LoadErrorCard } from '../../system/LoadErrorCard.js';
import { PageLoadError } from '../../system/PageLoadError.js';
import { QuietLinks } from '../../system/QuietLinks.js';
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
 * a page that did not load - with sad Or in every page, with and without a retry, quiet when the page has an orange button of its own, and
 * without the way home on the home page - and the quiet links. The full-window check and the page of a missing address are pages, and are
 * seen as pages.
 */
export const SystemSection = () => (
  <GallerySection
    title="עמודי מערכת"
    note="טעינה ושגיאות. ניסיון חוזר מוצע רק איפה שהוא יכול להצליח: אין חיבור, השירות לא זמין, משהו שלא צפינו. אף פעם לא אחרי 'יותר מדי בקשות' או נעילה. אור העצוב מעל הכרטיס בכל עמוד שלא נטען, גם בעמוד של כסף ובעמוד של המפעיל: מה שהעמוד היה מראה לא הגיע, אז אין לידה סכום, סיכון או נתון של המפעיל."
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

    <Sample label="עמוד שיש בו כפתור כתום משלו (הערה על מסמכים, כלי של המפעיל): הכרטיס שקט, בלי כתום">
      <PageLoadError error={NO_CONNECTION} onRetry={noop} quiet />
    </Sample>

    <Sample label="בדף הבית עצמו: בלי קישור לדף הבית (הניסיון החוזר מחזיר את הפוקוס לכותרת של הקטע)">
      <LoadErrorCard error={NO_CONNECTION} onRetry={noop} withHomeLink={false} />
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
