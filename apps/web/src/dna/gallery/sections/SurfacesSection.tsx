import { Card } from '../../ui/surfaces/Card.js';
import { Sticker } from '../../ui/surfaces/Sticker.js';
import { GallerySection } from '../GallerySection.js';

/** The clean card and the three stickers. */
export const SurfacesSection = () => (
  <GallerySection
    title="כרטיסים ומדבקות"
    note="כרטיס נקי: טפסים, נתונים וכסף, תמיד ישר. מדבקה: שיווק, היכרות, מדריכים ומסכים ריקים בלבד. היא מתיישרת כשהעכבר מעליה או כשהפוקוס בתוכה."
  >
    <div className="grid gap-8 pt-3 sm:grid-cols-3">
      <Sticker>
        <h3 className="font-display text-section">שלב ראשון</h3>
        <p className="text-body">פותחים תת-חשבון בבורסה, ללא הרשאת משיכה.</p>
      </Sticker>
      <Sticker fill="sky" tilt="end">
        <h3 className="font-display text-section">שלב שני</h3>
        <p className="text-body">האתר בודק את המפתח מול הבורסה לפני ששומר אותו.</p>
      </Sticker>
      <Sticker fill="paper">
        <h3 className="font-display text-section">שלב שלישי</h3>
        <p className="text-body">מסמנים שקראתם את גילוי הסיכונים, ומתחילים.</p>
      </Sticker>
    </div>

    <Card>
      <h3 className="text-lead font-semibold">כרטיס נקי</h3>
      <p className="text-body text-muted">
        לבן על העמוד, מסגרת דקה, צל רך, פינה של 14 פיקסלים. 28 פיקסלים של ריווח ו-18 בין החלקים.
      </p>
    </Card>
  </GallerySection>
);
