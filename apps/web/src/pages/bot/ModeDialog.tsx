import { Link } from 'react-router';
import type { ConnectionMode } from '@app/shared';
import type { Connection } from '../../api/botsClient.js';
import { TwoFactorCodeInput } from '../../dna/form/TwoFactorCodeInput.js';
import { inlineLinkClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { ConfirmDialog } from '../../dna/ui/dialog/ConfirmDialog.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { Input } from '../../dna/ui/fields/Input.js';
import {
  MODE_DIALOG_BODY,
  MODE_DIALOG_CONFIRM,
  MODE_DIALOG_CONSEQUENCE,
  MODE_NEEDS_PASSWORD,
  modeDialogTitle,
} from '../../lib/bots/modeWords.js';
import { useModeDialog } from './useModeDialog.js';

export interface ModeDialogProps {
  readonly open: boolean;
  /** The mode the dialog changes the bot to. */
  readonly to: ConnectionMode;
  readonly connectionId: string;
  readonly botName: string;
  readonly onClose: () => void;
  readonly onChanged: (connection: Connection) => void;
  readonly onStale: (words: string) => void;
}

/**
 * The one dialog that changes how a bot trades, for both ways (docs/design/data-pages.md, "The dialog that changes the mode"): the title
 * names the act, "ביטול" has the focus first, the consequence is in the serious zone's mark, and both confirming buttons are the thick
 * outline (a reversible change of a setting is not a guided flow, rule 9). To manual it is one press. To automatic it asks for the
 * password - and the code of two-factor when the account has it - in a form the confirming button submits, so Enter does the same as the
 * button and never cancels; a Google-only account is told to add a password first.
 */
export const ModeDialog = ({
  open,
  to,
  connectionId,
  botName,
  onClose,
  onChanged,
  onStale,
}: ModeDialogProps) => {
  const {
    formId,
    formRef,
    currentPassword,
    twoFactorCode,
    backup,
    errors,
    formError,
    needsPassword,
    needsCode,
    submitting,
    typed,
    changeBackup,
    submit,
    reset,
  } = useModeDialog({ to, connectionId, onChanged, onStale });

  return (
    <ConfirmDialog
      open={open}
      title={modeDialogTitle(to, botName)}
      tone="careful"
      confirmLabel={MODE_DIALOG_CONFIRM[to]}
      consequence={MODE_DIALOG_CONSEQUENCE[to]}
      confirming={submitting}
      onConfirm={() => void submit()}
      onCancel={() => {
        reset();
        onClose();
      }}
      {...(to === 'auto' ? { formId: formId } : {})}
    >
      <p>{MODE_DIALOG_BODY[to]}</p>
      {to === 'auto' && (
        <form
          id={formId}
          ref={formRef}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
          className="flex flex-col gap-(--sp-field)"
        >
          <Input
            label="סיסמה נוכחית"
            type="password"
            name="currentPassword"
            autoComplete="current-password"
            value={currentPassword}
            onChange={typed('currentPassword')}
            error={errors.currentPassword}
            readOnly={submitting}
          />
          {needsCode && (
            <TwoFactorCodeInput
              value={twoFactorCode}
              onChange={typed('twoFactorCode')}
              error={errors.twoFactorCode}
              backup={backup}
              onBackupChange={changeBackup}
              readOnly={submitting}
            />
          )}
        </form>
      )}
      {formError !== null && (
        <Alert tone="error">
          <p>{formError}</p>
          {needsPassword && (
            <p>
              {MODE_NEEDS_PASSWORD}{' '}
              <Link to="/account/add-password" className={inlineLinkClassName}>
                הוספת סיסמה לחשבון
              </Link>
            </p>
          )}
        </Alert>
      )}
    </ConfirmDialog>
  );
};
