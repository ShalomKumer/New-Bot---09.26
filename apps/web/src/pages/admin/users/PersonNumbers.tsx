import type { AdminUserDetail } from '../../../api/adminUsersClient.js';
import { RecordNote } from '../../../dna/admin/RecordNote.js';
import { SectionCard } from '../../../dna/admin/SectionCard.js';
import { LoadingState } from '../../../dna/system/LoadingState.js';
import { Button } from '../../../dna/ui/buttons/Button.js';
import { Alert } from '../../../dna/ui/feedback/Alert.js';
import {
  OPERATOR_NUMBERS_AS_OF,
  OPERATOR_NUMBERS_LOADED,
  OPERATOR_NUMBERS_NO_BOTS,
  OPERATOR_NUMBERS_NOTE,
  OPERATOR_NUMBERS_REGION,
  OPERATOR_NUMBERS_RELOAD,
  OPERATOR_NUMBERS_SHOW,
  OPERATOR_NUMBERS_TITLE,
  OPERATOR_TOTALS_NOTE,
} from '../../../lib/bot-numbers/operatorWords.js';
import { NetworkNumbers } from '../../../trading/numbers/NetworkNumbers.js';
import { PersonBotNumbers } from './PersonBotNumbers.js';
import { usePersonNumbers } from './usePersonNumbers.js';

/**
 * The operator's window on the numbers of one person's bots (docs/admin.md): the same cards the person sees, bot by bot, and the totals by
 * network when there is more than one bot. It asks for nothing until the button is pressed, because every look is written to the security log
 * before it is answered. The button stays where it is while the answer comes (it is `aria-disabled`, never removed), so the focus is never
 * lost, and the answer is announced to a screen reader without being read out whole.
 */
export const PersonNumbers = ({
  userId,
  bots,
}: {
  readonly userId: string;
  readonly bots: AdminUserDetail['bots'];
}) => {
  const { load, answered, show } = usePersonNumbers(userId);

  return (
    <SectionCard title={OPERATOR_NUMBERS_TITLE}>
      <RecordNote>{OPERATOR_NUMBERS_NOTE}</RecordNote>
      <div>
        <Button variant="outline" onClick={show} loading={load.status === 'loading'}>
          {answered ? OPERATOR_NUMBERS_RELOAD : OPERATOR_NUMBERS_SHOW}
        </Button>
      </div>

      <p role="status" className="sr-only">
        {load.status === 'ready' ? OPERATOR_NUMBERS_LOADED : ''}
      </p>

      {load.status === 'loading' && <LoadingState onRefresh={show} />}

      {load.status === 'failed' && <Alert tone="error">{load.message}</Alert>}

      {load.status === 'ready' && (
        <div role="region" aria-label={OPERATOR_NUMBERS_REGION} className="flex flex-col gap-5">
          {load.numbers.bots.length === 0 ? (
            <p className="text-muted">{OPERATOR_NUMBERS_NO_BOTS}</p>
          ) : (
            <>
              {load.numbers.bots.length > 1 && load.numbers.totals.networks.length > 0 && (
                <>
                  <p className="text-small text-muted">{OPERATOR_TOTALS_NOTE}</p>
                  {load.numbers.totals.networks.map((totals) => (
                    <NetworkNumbers
                      key={totals.network}
                      totals={totals}
                      columns={2}
                      idPrefix="operator-numbers"
                    />
                  ))}
                </>
              )}
              {load.numbers.bots.map((entry) => (
                <PersonBotNumbers
                  key={entry.connectionId}
                  entry={entry}
                  bot={bots.find((bot) => bot.id === entry.connectionId)}
                />
              ))}
              <p className="text-small text-muted">{OPERATOR_NUMBERS_AS_OF}</p>
            </>
          )}
        </div>
      )}
    </SectionCard>
  );
};
