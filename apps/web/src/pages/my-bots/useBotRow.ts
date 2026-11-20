import { useEffect, useId, useRef, useState } from 'react';
import type { Connection, ReplaceConnectionKeyInput } from '../../api/botsClient.js';
import { describeError } from '../../api/messages.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import {
  botStateOf,
  isLinkLost,
  isStrategyOff,
  strategyCameBack,
} from '../../lib/bots/botState.js';
import { STRATEGY_OFF_NOTE, CONNECTIVITY_NOTE, STRATEGY_BACK_NOTE } from './botNotes.js';

export interface BotRowProps {
  readonly connection: Connection;
  readonly onToggleStatus: (id: string, next: 'active' | 'paused') => Promise<void>;
  readonly onReplaceKey: (id: string, input: ReplaceConnectionKeyInput) => Promise<void>;
  readonly onDelete: (id: string) => Promise<void>;
}

/**
 * The state and the actions of one bot's card: switching it on and off, replacing the key and deleting. Turning it off and deleting it
 * each ask first, in the shared dialog; the dialog returns the focus to the button that opened it, and a deleted bot's card is gone, so
 * the page puts the focus on its heading. Replacing the key opens a form inside the card, never a dialog.
 */
export const useBotRow = ({ connection, onToggleStatus, onReplaceKey, onDelete }: BotRowProps) => {
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const announce = useAnnounce();
  const nameId = useId();
  const noteId = useId();
  const [confirming, setConfirming] = useState(false);
  const [confirmingOff, setConfirmingOff] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { account } = connection;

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
  const editing = replacingKey;

  const strategy = connection.bot;
  const strategyOff = isStrategyOff(connection);
  const connectivityLost = isLinkLost(connection);
  // What the bot is doing, not just what the user last chose: on a switched-off strategy, or with no link to the sub-account, it trades
  // nothing - so it must never read "פעיל".
  const state = botStateOf(connection);
  const isOn = state === 'running';
  const strategyBack = strategyCameBack(connection);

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

  // Opening a question starts it clean (an error of another try - a refused switch-on - is not read out as the answer to a question it has
  // nothing to do with), and a question is not opened while a request of the card is in flight.
  const openOff = () => {
    if (busy) return;
    setError(null);
    setConfirmingOff(true);
  };
  const openDelete = () => {
    if (busy) return;
    setError(null);
    setConfirming(true);
  };
  // Closing a question drops the error of the try that was refused, so it is not left on the card when the person has gone back.
  const closeOff = () => {
    setConfirmingOff(false);
    setError(null);
  };
  const closeDelete = () => {
    setConfirming(false);
    setError(null);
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

  return {
    connection,
    onToggleStatus,
    onDelete,
    announce,
    nameId,
    noteId,
    confirming,
    setConfirming,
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
  };
};
