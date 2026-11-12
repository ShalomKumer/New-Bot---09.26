import { PlayerPauseIcon } from '../../icons/icons.js';
import { Alert } from '../../ui/feedback/Alert.js';
import { Flag } from '../../ui/feedback/Flag.js';
import { SeriousNote } from '../../ui/feedback/SeriousNote.js';
import { GallerySection } from '../GallerySection.js';

/** The alert in its three tones, the four flags, and the serious zone's note. */
export const FeedbackSection = () => (
  <GallerySection
    title="הודעות וסימונים"
    note="צבע לעולם אינו הסימן היחיד: תמיד אייקון ומילים. הכתום לא מסמן מצב. הירוק הוא ירוק המותג ולא ירוק של רווח."
  >
    <div className="flex flex-col gap-3">
      <Alert tone="error">האימייל או הסיסמה שגויים.</Alert>
      <Alert tone="success">הסיסמה שונתה. כל ההתחברויות האחרות הסתיימו.</Alert>
      <Alert tone="info">שלחנו קישור לכתובת. הוא תקף עד 14:30 שעון ישראל.</Alert>
    </div>

    <ul role="list" className="flex flex-wrap items-center gap-3">
      <li>
        <Flag kind="ok">פעיל</Flag>
      </li>
      <li>
        <Flag kind="notice">לא אישר את המסמכים</Flag>
      </li>
      <li>
        <Flag kind="problem">נכשל</Flag>
      </li>
      <li>
        <Flag kind="quiet">מנהל</Flag>
      </li>
      <li>
        <Flag kind="quiet" icon={<PlayerPauseIcon />}>
          מושהה
        </Flag>
      </li>
    </ul>

    <SeriousNote>
      מסחר בקריפטו כרוך בסיכון להפסד כל הכסף. האתר אינו נותן ייעוץ השקעות ואינו מבטיח רווח. הכסף
      נשאר בתת-החשבון שלכם בבורסה, ותמיד אפשר לעצור מהבורסה עצמה.
    </SeriousNote>
  </GallerySection>
);
