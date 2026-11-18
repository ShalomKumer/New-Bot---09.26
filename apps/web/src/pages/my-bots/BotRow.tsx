import { EXCHANGE_NAMES } from '@app/shared';
import { Alert } from '../../components/ui/Alert.js';
import { Button } from '../../components/ui/Button.js';
import { Input } from '../../components/ui/Input.js';
import { Switch } from '../../components/ui/Switch.js';
import { TextButton } from '../../components/ui/TextButton.js';
import { BOT_STATE_WORDS } from '../../lib/bots/botWords.js';
import { ReplaceKeyForm } from './ReplaceKeyForm.js';
import {
  UNKNOWN_STRATEGY_NAME,
  DELETE_NOTE,
  KEY_REPLACED_NOTE,
  MANAGE_YOURSELF,
} from './botNotes.js';
import { useBotRow, type BotRowProps } from './useBotRow.js';

/** Both "the strategy was switched off" and "the system disabled it" are problems: same tone. */
const PROBLEM_BADGE = 'shrink-0 rounded-full bg-down/10 px-2.5 py-1 text-xs font-medium text-ink';

/**
 * One bot's card: its strategy, its state, and the buttons to switch it, rename its sub-account,
 * replace its key, move it to another account or delete it.
 */
export const BotRow = (props: BotRowProps) => {
  const {
    connection,
    onToggleStatus,
    onDelete,
    navigate,
    announce,
    nameId,
    noteId,
    offNoteId,
    deleteNoteId,
    manageId,
    confirming,
    setConfirming,
    confirmingOff,
    setConfirmingOff,
    busy,
    error,
    account,
    renaming,
    setRenaming,
    labelValue,
    setLabelValue,
    labelError,
    setLabelError,
    saving,
    renameTrigger,
    replacingKey,
    setReplacingKey,
    keyReplaced,
    replaceTrigger,
    editing,
    switchRef,
    deleteTrigger,
    strategy,
    strategyOff,
    connectivityLost,
    isOn,
    heldNote,
    infoNote,
    runAction,
    startRename,
    startReplaceKey,
    handleReplaceKey,
    handleRename,
  } = useBotRow(props);

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <div className="flex items-start justify-between gap-4">
        <div className={renaming ? 'flex flex-1 flex-col gap-3' : undefined}>
          <p id={nameId} className="font-medium">
            {strategy?.name ?? UNKNOWN_STRATEGY_NAME}
          </p>
          {renaming ? (
            <Input
              label="שם חדש לתת-החשבון"
              name={`label-${connection.id}`}
              value={labelValue}
              onChange={(event) => {
                setLabelValue(event.target.value);
                setLabelError(undefined);
              }}
              error={labelError}
              readOnly={saving}
              onKeyDown={(event) => {
                if (event.key !== 'Escape' || saving) return;
                event.preventDefault();
                setRenaming(false);
              }}
              autoFocus
            />
          ) : (
            <p className="text-sm text-ink-muted">
              {EXCHANGE_NAMES[account.exchange]} · {account.label}
            </p>
          )}
        </div>
        {strategyOff ? (
          <span className={PROBLEM_BADGE}>{BOT_STATE_WORDS['strategy-off']}</span>
        ) : connectivityLost ? (
          <span className={PROBLEM_BADGE}>{BOT_STATE_WORDS['no-link']}</span>
        ) : connection.status === 'disabled' ? (
          <span className={PROBLEM_BADGE}>{BOT_STATE_WORDS.disabled}</span>
        ) : null}
      </div>

      {connection.status === 'disabled' && connection.disabledReason !== undefined && (
        <p className="text-sm text-ink-muted">{connection.disabledReason}</p>
      )}

      {error !== null && <Alert tone="error">{error}</Alert>}

      {/* Always in the page, so the text added to it is announced. Empty, it takes no room: the
          negative margin cancels the card's gap above it. */}
      <div aria-live="polite" aria-atomic="true" className="empty:-mt-3">
        {keyReplaced && (
          <Alert tone="success" silent>
            {KEY_REPLACED_NOTE}
          </Alert>
        )}
      </div>

      {(heldNote ?? infoNote) !== null && (
        <p id={noteId} className="text-sm text-ink-muted">
          {heldNote ?? infoNote}
        </p>
      )}

      {!isOn && <p className="text-sm font-medium">{MANAGE_YOURSELF}</p>}

      {renaming && (
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            onClick={handleRename}
            loading={saving}
            className="h-9 px-4 text-sm"
          >
            שמירה
          </Button>
          <Button
            variant="secondary"
            disabled={saving}
            onClick={() => setRenaming(false)}
            className="h-9 px-4 text-sm"
          >
            ביטול
          </Button>
        </div>
      )}

      {replacingKey && (
        <ReplaceKeyForm
          accountLabel={account.label}
          onReplace={handleReplaceKey}
          onCancel={() => setReplacingKey(false)}
        />
      )}

      {confirmingOff && (
        <div className="flex flex-col gap-3 rounded-xl bg-surface-secondary p-3">
          <p id={offNoteId} className="text-sm">
            לכבות את הבוט? {MANAGE_YOURSELF}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              loading={busy}
              aria-describedby={offNoteId}
              onClick={() =>
                runAction(async () => {
                  await onToggleStatus(connection.id, 'paused');
                  setConfirmingOff(false);
                  announce('הבוט כובה');
                })
              }
              className="h-9 px-4 text-sm"
            >
              כן, לכבות
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              aria-describedby={offNoteId}
              onClick={() => setConfirmingOff(false)}
              autoFocus
              className="h-9 px-4 text-sm"
            >
              ביטול
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        {connection.status !== 'disabled' ? (
          <div className="-ms-1 flex items-center gap-2">
            <Switch
              ref={switchRef}
              aria-labelledby={nameId}
              {...(heldNote !== null ? { 'aria-describedby': noteId } : {})}
              checked={isOn}
              blocked={heldNote !== null || confirming || confirmingOff || editing}
              busy={busy && !confirming && !confirmingOff && !editing}
              onCheckedChange={(next) => {
                // Turning a bot off leaves any open position unmanaged: say so first.
                if (!next) {
                  setConfirmingOff(true);
                  return;
                }
                void runAction(async () => {
                  await onToggleStatus(connection.id, 'active');
                  announce('הבוט הופעל');
                });
              }}
            />
            <span className="text-sm">{isOn ? 'פעיל' : 'לא פעיל'}</span>
          </div>
        ) : (
          <span />
        )}

        <div className="flex flex-wrap items-center gap-2">
          {confirming ? (
            <>
              <span id={deleteNoteId} className="text-sm text-ink-muted">
                {DELETE_NOTE}
              </span>
              <span id={manageId} className="w-full text-sm font-medium">
                {MANAGE_YOURSELF}
              </span>
              <Button
                variant="secondary"
                loading={busy}
                aria-describedby={`${deleteNoteId} ${manageId}`}
                onClick={() =>
                  runAction(async () => {
                    await onDelete(connection.id);
                    announce('הבוט נמחק');
                  })
                }
                className="h-9 px-4 text-sm"
              >
                כן, למחוק
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                aria-describedby={`${deleteNoteId} ${manageId}`}
                onClick={() => setConfirming(false)}
                autoFocus
                className="h-9 px-4 text-sm"
              >
                ביטול
              </Button>
            </>
          ) : editing ? null : (
            <>
              {/* Every card has these four: the strategy's name says which bot they act on. */}
              <TextButton ref={renameTrigger} aria-describedby={nameId} onClick={startRename}>
                שינוי שם התת-חשבון
              </TextButton>
              <TextButton ref={replaceTrigger} aria-describedby={nameId} onClick={startReplaceKey}>
                החלפת מפתח
              </TextButton>
              {/* A page of its own: a different account takes the guide, a key and a confirmation. */}
              <TextButton
                aria-describedby={nameId}
                onClick={() => navigate(`/bots/${connection.id}/switch-account`)}
              >
                החלפת חשבון מסחר
              </TextButton>
              <TextButton
                ref={deleteTrigger}
                tone="danger"
                aria-describedby={nameId}
                onClick={() => setConfirming(true)}
              >
                מחיקה
              </TextButton>
            </>
          )}
        </div>
      </div>
    </li>
  );
};
