import type { BotStatus } from '@app/shared';
import { Alert } from '../../components/ui/Alert.js';
import { Button } from '../../components/ui/Button.js';
import { CopyButton } from '../../components/ui/CopyButton.js';
import { Input } from '../../components/ui/Input.js';
import { Textarea } from '../../components/ui/Textarea.js';
import { TextButton } from '../../components/ui/TextButton.js';
import { BOT_STATUS_LABELS, BOT_STATUS_NOTES, BOT_STATUS_TONES } from './statusDisplay.js';
import { useStrategyAdminPanel, type StrategyAdminPanelProps } from './useStrategyAdminPanel.js';

/** The admin only ever publishes, switches off, or switches back on - retiring stays an API-only act. */
const actionLabel = (from: BotStatus, to: BotStatus): string =>
  to === 'paused' ? 'השבתה' : from === 'draft' ? 'פרסום' : 'הפעלה';

/**
 * The admin's controls, shown on the strategy's own page: publish / switch off / switch on, edit
 * the details, replace the webhook secret. Hiding this from non-admins is only a convenience -
 * the API's `requireRole('admin')` is the real boundary.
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
    rotating,
    rotateError,
    rotatedSecret,
    confirmingRotate,
    setConfirmingRotate,
    deleting,
    deleteError,
    confirmingDelete,
    setConfirmingDelete,
    currentValues,
    nextStatuses,
    mutating,
    update,
    handleSave,
    handleChangeStatus,
    handleDelete,
    handleRotateSecret,
  } = useStrategyAdminPanel(props);

  return (
    <>
      <div className="flex items-center justify-between gap-4 border-t border-line pt-6">
        <h2 className="text-lg font-semibold tracking-tight">ניהול</h2>
        <div className="flex items-center gap-3">
          <p dir="ltr" className="text-sm text-ink-muted">
            {bot.key}
          </p>
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${BOT_STATUS_TONES[bot.status]}`}
          >
            {BOT_STATUS_LABELS[bot.status]}
          </span>
        </div>
      </div>

      <section className="flex flex-col gap-3">
        <h3 className="font-semibold tracking-tight">סטטוס</h3>
        <p className="text-sm text-ink-muted">{BOT_STATUS_NOTES[bot.status]}</p>

        {statusError !== null && <Alert tone="error">{statusError}</Alert>}

        {nextStatuses.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {nextStatuses.map((next) =>
              next === 'paused' ? (
                <div key={next} className="flex flex-wrap items-center gap-2">
                  {confirmingSwitchOff ? (
                    <>
                      <span className="text-sm text-ink-muted">
                        להשבית? הבוטים של כל המשתמשים על האסטרטגיה יופסקו אוטומטית והם יקבלו על כך
                        מייל. כשתחזירו אותה לפעילות הבוטים יישארו כבויים, ורק המשתמשים יוכלו להפעיל
                        אותם.
                      </span>
                      <Button
                        variant="secondary"
                        loading={changingStatus}
                        disabled={mutating}
                        onClick={() => handleChangeStatus(next)}
                        className="h-9 px-4 text-sm"
                      >
                        כן, להשבית
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={changingStatus}
                        onClick={() => setConfirmingSwitchOff(false)}
                        autoFocus
                        className="h-9 px-4 text-sm"
                      >
                        ביטול
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="secondary"
                      disabled={mutating}
                      onClick={() => setConfirmingSwitchOff(true)}
                      className="h-9 px-4 text-sm"
                    >
                      {actionLabel(bot.status, next)}
                    </Button>
                  )}
                </div>
              ) : (
                <Button
                  key={next}
                  variant="secondary"
                  loading={changingStatus}
                  disabled={mutating}
                  onClick={() => handleChangeStatus(next)}
                  className="h-9 px-4 text-sm"
                >
                  {actionLabel(bot.status, next)}
                </Button>
              ),
            )}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-4 border-t border-line pt-6">
        <h3 className="font-semibold tracking-tight">עריכת פרטים</h3>

        {bot.status === 'retired' ? (
          <p className="text-sm text-ink-muted">אסטרטגיה שהוצאה משימוש אינה ניתנת לעריכה.</p>
        ) : (
          <form ref={formRef} noValidate onSubmit={handleSave} className="flex flex-col gap-5">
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
            <Input
              label="טווח זמן"
              name="timeframe"
              dir="ltr"
              value={currentValues.timeframe}
              onChange={update('timeframe')}
              error={errors.timeframe}
              readOnly={saving}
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
            <Input
              label="קישור לתמונה"
              name="imageUrl"
              dir="ltr"
              value={currentValues.imageUrl}
              onChange={update('imageUrl')}
              error={errors.imageUrl}
              readOnly={saving}
            />

            <Button type="submit" loading={saving} disabled={mutating} className="mt-1 w-full">
              שמירה
            </Button>
          </form>
        )}
      </section>

      <section className="flex flex-col gap-3 border-t border-line pt-6">
        <h3 className="font-semibold tracking-tight">סוד ה-webhook</h3>

        {rotateError !== null && <Alert tone="error">{rotateError}</Alert>}

        {rotatedSecret !== null ? (
          <div className="flex flex-col gap-1.5">
            <p className="text-sm text-down">
              מוצג פעם אחת בלבד ולא ניתן לשחזר אותו - שמרו אותו עכשיו.
            </p>
            <div className="flex items-center gap-2">
              <code
                dir="ltr"
                className="min-w-0 flex-1 select-all break-all rounded-xl border border-line bg-surface-secondary px-4 py-2.5 text-sm"
              >
                {rotatedSecret}
              </code>
              <CopyButton value={rotatedSecret} />
            </div>
          </div>
        ) : confirmingRotate ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-ink-muted">הסוד הקודם יפסיק לעבוד מיד. להחליף?</span>
            <Button
              variant="secondary"
              loading={rotating}
              onClick={handleRotateSecret}
              className="h-9 px-4 text-sm"
            >
              כן, להחליף
            </Button>
            <Button
              variant="secondary"
              disabled={rotating}
              onClick={() => setConfirmingRotate(false)}
              autoFocus
              className="h-9 px-4 text-sm"
            >
              ביטול
            </Button>
          </div>
        ) : (
          <Button
            variant="secondary"
            onClick={() => setConfirmingRotate(true)}
            className="self-start"
          >
            החלפת הסוד
          </Button>
        )}
      </section>

      {bot.status === 'draft' && (
        <section className="flex flex-col gap-3 border-t border-line pt-6">
          <h3 className="font-semibold tracking-tight">מחיקת טיוטה</h3>

          {deleteError !== null && <Alert tone="error">{deleteError}</Alert>}

          {confirmingDelete ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-ink-muted">
                למחוק את הטיוטה לצמיתות? המזהה שלה ישתחרר.
              </span>
              <Button
                variant="secondary"
                loading={deleting}
                onClick={handleDelete}
                className="h-9 px-4 text-sm"
              >
                כן, למחוק
              </Button>
              <Button
                variant="secondary"
                disabled={deleting}
                onClick={() => setConfirmingDelete(false)}
                autoFocus
                className="h-9 px-4 text-sm"
              >
                ביטול
              </Button>
            </div>
          ) : (
            <TextButton
              tone="danger"
              disabled={mutating}
              onClick={() => setConfirmingDelete(true)}
              className="-ms-3 self-start"
            >
              מחיקת הטיוטה
            </TextButton>
          )}
        </section>
      )}
    </>
  );
};
