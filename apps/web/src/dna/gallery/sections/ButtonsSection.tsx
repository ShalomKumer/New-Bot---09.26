import { TrashIcon } from '../../icons/icons.js';
import { Button } from '../../ui/buttons/Button.js';
import { buttonClassName, inlineLinkClassName } from '../../ui/buttons/buttonStyles.js';
import { TextButton } from '../../ui/buttons/TextButton.js';
import { GallerySection } from '../GallerySection.js';

/** The buttons in every state they have: at rest, sending, refused; a text action; a link in a sentence and a link that looks like a button. */
export const ButtonsSection = () => (
  <GallerySection
    title="כפתורים"
    note="כפתור מלא אחד בכל מסך. מצב 'שולח' ומצב 'חסום' הם aria-disabled ולא disabled: המקלדת נשארת עליהם. אפשר להעביר עליהם עכבר וללחוץ כדי לראות את המדף."
  >
    <div className="grid gap-6 sm:grid-cols-2">
      <div className="flex flex-col items-start gap-3">
        <p className="text-label font-medium">ראשי (כתום, על מדף)</p>
        <Button>להתחיל לסחור</Button>
        <Button loading>שולח</Button>
        <Button disabled>חסום</Button>
      </div>
      <div className="flex flex-col items-start gap-3">
        <p className="text-label font-medium">מתאר</p>
        <Button variant="outline">חזרה לעריכה</Button>
        <Button variant="outline" loading>
          שולח
        </Button>
        <Button variant="outline" disabled>
          חסום
        </Button>
      </div>
      <div className="flex flex-col items-start gap-3">
        <p className="text-label font-medium">מתאר עבה (כיבוי, לא מחיקה)</p>
        <Button variant="outline-thick">כיבוי הבוט</Button>
        <Button variant="outline-thick" disabled>
          חסום
        </Button>
      </div>
      <div className="flex flex-col items-start gap-3">
        <p className="text-label font-medium">אדום (מחיקה בלבד)</p>
        <Button variant="danger">
          <TrashIcon />
          מחיקת החשבון לצמיתות
        </Button>
        <Button variant="danger" loading>
          מוחק
        </Button>
        <Button variant="danger" disabled>
          חסום
        </Button>
      </div>
    </div>

    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <TextButton>שינוי שם</TextButton>
      <TextButton tone="danger">מחיקה</TextButton>
      <TextButton aria-disabled="true">חסום</TextButton>
      <a href="#buttons" className={buttonClassName('outline')}>
        קישור שנראה ככפתור
      </a>
    </div>

    <p className="max-w-prose text-body">
      קישור בתוך משפט:{' '}
      <a href="#buttons" className={inlineLinkClassName}>
        תנאי השימוש
      </a>{' '}
      — אזור לחיצה של 44 פיקסלים סביבו, בלי להזיז שורה.
    </p>
  </GallerySection>
);
