import { useEffect, useRef } from 'react';
import { AlertMessageBox } from '../../dna/trading/AlertMessageBox.js';
import { SecretBox } from '../../dna/trading/SecretBox.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { TextButton } from '../../dna/ui/buttons/TextButton.js';
import { ConfirmDialog } from '../../dna/ui/dialog/ConfirmDialog.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { Input } from '../../dna/ui/fields/Input.js';
import { Textarea } from '../../dna/ui/fields/Textarea.js';
import { Card } from '../../dna/ui/surfaces/Card.js';
import { TimeframeField } from '../../trading/timeframes/TimeframeField.js';
import { BOT_STATUS_NOTES } from './statusDisplay.js';
import {
  DELETE_BODY,
  DELETE_CONFIRM,
  PANEL_DELETE,
  PANEL_DETAILS,
  ALERT_MESSAGE_HINT,
  ALERT_MESSAGE_SECRET_WARNING,
  ALERT_MESSAGE_TITLE,
  COPY_SUBJECT_MESSAGE,
  COPY_SUBJECT_SECRET,
  PANEL_SECRET,
  PANEL_STATUS,
  PANEL_TITLE,
  RETIRED_NOTE,
  ROTATE_BODY,
  ROTATE_BUTTON,
  ROTATE_CONFIRM,
  ROTATE_TITLE,
  SECRET_ONCE,
  SWITCH_OFF_BODY,
  SWITCH_OFF_CONFIRM,
  SWITCH_OFF_CONSEQUENCE,
  deleteTitle,
  statusActionLabel,
  switchOffTitle,
} from './panelContent.js';
import { StrategyStatusFlag } from './StrategyStatusFlag.js';
import { useStrategyAdminPanel, type StrategyAdminPanelProps } from './useStrategyAdminPanel.js';

/** A section of the panel: a line above it (but the first) and its own heading, which can take the focus when the section changes under the person. */
const SECTION = 'flex flex-col gap-3 border-t border-line pt-6';

/**
 * The operator's management panel on the page of one strategy (docs/design/trading.md, round 4): one clean card, no character, four
 * sections - the status, the details, the webhook secret and, on a draft, its deletion. No filled button in it (the orange is "להתחיל
 * לסחור" on the page): publish, switch on, save and rotate are outlines; red appears only on deleting the draft. Switching off,
 * rotating the secret and deleting a draft ask first, in the shared dialog; publishing and switching on are not asked. Hiding it from
 * a person who is not an operator is a convenience - the API's `requireRole('admin')` is the boundary.
 */
export const StrategyAdminPanel = (props: StrategyAdminPanelProps) => {
  const {
    bot,
    formRef,
    errors,
    formError,
    saving,
    statusError,
    changingStatus,
    confirmingSwitchOff,
    setConfirmingSwitchOff,
    closeSwitchOff,
    rotating,
    rotateError,
    rotatedSecret,
    confirmingRotate,
    setConfirmingRotate,
    closeRotate,
    deleting,
    deleteError,
    confirmingDelete,
    setConfirmingDelete,
    closeDelete,
    currentValues,
    nextStatuses,
    mutating,
    update,
    setTimeframe,
    handleSave,
    handleChangeStatus,
    handleDelete,
    handleRotateSecret,
  } = useStrategyAdminPanel(props);

  // The button that was pressed leaves when the state changes ("השבתה" becomes "הפעלה"), so the focus goes to the heading of the
  // section that changed (iron rule A3), and to the one-time notice when the new secret arrives. They run after the dialog's own
  // close (a child's effect runs first), so the page is not inert any more.
  const statusHeading = useRef<HTMLHeadingElement>(null);
  const lastStatus = useRef(bot.status);
  useEffect(() => {
    if (lastStatus.current !== bot.status) statusHeading.current?.focus();
    lastStatus.current = bot.status;
  }, [bot.status]);
  const secretNote = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (rotatedSecret !== null) secretNote.current?.focus();
  }, [rotatedSecret]);

  return (
    <Card as="section" aria-labelledby="admin-panel">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="admin-panel" className="text-section font-semibold">
          {PANEL_TITLE}
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <bdi dir="ltr" className="text-small text-muted">
            {bot.key}
          </bdi>
          <StrategyStatusFlag status={bot.status} />
        </div>
      </div>

      <section aria-labelledby="panel-status" className="flex flex-col gap-3">
        <h3
          id="panel-status"
          ref={statusHeading}
          tabIndex={-1}
          className="text-field font-semibold outline-none"
        >
          {PANEL_STATUS}
        </h3>
        <p className="text-small text-muted">{BOT_STATUS_NOTES[bot.status]}</p>
        {statusError !== null && !confirmingSwitchOff && <Alert tone="error">{statusError}</Alert>}
        {nextStatuses.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            {nextStatuses.map((next) => (
              <Button
                key={next}
                variant="outline"
                loading={next !== 'paused' && changingStatus}
                disabled={mutating}
                onClick={() =>
                  next === 'paused' ? setConfirmingSwitchOff(true) : handleChangeStatus(next)
                }
              >
                {statusActionLabel(bot.status, next)}
              </Button>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="panel-details" className={SECTION}>
        <h3 id="panel-details" className="text-field font-semibold">
          {PANEL_DETAILS}
        </h3>
        {bot.status === 'retired' ? (
          <p className="text-small text-muted">{RETIRED_NOTE}</p>
        ) : (
          <form
            ref={formRef}
            noValidate
            onSubmit={handleSave}
            className="flex flex-col gap-(--sp-field)"
          >
            {formError !== null && <Alert tone="error">{formError}</Alert>}
            <Input
              label="שם"
              name="name"
              value={currentValues.name}
              onChange={update('name')}
              error={errors.name}
              readOnly={saving}
            />
            <Input
              label="סימבול"
              name="symbol"
              dir="ltr"
              value={currentValues.symbol}
              onChange={update('symbol')}
              error={errors.symbol}
              readOnly={saving}
            />
            <TimeframeField
              value={currentValues.timeframe}
              onChange={setTimeframe}
              error={errors.timeframe}
              locked={saving}
              editorHeading={4}
              keepsUnlisted
            />
            <Input
              label="תיאור קצר"
              name="shortDescription"
              value={currentValues.shortDescription}
              onChange={update('shortDescription')}
              error={errors.shortDescription}
              readOnly={saving}
            />
            <Textarea
              label="תיאור מלא"
              name="description"
              value={currentValues.description}
              onChange={update('description')}
              error={errors.description}
              readOnly={saving}
            />
            <Button
              type="submit"
              variant="outline"
              loading={saving}
              disabled={mutating}
              className="self-start"
            >
              שמירה
            </Button>
          </form>
        )}
      </section>

      <section aria-labelledby="panel-secret" className={SECTION}>
        <h3 id="panel-secret" className="text-field font-semibold">
          {PANEL_SECRET}
        </h3>
        {rotateError !== null && !confirmingRotate && <Alert tone="error">{rotateError}</Alert>}
        {rotatedSecret !== null && (
          <div className="flex flex-col gap-2">
            <p ref={secretNote} tabIndex={-1} className="text-small font-medium outline-none">
              {SECRET_ONCE}
            </p>
            <SecretBox secret={rotatedSecret} copySubject={COPY_SUBJECT_SECRET} />
            <p className="mt-2 text-small font-medium">{ALERT_MESSAGE_TITLE}</p>
            <p className="text-small">{ALERT_MESSAGE_HINT}</p>
            <AlertMessageBox
              strategyKey={bot.key}
              secret={rotatedSecret}
              copySubject={COPY_SUBJECT_MESSAGE}
            />
            <p className="text-small">{ALERT_MESSAGE_SECRET_WARNING}</p>
          </div>
        )}
        <Button
          variant="outline"
          disabled={mutating || rotating}
          onClick={() => setConfirmingRotate(true)}
          className="self-start"
        >
          {ROTATE_BUTTON}
        </Button>
      </section>

      {bot.status === 'draft' && (
        <section aria-labelledby="panel-delete" className={SECTION}>
          <h3 id="panel-delete" className="text-field font-semibold">
            {PANEL_DELETE}
          </h3>
          {deleteError !== null && !confirmingDelete && <Alert tone="error">{deleteError}</Alert>}
          <TextButton
            tone="danger"
            aria-disabled={mutating || undefined}
            onClick={() => setConfirmingDelete(true)}
            className="-ms-2.5 self-start"
          >
            {DELETE_CONFIRM}
          </TextButton>
        </section>
      )}

      <ConfirmDialog
        open={confirmingSwitchOff}
        title={switchOffTitle(bot.name)}
        tone="careful"
        confirmLabel={SWITCH_OFF_CONFIRM}
        consequence={SWITCH_OFF_CONSEQUENCE}
        confirming={changingStatus}
        onConfirm={() => handleChangeStatus('paused')}
        onCancel={closeSwitchOff}
      >
        <p>{SWITCH_OFF_BODY}</p>
        {statusError !== null && <Alert tone="error">{statusError}</Alert>}
      </ConfirmDialog>
      <ConfirmDialog
        open={confirmingRotate}
        title={ROTATE_TITLE}
        tone="careful"
        confirmLabel={ROTATE_CONFIRM}
        confirming={rotating}
        onConfirm={handleRotateSecret}
        onCancel={closeRotate}
      >
        <p>{ROTATE_BODY}</p>
        {rotateError !== null && <Alert tone="error">{rotateError}</Alert>}
      </ConfirmDialog>
      <ConfirmDialog
        open={confirmingDelete}
        title={deleteTitle(bot.name)}
        confirmLabel={DELETE_CONFIRM}
        confirming={deleting}
        onConfirm={handleDelete}
        onCancel={closeDelete}
      >
        <p>{DELETE_BODY}</p>
        {deleteError !== null && <Alert tone="error">{deleteError}</Alert>}
      </ConfirmDialog>
    </Card>
  );
};
