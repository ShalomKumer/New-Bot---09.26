import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { Connection, ReplaceConnectionKeyInput } from '../../api/botsClient.js';
import { describeError } from '../../api/messages.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { validateLabel } from '../../components/exchange-account/accountValidation.js';
import { STRATEGY_OFF_NOTE, CONNECTIVITY_NOTE, STRATEGY_BACK_NOTE } from './botNotes.js';

export interface BotRowProps {
  readonly connection: Connection;
  readonly onToggleStatus: (id: string, next: 'active' | 'paused') => Promise<void>;
  readonly onRenameAccount: (id: string, label: string) => Promise<void>;
  readonly onReplaceKey: (id: string, input: ReplaceConnectionKeyInput) => Promise<void>;
  readonly onDelete: (id: string) => Promise<void>;
}

/**
 * The state and the actions of one bot's card: switching it on and off, renaming the
 * sub-account, replacing the key and deleting, each asking first.
 */
export const useBotRow = ({
  connection,
  onToggleStatus,
  onRenameAccount,
  onReplaceKey,
  onDelete,
}: BotRowProps) => {
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const navigate = useNavigate();
  const announce = useAnnounce();
  const nameId = useId();
  const noteId = useId();
  const offNoteId = useId();
  const deleteNoteId = useId();
  const manageId = useId();
  const [confirming, setConfirming] = useState(false);
  const [confirmingOff, setConfirmingOff] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { account } = connection;
  const [renaming, setRenaming] = useState(false);
  const [labelValue, setLabelValue] = useState(account.label);
  const [labelError, setLabelError] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  // Closing the rename field removes the control that has focus: put it back on the button that
  // opened it, instead of letting it fall to the top of the page.
  const renameTrigger = useRef<HTMLButtonElement>(null);
  const wasRenaming = useRef(false);
  useEffect(() => {
    if (wasRenaming.current && !renaming) renameTrigger.current?.focus();
    wasRenaming.current = renaming;
  }, [renaming]);

  const [replacingKey, setReplacingKey] = useState(false);
  // Said after a key was replaced, until the owner opens the form again.
  const [keyReplaced, setKeyReplaced] = useState(false);
  const replaceTrigger = useRef<HTMLButtonElement>(null);
  const wasReplacingKey = useRef(false);
  useEffect(() => {
    if (wasReplacingKey.current && !replacingKey) replaceTrigger.current?.focus();
    wasReplacingKey.current = replacingKey;
  }, [replacingKey]);
  // One form at a time inside a card: the switch is held and the other actions are hidden.
  const editing = renaming || replacingKey;

  // A confirmation takes the button that had focus with it when it closes: put focus back on what
  // opened it (the switch, or "מחיקה"), instead of letting it fall to the top of the page.
  const switchRef = useRef<HTMLButtonElement>(null);
  const deleteTrigger = useRef<HTMLButtonElement>(null);
  const wasConfirmingOff = useRef(false);
  const wasConfirming = useRef(false);
  useEffect(() => {
    if (wasConfirmingOff.current && !confirmingOff) switchRef.current?.focus();
    wasConfirmingOff.current = confirmingOff;
  }, [confirmingOff]);
  useEffect(() => {
    if (wasConfirming.current && !confirming) deleteTrigger.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);

  const strategy = connection.bot;
  const strategyOff = strategy === null || strategy.status !== 'active';
  const connectivityLost = !account.isUsable && connection.status !== 'disabled';
  // What the bot is doing, not just what the user last chose: on a switched-off strategy, or
  // with no link to the sub-account, it trades nothing - so it must never read "פעיל".
  const isOn = connection.status === 'active' && !strategyOff && !connectivityLost;
  const strategyBack =
    !strategyOff &&
    connection.status === 'paused' &&
    connection.pauseReason === 'strategy_deactivated';

  // The one reason the switch cannot be used right now. Turning a bot OFF is otherwise free.
  const heldNote = strategyOff ? STRATEGY_OFF_NOTE : connectivityLost ? CONNECTIVITY_NOTE : null;
  const infoNote = heldNote === null && strategyBack ? STRATEGY_BACK_NOTE : null;

  const runAction = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      if (redirectOnUnverified(err)) return;
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  };

  const startRename = () => {
    setLabelValue(account.label);
    setLabelError(undefined);
    setRenaming(true);
  };

  const startReplaceKey = () => {
    setKeyReplaced(false);
    setReplacingKey(true);
  };

  const handleReplaceKey = async (input: ReplaceConnectionKeyInput) => {
    await onReplaceKey(connection.id, input);
    setReplacingKey(false);
    setKeyReplaced(true);
  };

  const handleRename = async () => {
    const validationError = validateLabel(labelValue);
    if (validationError !== undefined) {
      setLabelError(validationError);
      return;
    }
    setSaving(true);
    try {
      await onRenameAccount(connection.id, labelValue.trim());
      setRenaming(false);
      announce('השם נשמר');
    } catch (err) {
      if (redirectOnUnverified(err)) return;
      setLabelError(describeError(err));
    } finally {
      setSaving(false);
    }
  };

  return {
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
  };
};
