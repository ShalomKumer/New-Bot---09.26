import type { BotStatus } from '@app/shared';

export const BOT_STATUS_LABELS: Readonly<Record<BotStatus, string>> = {
  draft: 'טיוטה',
  active: 'פעיל',
  paused: 'מושהה',
  retired: 'הוצא משימוש',
};

export const BOT_STATUS_TONES: Readonly<Record<BotStatus, string>> = {
  draft: 'bg-surface-secondary text-ink-muted',
  active: 'bg-up/10 text-ink',
  paused: 'bg-accent/10 text-ink',
  retired: 'bg-down/10 text-ink',
};
