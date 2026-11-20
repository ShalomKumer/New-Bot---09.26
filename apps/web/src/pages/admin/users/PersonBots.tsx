import type { AdminUserDetail } from '../../../api/adminUsersClient.js';
import { SectionCard } from '../../../dna/admin/SectionCard.js';
import { PlayerPauseIcon, PowerIcon } from '../../../dna/icons/icons.js';
import { Flag } from '../../../dna/ui/feedback/Flag.js';
import { Moment } from '../../../dna/ui/Moment.js';
import { botStatusLabel, exchangeLabel, pauseReasonLabel } from './display.js';

type Bot = AdminUserDetail['bots'][number];

/** A bot's state as a flag: running is in order, paused and disabled are quiet facts with their own icon (never a colour alone). */
const StatusFlag = ({ status }: { readonly status: Bot['status'] }) => (
  <Flag
    kind={status === 'active' ? 'ok' : 'quiet'}
    icon={
      status === 'paused' ? <PlayerPauseIcon /> : status === 'disabled' ? <PowerIcon /> : undefined
    }
  >
    {botStatusLabel(status)}
  </Flag>
);

/**
 * The bots of one person, without their keys. It comes before the consents (docs/design/admin.md, round 2): "why does my bot not work"
 * is what the operator is asked most, and the consents are evidence that is looked for rarely.
 */
export const PersonBots = ({
  bots,
  botCount,
  truncated,
}: {
  readonly bots: AdminUserDetail['bots'];
  readonly botCount: number;
  readonly truncated: boolean;
}) => (
  <SectionCard title="בוטים">
    {bots.length === 0 ? (
      <p className="text-muted">אין בוטים.</p>
    ) : (
      <>
        {truncated && (
          <p className="text-small text-muted">
            מוצגים {bots.length} הבוטים האחרונים, מתוך {botCount}.
          </p>
        )}
        <ul role="list" className="divide-y divide-line">
          {bots.map((bot) => (
            <li key={bot.id} className="flex flex-col gap-1.5 py-3.5 first:pt-0 last:pb-0">
              <p className="font-medium">{bot.strategyName ?? 'אסטרטגיה לא ידועה'}</p>
              <p className="text-small text-muted">
                <bdi>{exchangeLabel(bot.exchange)}</bdi> · <bdi>{bot.accountLabel}</bdi>
              </p>
              <ul role="list" className="flex flex-wrap gap-2">
                <li>
                  <StatusFlag status={bot.status} />
                </li>
                {bot.pauseReason !== null && (
                  <li>
                    <Flag kind="notice">{pauseReasonLabel(bot.pauseReason)}</Flag>
                  </li>
                )}
                {!bot.accountUsable && (
                  <li>
                    <Flag kind="problem">אין קישוריות</Flag>
                  </li>
                )}
              </ul>
              <p className="text-small text-muted">
                נוצר <Moment iso={bot.createdAt} /> ·{' '}
                {bot.lastTradeAt === null ? (
                  'עוד לא סחר'
                ) : (
                  <>
                    עסקה אחרונה <Moment iso={bot.lastTradeAt} />
                  </>
                )}
              </p>
            </li>
          ))}
        </ul>
      </>
    )}
  </SectionCard>
);
