import { useState } from 'react';
import { inlineLinkClassName } from '../../ui/buttons/buttonStyles.js';
import { Card } from '../../ui/surfaces/Card.js';
import { Checkbox } from '../../ui/fields/Checkbox.js';
import { Input } from '../../ui/fields/Input.js';
import { RadioCards } from '../../ui/fields/RadioCards.js';
import { Select } from '../../ui/fields/Select.js';
import { Switch } from '../../ui/fields/Switch.js';
import { Textarea } from '../../ui/fields/Textarea.js';
import { GallerySection } from '../GallerySection.js';

/** The fields in the states they have: empty, with a hint, with an error, held while the form is sent, locked, ticked. */
export const FieldsSection = () => {
  const [agreed, setAgreed] = useState(false);
  const [on, setOn] = useState(true);
  const [how, setHow] = useState<string | null>(null);

  return (
    <GallerySection
      title="שדות"
      note="הטופס שולח: השדות read-only, לא disabled, והפוקוס נשאר. שגיאה היא אייקון ומילים מתחת לשדה וקצה אדום עבה; הרמז נשאר לידה."
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <Input label="שם" defaultValue="דנה לוי" />
          <Input label="אימייל" type="email" placeholder="name@example.com" />
          <Input
            label="סיסמה"
            type="password"
            defaultValue="Kelim-ba-mitbach-7"
            hint="לפחות 10 תווים"
          />
          <Input
            label="סיסמה עם שגיאה"
            type="password"
            defaultValue="abc"
            hint="לפחות 10 תווים"
            error="הסיסמה חייבת להכיל לפחות 10 תווים"
          />
          <Input label="שדה שנשלח (read-only)" readOnly defaultValue="dana@example.com" />
        </Card>
        <Card>
          <Textarea label="הודעה" hint="אין לשלוח סיסמאות, קודים או מפתחות." rows={3} />
          <Textarea label="הודעה עם שגיאה" error="ההודעה ארוכה מדי: עד 2,000 תווים" rows={2} />
          <Select label="מסגרת זמן" defaultValue="4h">
            <option value="1d">יום</option>
            <option value="4h">4 שעות</option>
            <option value="1h">שעה</option>
            <option value="30m">30 דקות</option>
          </Select>
          <Select label="מסגרת זמן (נעול בזמן שליחה)" locked value="4h" onChange={() => undefined}>
            <option value="4h">4 שעות</option>
          </Select>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <RadioCards
            legend="איך הבוט יסחר? (שום דבר לא נבחר מראש)"
            name="gallery-how"
            value={how}
            onChange={setHow}
            options={[
              {
                value: 'auto',
                title: 'מסחר אוטומטי',
                children: <span className="text-small">כל אות הופך מיד לפקודה בלי אישור.</span>,
              },
              {
                value: 'manual',
                title: 'מסחר ידני',
                children: <span className="text-small">כל אות מגיע כהצעה, ואתם מאשרים.</span>,
              },
            ]}
          />
        </Card>
        <Card>
          <RadioCards
            legend="עם שגיאה (הפוקוס יורד לכרטיס הראשון)"
            name="gallery-how-error"
            value={null}
            onChange={() => undefined}
            error="יש לבחור מצב מסחר כדי להמשיך"
            options={[
              {
                value: 'auto',
                title: 'מסחר אוטומטי',
                children: <span className="text-small">…</span>,
              },
              {
                value: 'manual',
                title: 'מסחר ידני',
                children: <span className="text-small">…</span>,
              },
            ]}
          />
        </Card>
      </div>

      <Card>
        <Checkbox
          label={
            <>
              קראתי ואני מסכים ל
              <a href="#fields" className={inlineLinkClassName}>
                תנאי השימוש
              </a>
            </>
          }
          checked={agreed}
          onChange={(event) => setAgreed(event.target.checked)}
        />
        <Checkbox
          label="חובה לאשר"
          error="יש לאשר כדי להמשיך"
          checked={false}
          onChange={() => undefined}
        />
        <Checkbox label="נעול בזמן שליחה" locked checked onChange={() => undefined} />
        <div className="flex flex-wrap items-center gap-6">
          <span className="flex items-center gap-3">
            <span id="sw-on">הבוט פעיל</span>
            <Switch aria-labelledby="sw-on" checked={on} onCheckedChange={setOn} />
          </span>
          <span className="flex items-center gap-3">
            <span id="sw-blocked">חסום</span>
            <Switch
              aria-labelledby="sw-blocked"
              checked={false}
              blocked
              onCheckedChange={() => undefined}
            />
          </span>
          <span className="flex items-center gap-3">
            <span id="sw-busy">מתעדכן</span>
            <Switch aria-labelledby="sw-busy" checked busy onCheckedChange={() => undefined} />
          </span>
        </div>
      </Card>
    </GallerySection>
  );
};
