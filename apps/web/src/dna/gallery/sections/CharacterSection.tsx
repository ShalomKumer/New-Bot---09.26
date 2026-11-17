import { useRef, useState } from 'react';
import { OrMark } from '../../character/OrMark.js';
import { OrPeek } from '../../character/OrPeek.js';
import type { Mood } from '../../character/faces.js';
import { Button } from '../../ui/buttons/Button.js';
import { Checkbox } from '../../ui/fields/Checkbox.js';
import { Input } from '../../ui/fields/Input.js';
import { Card } from '../../ui/surfaces/Card.js';
import { GallerySection } from '../GallerySection.js';

const MOODS: readonly (readonly [Mood, label: string])[] = [
  ['calm', 'רגוע'],
  ['happy', 'חיוך'],
  ['cheer', 'התלהבות'],
  ['sad', 'עצוב'],
  ['searching', 'מחפש'],
  ['thinking', 'חושב'],
];

/**
 * Or: the large pose over a card, with the fields it looks at, the faces to try, and the small mark in both grounds. The card has
 * room above it for the head, as a page's does (202 px, 168 on a narrow screen).
 */
export const CharacterSection = () => {
  const card = useRef<HTMLDivElement>(null);
  const [mood, setMood] = useState<Mood>('calm');
  const [pulse, setPulse] = useState(0);
  const [hop, setHop] = useState(0);

  return (
    <GallerySection
      title="הדמות Or"
      note="העיניים עוקבות אחרי השדה שבפוקוס, ונעצמות מול סיסמה. בטעינת העמוד Or מתנדנד פעמיים וממצמץ, ואז נח. מכאן הוא זז רק למה שעושים: כדאי ללחוץ על אחד הפרצופים, ולעבור בין השדות."
    >
      <div className="flex flex-wrap gap-2" role="group" aria-label="הפרצוף של Or">
        {MOODS.map(([value, label]) => (
          <Button
            key={value}
            variant="outline"
            aria-pressed={mood === value}
            onClick={() => {
              setMood(value);
              setPulse((count) => count + 1);
            }}
          >
            {label}
          </Button>
        ))}
        <Button variant="outline" onClick={() => setHop((count) => count + 1)}>
          קפיצה
        </Button>
      </div>

      <div className="mt-42 min-[480px]:mt-52">
        <Card ref={card} className="relative max-w-md">
          <OrPeek scope={card} mood={mood} pulse={pulse} hop={hop} />
          <Input label="אימייל" type="email" autoComplete="email" />
          <Input label="סיסמה" type="password" autoComplete="current-password" />
          <Checkbox label="קראתי ואני מאשר את התנאים" />
        </Card>
      </div>

      <div className="flex flex-wrap gap-6">
        <div className="flex items-center gap-3 rounded-card bg-bg p-4">
          <OrMark />
          <span className="text-small text-muted">הסימן בכותרת, על העמוד</span>
        </div>
        <div className="flex items-center gap-3 rounded-card border border-line bg-surface p-4">
          <OrMark />
          <span className="text-small text-muted">הסימן על כרטיס</span>
        </div>
      </div>
    </GallerySection>
  );
};
