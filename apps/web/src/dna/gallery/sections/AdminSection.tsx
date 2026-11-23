import { useState } from 'react';
import { NumberTile, Tiles } from '../../admin/NumberTile.js';
import { PickRow } from '../../lists/PickRow.js';
import { PlainText } from '../../ui/PlainText.js';
import { RecordNote } from '../../admin/RecordNote.js';
import { RowsCard } from '../../lists/RowsCard.js';
import { SectionCard } from '../../admin/SectionCard.js';
import { ShareBar } from '../../admin/ShareBar.js';
import { SidePanel } from '../../lists/SplitView.js';
import { PlayerPauseIcon, ShieldIcon } from '../../icons/icons.js';
import { Flag } from '../../ui/feedback/Flag.js';
import { Fact, Facts } from '../../ui/Facts.js';
import { Moment } from '../../ui/Moment.js';
import { GallerySection } from '../GallerySection.js';

const PEOPLE = [
  { id: 'dana', email: 'dana@example.com', name: 'דנה כהן', flag: 'two-factor' },
  { id: 'ron', email: 'ron@example.com', name: 'רון לוי', flag: 'suspended' },
] as const;

/**
 * What the operator's screens are made of (docs/design/admin.md): a list with a panel, the four kinds of flag, the tiles of numbers with
 * their bar, and the card with its facts. Clean cards, no character and no sticker. The people and the numbers are samples.
 */
export const AdminSection = () => {
  const [picked, setPicked] = useState<string>('dana');
  const person = PEOPLE.find((candidate) => candidate.id === picked) ?? PEOPLE[0];

  return (
    <GallerySection
      title="מסכי המפעיל"
      note="רשימה עם פאנל לידה, ארבעת סוגי הדגלים, אריחי מספרים עם הפס שלהם, וכרטיס עם העובדות שלו. כרטיסים נקיים, בלי דמות ובלי מדבקה."
    >
      <div className="grid max-w-3xl grid-cols-1 gap-6 min-[720px]:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]">
        <RowsCard label="אנשים לדוגמה">
          {PEOPLE.map((sample) => (
            <PickRow
              key={sample.id}
              id={`gallery-person-${sample.id}`}
              selected={sample.id === picked}
              controls="gallery-person-panel"
              onPick={() => setPicked(sample.id)}
            >
              <span className="flex flex-wrap items-center justify-between gap-x-2.5">
                <bdi dir="ltr" className="text-field font-semibold">
                  {sample.email}
                </bdi>
                <span className="text-muted">{sample.name}</span>
              </span>
              <span className="flex flex-wrap gap-1.5">
                {sample.flag === 'suspended' ? (
                  <Flag kind="problem">מושעה</Flag>
                ) : (
                  <Flag kind="quiet" icon={<ShieldIcon />}>
                    אימות דו-שלבי
                  </Flag>
                )}
              </span>
            </PickRow>
          ))}
        </RowsCard>
        <SidePanel id="gallery-person-panel" labelledBy="gallery-person-panel-h" sticky={false}>
          <h3 id="gallery-person-panel-h" className="text-lead font-semibold">
            <bdi dir="ltr">{person?.email}</bdi>
          </h3>
          <p className="text-muted">{person?.name}</p>
          <RecordNote>הסיכום מראה רק מה שהרשימה כבר הציגה, ולכן אין בו צפייה שנרשמת.</RecordNote>
        </SidePanel>
      </div>

      <ul role="list" className="flex flex-wrap gap-2">
        <li>
          <Flag kind="ok">פעיל</Flag>
        </li>
        <li>
          <Flag kind="notice">אימייל לא מאומת</Flag>
        </li>
        <li>
          <Flag kind="problem">אין קישוריות</Flag>
        </li>
        <li>
          <Flag kind="quiet" icon={<PlayerPauseIcon />}>
            מושהה
          </Flag>
        </li>
      </ul>

      <div className="max-w-3xl">
        <SectionCard title="תנאי שימוש" headingLevel={3}>
          <p className="text-small text-muted">
            הגרסה בתוקף: <bdi dir="ltr">2026-10-10</bdi>
          </p>
          <ShareBar accepted={196} older={12} total={214} />
          <Tiles>
            <NumberTile label="אישרו את הגרסה בתוקף" value={196} share="91%" />
            <NumberTile label="אישרו גרסה אחרת" value={12} share="5%" />
            <NumberTile label="לא אישרו אף פעם" value={6} share="2%" />
          </Tiles>
          <Facts>
            <Fact term="נרשם">
              <Moment iso="2026-10-03T09:30:00.000Z" />
            </Fact>
            <Fact term="אימייל" ltr>
              dana@example.com
            </Fact>
          </Facts>
          <PlainText text={'שלום,\nלא קיבלתי את המייל.'} />
        </SectionCard>
      </div>

      {/* A narrow column: an address and an id take the whole width of the card, the term above, and an address breaks only after its @. */}
      <div className="max-w-xs">
        <SectionCard title="חשבון בעמודה צרה" headingLevel={3}>
          <Facts>
            <Fact term="אימייל" ltr stacked>
              mast5779770.long.address@gmail.com
            </Fact>
            <Fact term="שם">דנה כהן</Fact>
            <Fact term="מזהה" ltr stacked>
              6ad0cd5bc7370b0c3254b45a
            </Fact>
          </Facts>
        </SectionCard>
      </div>
    </GallerySection>
  );
};
