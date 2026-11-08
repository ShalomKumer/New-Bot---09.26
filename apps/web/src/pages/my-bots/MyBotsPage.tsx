import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { EXCHANGE_NAMES } from '@app/shared';
import type { Connection, ReplaceConnectionKeyInput } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import { describeError } from '../../api/messages.js';
import { Alert } from '../../components/ui/Alert.js';
import { Button } from '../../components/ui/Button.js';
import { Input } from '../../components/ui/Input.js';
import { Layout } from '../../components/layout/Layout.js';
import { LoadingState } from '../../components/ui/LoadingState.js';
import { Switch } from '../../components/ui/Switch.js';
import { TextButton } from '../../components/ui/TextButton.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { focusPageHeading } from '../../hooks/focusPageHeading.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import { validateLabel } from '../../components/exchange-account/accountValidation.js';
import { ReplaceKeyForm } from './ReplaceKeyForm.js';
import { startedConnectionIdOf } from './startedState.js';

const UNKNOWN_STRATEGY_NAME = 'אסטרטגיה שהוסרה';

const STRATEGY_OFF_NOTE =
  'האסטרטגיה הושבתה על ידי מנהל ואינה פעילה יותר: היא לא שולחת אותות קנייה ומכירה, ולכן הבוט שלך עליה הופסק.';
const CONNECTIVITY_NOTE =
  'האתר לא מצליח להתחבר לתת-החשבון (ייתכן שהמפתח שונה, בוטל או שההרשאות הוסרו), ולכן הבוט לא יכול לפעול. בדקו את המפתח וההרשאות אצל הבורסה, או החליפו את המפתח של הבוט.';
/** Said before a delete: the key goes from the site, but only the exchange can cancel it there. */
const DELETE_NOTE =
  'למחוק את הבוט? תת-החשבון והמפתח שלו יימחקו מהאתר. מומלץ למחוק את המפתח גם בבורסה.';
/** Said after a key was replaced: the new one is stored, but only the exchange can cancel the old. */
const KEY_REPLACED_NOTE = 'המפתח הוחלף. המפתח הישן עדיין תקף בבורסה - מחקו אותו שם.';
const STRATEGY_BACK_NOTE = 'האסטרטגיה חזרה לפעילות. הבוט שלך נשאר כבוי עד שתפעיל אותו בעצמך.';
/** Said whenever a bot is not running: the site does not trade for them, so the sub-account is theirs. */
const MANAGE_YOURSELF =
  'מעתה האתר לא מבצע עבורך כניסות ויציאות מפוזיציות, וניהול תת-החשבון, כולל כל פוזיציה פתוחה, הוא באחריותך.';

/** Both "the strategy was switched off" and "the system disabled it" are problems: same tone. */
const PROBLEM_BADGE = 'shrink-0 rounded-full bg-down/10 px-2.5 py-1 text-xs font-medium text-ink';

interface BotRowProps {
  readonly connection: Connection;
  readonly onToggleStatus: (id: string, next: 'active' | 'paused') => Promise<void>;
  readonly onRenameAccount: (id: string, label: string) => Promise<void>;
  readonly onReplaceKey: (id: string, input: ReplaceConnectionKeyInput) => Promise<void>;
  readonly onDelete: (id: string) => Promise<void>;
}

const BotRow = ({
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
          <span className={PROBLEM_BADGE}>האסטרטגיה הושבתה</span>
        ) : connectivityLost ? (
          <span className={PROBLEM_BADGE}>אין קישוריות</span>
        ) : connection.status === 'disabled' ? (
          <span className={PROBLEM_BADGE}>מושבת</span>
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

/**
 * Said to the user who has just started this bot: it is connected, and there is nothing in the
 * sub-account to trade yet. The site never moves money, so the next step is theirs, at the exchange.
 */
const StartedNote = ({ connection }: { readonly connection: Connection }) => {
  // A strategy's symbol is any pair; only a USDT pair is funded with USDT, and sending a user to move
  // the wrong currency would leave the bot with nothing to buy with.
  const inUsdt = connection.bot?.symbol.endsWith('USDT') === true;
  return (
    <Alert tone="success" silent>
      <p className="font-medium">
        הבוט חובר לתת-החשבון &quot;{connection.account.label}&quot; ב-
        {EXCHANGE_NAMES[connection.account.exchange]}.
      </p>
      <p>
        הצעד הבא: העבירו לתת-החשבון, בבורסה, את הדולרים{inUsdt ? ' (USDT)' : ''} שתרצו שהבוט יסחר
        בהם. הבוט סוחר ב-100% מהיתרה שבתת-החשבון, ולכן העבירו רק את הסכום שאתם מוכנים לסחור בו.
      </p>
    </Alert>
  );
};

export const MyBotsPage = () => {
  const client = useBotsClient();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const location = useLocation();
  const navigate = useNavigate();
  const announce = useAnnounce();

  const [connections, setConnections] = useState<readonly Connection[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Which bot the user has just started (from the start flow), read once. The note is for this
  // visit only: it is taken out of the history entry, since a reload keeps an entry's state and
  // coming Back to it would say it again.
  const [startedId] = useState(() => startedConnectionIdOf(location.state));
  useEffect(() => {
    if (startedConnectionIdOf(location.state) === null) return;
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [location.pathname, location.search, location.state, navigate]);
  // Counts deleted bots: the card with the focus is gone, and the heading is the place to land.
  const [deleted, setDeleted] = useState(0);
  useEffect(() => {
    if (deleted > 0) focusPageHeading();
  }, [deleted]);

  useEffect(() => {
    let cancelled = false;

    client
      .listConnections()
      .then((connectionList) => {
        if (!cancelled) setConnections(connectionList);
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        setLoadError(describeError(error));
        setConnections([]);
      });

    return () => {
      cancelled = true;
    };
  }, [client, redirectOnUnverified]);

  /** Puts the connection the API just returned in place of the one on screen. */
  const show = (updated: Connection) =>
    setConnections((current) =>
      (current ?? []).map((connection) => (connection.id === updated.id ? updated : connection)),
    );

  const handleToggleStatus = async (id: string, next: 'active' | 'paused') => {
    show(await client.changeConnectionStatus(id, next));
  };

  const handleRenameAccount = async (id: string, label: string) => {
    show(await client.renameConnectionAccount(id, label));
  };

  const handleReplaceKey = async (id: string, input: ReplaceConnectionKeyInput) => {
    try {
      show(await client.replaceConnectionKey(id, input));
    } catch (error) {
      // The bot was moved to another account while the key was being checked (another tab): the
      // refusal says to look at what is connected, so the card must show it.
      if (error instanceof ApiError && error.code === 'ACCOUNT_CHANGED_CONCURRENTLY') {
        try {
          show(await client.getConnection(id));
        } catch {
          // The refusal is what the user needs to see; a card that stays as it was is not worse.
        }
      }
      throw error;
    }
  };

  const handleDelete = async (id: string) => {
    await client.deleteConnection(id);
    setConnections((current) => (current ?? []).filter((connection) => connection.id !== id));
    setDeleted((count) => count + 1);
  };

  const rows = connections ?? [];
  const started = startedId === null ? undefined : rows.find((row) => row.id === startedId);
  const announcedStart = useRef(false);
  useEffect(() => {
    if (started === undefined || announcedStart.current) return;
    announcedStart.current = true;
    announce('הבוט חובר לתת-החשבון. הצעד הבא: להעביר דולרים לתת-החשבון בבורסה.');
  }, [started, announce]);
  const hasSwitchedOffStrategy = rows.some(
    (connection) => connection.bot === null || connection.bot.status !== 'active',
  );
  const hasReturnedStrategy = rows.some(
    (connection) =>
      connection.bot?.status === 'active' &&
      connection.status === 'paused' &&
      connection.pauseReason === 'strategy_deactivated',
  );
  const hasLostConnectivity = rows.some(
    (connection) => connection.status !== 'disabled' && !connection.account.isUsable,
  );

  return (
    <Layout title="בוטים" maxWidth="lg">
      {connections === null && <LoadingState />}

      {connections !== null && loadError !== null && <Alert tone="error">{loadError}</Alert>}

      {started !== undefined && <StartedNote connection={started} />}

      {connections !== null && loadError === null && hasSwitchedOffStrategy && (
        <Alert tone="info">
          אסטרטגיה אחת או יותר הושבתו על ידי מנהל. הבוטים שלהן הופסקו ולא סוחרים. {MANAGE_YOURSELF}
        </Alert>
      )}

      {connections !== null && loadError === null && hasReturnedStrategy && (
        <Alert tone="info">
          אסטרטגיה שהושבתה חזרה לפעילות. הבוטים שלה נשארו כבויים, ורק אתם יכולים להפעיל אותם.
        </Alert>
      )}

      {connections !== null && loadError === null && hasLostConnectivity && (
        <Alert tone="info">
          האתר לא מצליח להתחבר לתת-חשבון אחד או יותר, ולכן הבוטים שלהם לא יכולים לפעול.
        </Alert>
      )}

      {connections !== null && loadError === null && connections.length === 0 && (
        <p className="text-ink-muted">
          עדיין אין לך בוטים.{' '}
          <Link
            to="/strategies"
            className="font-medium text-accent underline-offset-4 hover:underline"
          >
            עברו לאסטרטגיות
          </Link>{' '}
          כדי להתחיל לסחור.
        </p>
      )}

      {connections !== null && connections.length > 0 && (
        <ul role="list" className="flex flex-col gap-3">
          {connections.map((connection) => (
            <BotRow
              key={connection.id}
              connection={connection}
              onToggleStatus={handleToggleStatus}
              onRenameAccount={handleRenameAccount}
              onReplaceKey={handleReplaceKey}
              onDelete={handleDelete}
            />
          ))}
        </ul>
      )}
    </Layout>
  );
};
