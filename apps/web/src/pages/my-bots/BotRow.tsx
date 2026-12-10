import { Link } from 'react-router';
import { useWaitingDecisions } from '../../contexts/WaitingDecisionsContext.js';
import { EXCHANGE_NAMES } from '@app/shared';
import { Num } from '../../dna/ui/Num.js';
import { Flag } from '../../dna/ui/feedback/Flag.js';
import { HELD_FLAG } from '../../lib/bots/heldOrderWords.js';
import { modeWordsOf } from '../../lib/bots/modeWords.js';
import { WAITING_FLAG } from '../../lib/bots/proposalWords.js';
import { TextButton } from '../../dna/ui/buttons/TextButton.js';
import { inlineLinkClassName, textActionClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { ConfirmDialog } from '../../dna/ui/dialog/ConfirmDialog.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { SeriousNote } from '../../dna/ui/feedback/SeriousNote.js';
import { Switch } from '../../dna/ui/fields/Switch.js';
import { Card } from '../../dna/ui/surfaces/Card.js';
import { BotStatePill } from '../../trading/BotStatePill.js';
import { NetworkFlag } from '../../trading/realMoney/NetworkFlag.js';
import { ReplaceKeyForm } from './ReplaceKeyForm.js';
import {
  DELETE_BODY,
  DELETE_CONFIRM,
  KEY_REPLACED_NOTE,
  MANAGE_YOURSELF,
  SWITCH_OFF_BODY,
  SWITCH_OFF_CONFIRM,
  SWITCH_LOCKED_BY_FORM,
  UNKNOWN_STRATEGY_NAME,
  deleteTitle,
  switchOffTitle,
} from './botNotes.js';
import { useBotRow, type BotRowProps } from './useBotRow.js';

/**
 * One bot's card (docs/design/trading.md, round 3): a clean straight card with no character and no sticker (a page of money). The name
 * and the state, the pair, the time frame, the exchange and the sub-account; the notes the bot needs, and the sentence about open
 * positions in the serious zone's mark whenever the bot is not running; at the bottom the switch with its word and three text actions.
 * Turning a bot off and deleting it ask in the shared dialog; replacing the key opens a form inside the card (a grey area), because it is
 * a form and not a confirmation, and the switch is held while it is open. The switch holds itself for the three reasons the bot has -
 * its strategy was switched off, the site cannot reach the account, a form or a question is open - and says why in words tied to it.
 */
export const BotRow = (props: BotRowProps) => {
  const {
    connection,
    onToggleStatus,
    onDelete,
    announce,
    nameId,
    noteId,
    confirming,
    openDelete,
    closeDelete,
    confirmingOff,
    setConfirmingOff,
    openOff,
    closeOff,
    busy,
    error,
    account,
    replacingKey,
    setReplacingKey,
    keyReplaced,
    replaceTrigger,
    editing,
    strategy,
    state,
    isOn,
    heldNote,
    infoNote,
    runAction,
    startReplaceKey,
    handleReplaceKey,
  } = useBotRow(props);

  const name = strategy?.name ?? UNKNOWN_STRATEGY_NAME;
  const { proposalBotIds, heldBotIds } = useWaitingDecisions();
  const proposalWaits = proposalBotIds.has(connection.id);
  const orderWaits = heldBotIds.has(connection.id);
  const blocked = heldNote !== null || confirming || confirmingOff || editing;
  // A blocked switch says why in words tied to it (`aria-describedby`): the note of the bot, or the form that is open.
  const reasonId = heldNote !== null || editing ? noteId : undefined;

  return (
    <li>
      <Card as="section" aria-labelledby={nameId} className="gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={nameId} className="text-field font-semibold">
              <Link to={`/bots/${connection.id}`} className={inlineLinkClassName}>
                {name}
              </Link>
            </h2>
            <p className="text-small text-muted">
              {strategy !== null && (
                <>
                  <Num>{strategy.symbol}</Num> · <Num>{strategy.timeframe}</Num> ·{' '}
                </>
              )}
              {EXCHANGE_NAMES[account.exchange]} · {account.label} · {modeWordsOf(connection.mode)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <BotStatePill state={state} />
            <NetworkFlag network={account.network} />
            {proposalWaits && <Flag kind="notice">{WAITING_FLAG}</Flag>}
            {orderWaits && <Flag kind="notice">{HELD_FLAG}</Flag>}
          </div>
        </div>

        {connection.status === 'disabled' && connection.disabledReason !== undefined && (
          <p className="text-small text-muted">{connection.disabledReason}</p>
        )}

        {error !== null && !confirming && !confirmingOff && <Alert tone="error">{error}</Alert>}

        {/* Always in the page, so the text added to it is announced. Empty, it takes no room: the negative margin cancels the card's gap above it. */}
        <div aria-live="polite" aria-atomic="true" className="empty:-mt-(--sp-stack)">
          {keyReplaced && (
            <Alert tone="success" silent>
              {KEY_REPLACED_NOTE}
            </Alert>
          )}
        </div>

        {(heldNote ?? infoNote) !== null && (
          <p id={heldNote !== null ? noteId : undefined} className="text-small text-muted">
            {heldNote ?? infoNote}
          </p>
        )}

        {!isOn && <SeriousNote>{MANAGE_YOURSELF}</SeriousNote>}

        {replacingKey && (
          <ReplaceKeyForm
            accountLabel={account.label}
            requireProof={account.network === 'mainnet'}
            onReplace={handleReplaceKey}
            onCancel={() => setReplacingKey(false)}
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          {connection.status !== 'disabled' ? (
            <div className="-ms-1 flex flex-wrap items-center gap-x-2">
              <Switch
                aria-labelledby={nameId}
                {...(reasonId !== undefined ? { 'aria-describedby': reasonId } : {})}
                checked={isOn}
                blocked={blocked}
                busy={busy && !confirming && !confirmingOff && !editing}
                onCheckedChange={(next) => {
                  // Turning a bot off leaves any open position unmanaged: say so first.
                  if (!next) {
                    openOff();
                    return;
                  }
                  void runAction(async () => {
                    await onToggleStatus(connection.id, 'active');
                    announce('הבוט הופעל');
                  });
                }}
              />
              <span className="text-label font-medium">{isOn ? 'פעיל' : 'לא פעיל'}</span>
              {editing && heldNote === null && (
                <span id={noteId} className="text-small text-muted">
                  {SWITCH_LOCKED_BY_FORM}
                </span>
              )}
            </div>
          ) : (
            <span />
          )}

          {!editing && (
            <div className="flex flex-wrap items-center gap-x-1">
              {/* Every card has these three: the strategy's name says which bot they act on. */}
              <TextButton ref={replaceTrigger} aria-describedby={nameId} onClick={startReplaceKey}>
                החלפת מפתח
              </TextButton>
              {/* A page of its own: a different account takes the guide, a key and a confirmation. */}
              <Link
                to={`/bots/${connection.id}/switch-account`}
                aria-describedby={nameId}
                className={textActionClassName('link')}
              >
                החלפת חשבון מסחר
              </Link>
              <TextButton
                tone="danger"
                aria-describedby={nameId}
                aria-disabled={busy || undefined}
                onClick={openDelete}
              >
                מחיקה
              </TextButton>
            </div>
          )}
        </div>

        <ConfirmDialog
          open={confirmingOff}
          title={switchOffTitle(name)}
          tone="careful"
          confirmLabel={SWITCH_OFF_CONFIRM}
          consequence={MANAGE_YOURSELF}
          confirming={busy}
          onConfirm={() =>
            runAction(async () => {
              await onToggleStatus(connection.id, 'paused');
              setConfirmingOff(false);
              announce('הבוט כובה');
            })
          }
          onCancel={closeOff}
        >
          <p>{SWITCH_OFF_BODY}</p>
          {error !== null && <Alert tone="error">{error}</Alert>}
        </ConfirmDialog>
        <ConfirmDialog
          open={confirming}
          title={deleteTitle(name)}
          confirmLabel={DELETE_CONFIRM}
          consequence={MANAGE_YOURSELF}
          confirming={busy}
          onConfirm={() =>
            runAction(async () => {
              await onDelete(connection.id);
              announce('הבוט נמחק');
            })
          }
          onCancel={closeDelete}
        >
          <p>{DELETE_BODY}</p>
          {error !== null && <Alert tone="error">{error}</Alert>}
        </ConfirmDialog>
      </Card>
    </li>
  );
};
