import type { BotStatus } from '@app/shared';

/** How the admin sees a strategy's state. Users only ever meet active strategies. */
export const BOT_STATUS_LABELS: Readonly<Record<BotStatus, string>> = {
  draft: 'טיוטה',
  active: 'פעילה',
  paused: 'לא פעילה',
  retired: 'הוצאה משימוש',
};

export const BOT_STATUS_TONES: Readonly<Record<BotStatus, string>> = {
  draft: 'bg-surface-secondary text-ink-muted',
  active: 'bg-up/10 text-ink',
  paused: 'bg-accent/10 text-ink',
  retired: 'bg-down/10 text-ink',
};

export const BOT_STATUS_NOTES: Readonly<Record<BotStatus, string>> = {
  draft: 'טיוטה: לא מוצגת למשתמשים עד שתפורסם.',
  active: 'פעילה: מוצגת למשתמשים, ואפשר להתחיל לסחור בה.',
  paused: 'לא פעילה: מוסתרת מהמשתמשים, והבוטים שלהם עליה לא סוחרים.',
  retired: 'הוצאה משימוש: סופית, ולא ניתן להזיז אותה שוב.',
};
