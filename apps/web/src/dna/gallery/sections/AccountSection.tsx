import { useId, useState } from 'react';
import { AnnouncerProvider } from '../../../contexts/AnnouncerContext.js';
import { CodesGrid } from '../../account/CodesGrid.js';
import { QrCode } from '../../account/QrCode.js';
import { IndexedSections, type IndexedSection } from '../../document/IndexedSections.js';
import { KeyIcon, ShieldIcon, UserIcon } from '../../icons/icons.js';
import { Button } from '../../ui/buttons/Button.js';
import { CopyButton } from '../../ui/buttons/CopyButton.js';
import { ConfirmDialog } from '../../ui/dialog/ConfirmDialog.js';
import { SettingsCard } from '../../ui/surfaces/SettingsCard.js';
import { TabPanel } from '../../ui/tabs/TabPanel.js';
import { Tabs, type TabItem } from '../../ui/tabs/Tabs.js';
import { GallerySection } from '../GallerySection.js';

const TABS: readonly TabItem[] = [
  { id: 'details', label: 'פרטים וסיסמה' },
  { id: 'security', label: 'אבטחה' },
  { id: 'data', label: 'מידע ומחיקה' },
];

const SAMPLE_CARDS: readonly IndexedSection[] = [
  {
    key: 'profile',
    title: 'פרטים',
    content: (
      <SettingsCard title="פרטים" icon={<UserIcon className="text-brand" />} headingLevel={3}>
        <p className="text-body text-muted">השם והכתובת של החשבון.</p>
      </SettingsCard>
    ),
  },
  {
    key: 'password',
    title: 'סיסמה',
    content: (
      <SettingsCard title="סיסמה" icon={<KeyIcon className="text-brand" />} headingLevel={3}>
        <p className="text-body text-muted">שינוי סיסמה, עם הסיסמה הנוכחית.</p>
      </SettingsCard>
    ),
  },
];

const SAMPLE_CODES = ['4f9k-2m7q', 'x8d3-p1za', 'q6w2-n5tb', 'h7c4-e9ry'];

/**
 * What the account page is built from (docs/design/account.md): the strip of tabs with its panels, the cards of a tab with the index
 * beside them, the question that confirms an act that cannot be undone, and the pieces of the two-factor flow (the QR code and the
 * backup codes). Samples only. The dialog is the browser's own, so the inert page behind it, Tab staying inside and Escape are seen here.
 */
export const AccountSection = () => {
  const tabsBase = useId();
  const codesHeading = useId();
  const [tab, setTab] = useState('details');
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);

  const confirm = () => {
    setSending(true);
    setTimeout(() => {
      setSending(false);
      setAsking(false);
    }, 1500);
  };

  return (
    <GallerySection
      title="הגדרות חשבון"
      note="לשוניות עם אינדקס בתוך כל אחת, אישור לפעולה שאי אפשר לבטל, וחלקי הכניסה בשני שלבים: קוד QR וקודי גיבוי. דוגמאות בלבד."
    >
      <div className="flex flex-col gap-4">
        <Tabs
          tabs={TABS}
          selected={tab}
          onSelect={setTab}
          label="חלקי החשבון (דוגמה)"
          idBase={tabsBase}
        />
        {TABS.map((item) => (
          <TabPanel key={item.id} id={item.id} selected={item.id === tab} idBase={tabsBase}>
            <IndexedSections
              idPrefix={`gallery-${item.id}`}
              label={`קטעי ${item.label}`}
              unit="קטע"
              selected={item.id === tab}
              sections={SAMPLE_CARDS}
            />
          </TabPanel>
        ))}
      </div>

      <div className="flex flex-col items-start gap-3">
        <h3 className="text-lead font-semibold">אישור לפעולה שאי אפשר לבטל</h3>
        <Button variant="outline" onClick={() => setAsking(true)}>
          פתיחת השאלה
        </Button>
        <ConfirmDialog
          open={asking}
          title="למחוק את הבוט ETH סווינג?"
          confirmLabel="מחיקת הבוט"
          confirming={sending}
          onConfirm={confirm}
          onCancel={() => setAsking(false)}
          consequence="האתר אינו סוגר פוזיציות פתוחות בבורסה."
        >
          <p>הבוט והמפתח שלו יימחקו מהאתר.</p>
        </ConfirmDialog>
      </div>

      <AnnouncerProvider>
        <div className="grid gap-6 sm:grid-cols-2">
          <div className="flex flex-col gap-3">
            <h3 className="text-lead font-semibold">קוד QR</h3>
            <QrCode
              value="otpauth://totp/Sample:sample?secret=JBSWY3DPEHPK3PXP"
              title="קוד QR לדוגמה"
            />
          </div>
          <div className="flex flex-col gap-3">
            <h3 id={codesHeading} className="text-lead font-semibold">
              קודי גיבוי
            </h3>
            <CodesGrid codes={SAMPLE_CODES} labelledBy={codesHeading} />
            <div className="flex flex-wrap gap-3">
              <CopyButton value={SAMPLE_CODES.join('\n')} />
              <Button variant="outline">
                <ShieldIcon />
                הורדה כקובץ
              </Button>
            </div>
          </div>
        </div>
      </AnnouncerProvider>
    </GallerySection>
  );
};
