import { Num } from '../../ui/Num.js';
import { GallerySection } from '../GallerySection.js';

const ROWS: readonly (readonly [className: string, name: string, sample: string])[] = [
  ['font-display text-display', 'כותרת ענק · Suez One · 31', 'מסחר אוטומטי'],
  ['font-display text-title', 'כותרת דף · Suez One · 26', 'החשבונות שלי'],
  ['font-display text-section', 'כותרת משנה · Suez One · 21.6', 'בוטים ומפתחות'],
  [
    'text-lead font-semibold',
    'פתיח · Rubik · 18',
    'האיתות יוצא מהאסטרטגיה ומתבצע בתת-החשבון שלכם בבורסה.',
  ],
  [
    'text-body',
    'טקסט רץ · Rubik · 15 · שורה 1.55',
    'הכסף נשאר בבורסה, בתת-החשבון שלכם. האתר לא מחזיק כסף ואינו נותן ייעוץ השקעות.',
  ],
  ['text-label font-medium', 'תווית · Rubik · 14', 'כתובת אימייל'],
  ['text-small', 'קטן · Rubik · 13.5', 'לפחות 10 תווים'],
  ['text-caption text-muted', 'כיתוב · Rubik · 12.5', 'נקרא לאחרונה לפני 3 דקות'],
];

/** The type scale, in the two faces. */
export const TypeSection = () => (
  <GallerySection
    title="טיפוגרפיה"
    note="Suez One לכותרות גדולות בלבד, Rubik לכל השאר. מספר בתוך עברית עטוף כך שיוצג משמאל לימין:"
  >
    <dl className="flex flex-col gap-4">
      {ROWS.map(([className, name, sample]) => (
        <div key={name} className="flex flex-col gap-1 border-b border-line pb-4">
          <dt className="text-caption text-muted">{name}</dt>
          <dd className={className}>{sample}</dd>
        </div>
      ))}
      <div className="flex flex-col gap-1">
        <dt className="text-caption text-muted">מספר · tabular · משמאל לימין</dt>
        <dd className="text-body">
          יתרה לדוגמה: <Num>1,234.50</Num> USDT · <Num>-0.8%</Num>
        </dd>
      </div>
    </dl>
  </GallerySection>
);
