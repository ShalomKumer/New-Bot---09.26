import { useState } from 'react';
import { StepTimeline } from '../../flow/StepTimeline.js';
import { PairChips } from '../../trading/PairChips.js';
import { StrategyTile } from '../../trading/StrategyTile.js';
import { Button } from '../../ui/buttons/Button.js';
import { ConfirmDialog } from '../../ui/dialog/ConfirmDialog.js';
import { GallerySection } from '../GallerySection.js';

const STEPS = ['בחירת בורסה', 'פתיחת תת-חשבון', 'יצירת מפתח', 'חיבור המפתח'];
const LONG_FLOW = Array.from({ length: 11 }, (_, index) => `שלב ${index + 1} של המדריך`);

/**
 * What the trading pages are made of (docs/design/trading.md): the tile and the chips of a strategy, the line of dots that leads a flow
 * (and the bar it becomes when the guide is long), and the shared question in its two weights - a careful act (turning off, replacing)
 * is the thick outline, a deletion is the red button. Samples only; the dialogs are the browser's own, so the inert page behind them, Tab
 * staying inside and Escape are seen here.
 */
export const TradingSection = () => {
  const [current, setCurrent] = useState(1);
  const [longCurrent, setLongCurrent] = useState(4);
  const [asking, setAsking] = useState<'careful' | 'danger' | null>(null);

  return (
    <GallerySection
      title="דפי המסחר"
      note="האריח והצ'יפים של אסטרטגיה, קו הנקודות של הדרך (ושורת הבחירה כשהמדריך ארוך), והשאלה המשותפת בשני משקלים: פעולה זהירה היא מתאר עבה, מחיקה היא הכפתור האדום."
    >
      <div className="flex items-center gap-3.5">
        <StrategyTile />
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className="text-field font-semibold">ETH סווינג</p>
          <PairChips
            symbol="ETHUSDT"
            timeframe="4h"
            exchanges={['binance']}
            label="פרטי האסטרטגיה לדוגמה"
          />
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <h3 className="text-lead font-semibold">קו נקודות</h3>
        <StepTimeline
          label="שלבי הדרך לדוגמה"
          steps={STEPS}
          current={current}
          onJump={setCurrent}
          isLocked={(index) => index === 3 && current < 2}
        />
        <h3 className="text-lead font-semibold">מדריך ארוך: שורה שנפתחת</h3>
        <StepTimeline
          label="שלבי מדריך ארוך לדוגמה"
          steps={LONG_FLOW}
          current={longCurrent}
          onJump={setLongCurrent}
        />
      </div>

      <div className="flex flex-wrap gap-3">
        <Button variant="outline" onClick={() => setAsking('careful')}>
          השאלה הזהירה
        </Button>
        <Button variant="outline" onClick={() => setAsking('danger')}>
          שאלת המחיקה
        </Button>
        <ConfirmDialog
          open={asking === 'careful'}
          title="להשבית את הבוט ETH סווינג?"
          tone="careful"
          confirmLabel="השבתת הבוט"
          consequence="האתר אינו סוגר פוזיציות פתוחות בבורסה."
          onConfirm={() => setAsking(null)}
          onCancel={() => setAsking(null)}
        >
          <p>הבוט יפסיק לבצע עבורכם עסקאות עד שתפעילו אותו שוב.</p>
        </ConfirmDialog>
        <ConfirmDialog
          open={asking === 'danger'}
          title="למחוק את הבוט ETH סווינג?"
          confirmLabel="מחיקת הבוט"
          consequence="האתר אינו סוגר פוזיציות פתוחות בבורסה."
          onConfirm={() => setAsking(null)}
          onCancel={() => setAsking(null)}
        >
          <p>הבוט והמפתח שלו יימחקו מהאתר.</p>
        </ConfirmDialog>
      </div>
    </GallerySection>
  );
};
