import { createRef, useState } from 'react';
import { ErrorSummary } from '../../form/ErrorSummary.js';
import { AlertMessageBox } from '../../trading/AlertMessageBox.js';
import { SecretBox } from '../../trading/SecretBox.js';
import { TimeframeListEditor } from '../../trading/TimeframeListEditor.js';
import { TimeframeSelect } from '../../trading/TimeframeSelect.js';
import { GallerySection } from '../GallerySection.js';

const OPTIONS = [
  { value: '1D', words: 'יום' },
  { value: '4h', words: '4 שעות' },
  { value: '1h', words: 'שעה' },
  { value: '30m', words: '30 דקות' },
];

const ROWS = OPTIONS.map((option) => ({
  ...option,
  removeLabel: `הסרה של הטווח ${option.words}`,
}));

// Refs the editor asks for; the gallery moves no focus.
const containerRef = createRef<HTMLDivElement>();
const addFieldRef = createRef<HTMLInputElement>();
const summaryRef = createRef<HTMLHeadingElement>();

/**
 * What the operator's tools are made of (docs/design/trading.md, round 4): the select of the time frames and the editor of its list
 * (samples that change nothing), the list of links that ends a long form, and the secret that is shown once. Clean cards, no character
 * and no sticker.
 */
export const ToolsSection = () => {
  const [choice, setChoice] = useState('4h');
  const [text, setText] = useState('');

  return (
    <GallerySection
      title="כלי המפעיל"
      note="בורר טווח הזמן ועורך הרשימה שלו, רשימת הקישורים שמסיימת טופס ארוך, והסוד שמוצג פעם אחת. כרטיסים נקיים, בלי דמות ובלי מדבקה."
    >
      <div className="flex max-w-md flex-col gap-6">
        <TimeframeSelect
          label="טווח זמן"
          options={OPTIONS}
          value={choice}
          placeholder="בחרו טווח זמן"
          onChange={setChoice}
        />
        <TimeframeSelect
          label="טווח זמן, ערך שאינו ברשימה"
          options={OPTIONS}
          value="2h"
          placeholder="בחרו טווח זמן"
          held={{ value: '2h', words: 'שעתיים', note: 'לא ברשימה' }}
          onChange={() => undefined}
        />
        <TimeframeSelect
          label="טווח זמן, בלי בחירה"
          options={OPTIONS}
          value=""
          placeholder="בחרו טווח זמן"
          error="נא לבחור טווח זמן"
          onChange={() => undefined}
        />
      </div>

      <div className="max-w-xl">
        <TimeframeListEditor
          headingLevel={4}
          title="רשימת טווחי הזמן"
          intro="הרשימה אחת לכל האתר. שינוי בה לא משנה אסטרטגיות שכבר קיימות."
          items={ROWS}
          removeBlockedReason={null}
          removeButton="הסרה"
          addLabel="טווח חדש"
          addHint="בפורמט של TradingView, לדוגמה 15m, 4h, 1D, 1W או 1M."
          addButton="הוספה"
          addText={text}
          addError={undefined}
          addBlockedReason={null}
          onAddText={setText}
          onAdd={() => setText('')}
          onRemove={() => undefined}
          saveButton="שמירת הרשימה"
          savingButton="שומרים…"
          cancelButton="ביטול"
          onSave={() => undefined}
          onCancel={() => undefined}
          saving={false}
          note="הטווח שעה הוסר מהטיוטה. הרשימה תתעדכן רק אחרי השמירה."
          error={null}
          containerRef={containerRef}
          addFieldRef={addFieldRef}
        />
      </div>

      <div className="max-w-xl">
        <ErrorSummary
          title="יש לתקן לפני השמירה:"
          items={[
            { field: 'title:s2', text: 'שלב 2: חסרה כותרת' },
            { field: 'text:b1', text: 'שלב 1, פריט 1: הפסקה ריקה' },
          ]}
          onJump={() => undefined}
          headingRef={summaryRef}
          level={3}
        />
      </div>

      <div className="flex max-w-xl flex-col gap-4">
        <SecretBox secret="Zk3x9Qm2LpVwT8nYb4Rf7Hc1Ud6Ja0Se" copySubject="הסוד" />
        <AlertMessageBox
          strategyKey="ichimoku-ada-usdt-4h"
          secret="Zk3x9Qm2LpVwT8nYb4Rf7Hc1Ud6Ja0Se"
          copySubject="ההודעה"
        />
      </div>
    </GallerySection>
  );
};
