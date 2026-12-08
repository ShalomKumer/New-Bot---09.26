import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { BOT_STATUS_TRANSITIONS } from '@app/shared';
import type { BotStatus } from '@app/shared';
import type { AdminBot } from '../../api/botsClient.js';
import { invalidFieldsOf } from '../../api/fieldErrors.js';
import { describeError } from '../../api/messages.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useFocusFirstInvalid } from '../../hooks/useFocusFirstInvalid.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { symbolRefusalOf } from './symbolRefusal.js';
import {
  valuesOf,
  SERVER_FIELD_MESSAGES,
  validate,
  hasErrors,
  type EditField,
  type Values,
  type Errors,
} from './strategyAdminForm.js';

export interface StrategyAdminPanelProps {
  readonly bot: AdminBot;
  /** Called with the server's answer after a save or a status change. */
  readonly onBotChange: (bot: AdminBot) => void;
}

/**
 * The state and the acts of the admin's panel on a strategy: editing its details, switching it
 * on and off, replacing the webhook secret and deleting it, each with its own error.
 */
export const useStrategyAdminPanel = ({ bot, onBotChange }: StrategyAdminPanelProps) => {
  const client = useBotsClient();
  const navigate = useNavigate();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const { formRef, focusFirstInvalid } = useFocusFirstInvalid();

  const [values, setValues] = useState<Values | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [statusError, setStatusError] = useState<string | null>(null);
  const [changingStatus, setChangingStatus] = useState(false);
  const [confirmingSwitchOff, setConfirmingSwitchOff] = useState(false);

  const [rotating, setRotating] = useState(false);
  const [rotateError, setRotateError] = useState<string | null>(null);
  const [rotatedSecret, setRotatedSecret] = useState<string | null>(null);
  const [confirmingRotate, setConfirmingRotate] = useState(false);

  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const currentValues = values ?? valuesOf(bot);
  const nextStatuses = BOT_STATUS_TRANSITIONS[bot.status].filter((status) => status !== 'retired');
  // A save and a status change each replace the bot with the server's answer; if both were in
  // flight, whichever response landed last would overwrite the other.
  const mutating = saving || changingStatus || deleting;

  const update =
    (field: EditField) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const { value } = event.target;
      // Updater form: two onChange events in the same tick (password-manager autofill) would
      // otherwise both close over the same render's values and the second would overwrite the first.
      setValues((current) => ({ ...(current ?? valuesOf(bot)), [field]: value }));
      setErrors((current) => ({ ...current, [field]: undefined }));
    };

  /** The select hands over the value itself, not an event. */
  const setTimeframe = (value: string) => {
    setValues((current) => ({ ...(current ?? valuesOf(bot)), timeframe: value }));
    setErrors((current) => ({ ...current, timeframe: undefined }));
  };

  const showFailure = (error: unknown) => {
    const symbolRefusal = symbolRefusalOf(error);
    if (symbolRefusal !== undefined) {
      setErrors({ symbol: symbolRefusal });
      return;
    }
    const invalid = invalidFieldsOf(error);
    if (invalid.size > 0) {
      const next: Errors = {};
      for (const field of Object.keys(currentValues) as EditField[]) {
        if (invalid.has(field)) next[field] = SERVER_FIELD_MESSAGES[field];
      }
      setErrors(next);
      if (hasErrors(next)) return;
    }
    setFormError(describeError(error));
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (mutating) return;
    setFormError(null);
    const nextErrors = validate(currentValues);
    if (hasErrors(nextErrors)) {
      setErrors(nextErrors);
      focusFirstInvalid();
      return;
    }

    setErrors({});
    setSaving(true);
    try {
      const updated = await client.admin.updateBot(bot.id, {
        name: currentValues.name.trim(),
        symbol: currentValues.symbol.trim(),
        timeframe: currentValues.timeframe.trim(),
        // Sent even when empty: the API accepts '' for these two, so this is how an admin clears one.
        shortDescription: currentValues.shortDescription.trim(),
        description: currentValues.description.trim(),
      });
      onBotChange(updated);
      setValues(valuesOf(updated));
      // What a publish was refused for may be what was just corrected.
      setStatusError(null);
    } catch (error) {
      if (redirectOnUnverified(error)) return;
      showFailure(error);
      focusFirstInvalid();
    } finally {
      setSaving(false);
    }
  };

  const handleChangeStatus = async (next: BotStatus) => {
    setChangingStatus(true);
    setStatusError(null);
    try {
      const updated = await client.admin.changeBotStatus(bot.id, next);
      onBotChange(updated);
      setConfirmingSwitchOff(false);
    } catch (error) {
      if (redirectOnUnverified(error)) return;
      setStatusError(describeError(error));
    } finally {
      setChangingStatus(false);
    }
  };

  // Closing a question drops the error of the try that was refused, so it is not left on the page when the person has gone back.
  const closeSwitchOff = () => {
    setConfirmingSwitchOff(false);
    setStatusError(null);
  };
  const closeRotate = () => {
    setConfirmingRotate(false);
    setRotateError(null);
  };
  const closeDelete = () => {
    setConfirmingDelete(false);
    setDeleteError(null);
  };

  const handleDelete = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await client.admin.deleteBot(bot.id);
      navigate('/strategies', { replace: true });
    } catch (error) {
      if (redirectOnUnverified(error)) return;
      setDeleting(false);
      setDeleteError(describeError(error));
    }
  };

  const handleRotateSecret = async () => {
    setRotating(true);
    setRotateError(null);
    try {
      const { webhookSecret } = await client.admin.rotateBotSecret(bot.id);
      setRotatedSecret(webhookSecret);
      setConfirmingRotate(false);
    } catch (error) {
      if (redirectOnUnverified(error)) return;
      setRotateError(describeError(error));
    } finally {
      setRotating(false);
    }
  };

  return {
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
  };
};
