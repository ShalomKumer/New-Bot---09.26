import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import type { ExchangeId } from '@app/shared';
import { PencilIcon } from '../dna/icons/icons.js';
import { StepTimeline } from '../dna/flow/StepTimeline.js';
import { LoadingState } from '../dna/system/LoadingState.js';
import { GuideBlocks } from '../dna/trading/GuideBlocks.js';
import { Button } from '../dna/ui/buttons/Button.js';
import { textActionClassName } from '../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../dna/ui/feedback/Alert.js';
import { useBotsClient } from '../contexts/BotsClientContext.js';
import { useAdminAccess } from '../hooks/useAdminAccess.js';
import { MODE_LOCKED_REASON, MODE_STEP_NAME } from '../lib/bots/modeWords.js';
import { guideEditPath } from './guideEdit.js';
import { useGuide } from './useGuide.js';
import type { WizardStep } from './wizardStep.js';

/** What the last screens are told by the guide they sit at the end of. */
export interface KeyStepProps {
  /** Nobody has written the guide for this exchange yet. */
  readonly guideIsEmpty: boolean;
  /** Back to the last guide screen, or out of the flow when there is none. */
  readonly onBack: () => void;
  /** A request is being sent from the key screen: the line of dots and the way back wait for its answer (see `GuideFlow`). */
  readonly busy: boolean;
  /** The key screen says when it starts sending and when it is done, and `false` when it goes away. */
  readonly onBusyChange: (busy: boolean) => void;
}

/** What the screen of the mode is told by the flow it sits in. */
export interface ModeScreenProps {
  /** On the way forward, once a mode is chosen: to the first screen of the guide, or to the key when there is no guide. */
  readonly next: () => void;
  /** Back out of the step: to the choice of the exchange. */
  readonly back: () => void;
}

/** A screen of the path: a guide step, the key, the mode, or (only on the path that moves a bot) the last look before anything is saved. */
export type FlowScreen = WizardStep | 'confirm';

export interface GuideFlowProps {
  readonly exchange: ExchangeId;
  readonly screen: FlowScreen;
  readonly onScreen: (screen: FlowScreen) => void;
  /** Back out of the first screen: to the choice of the exchange. */
  readonly onLeave: () => void;
  /** What the timeline calls the key's screen and the screen of the key's heading. */
  readonly keyStep: (props: KeyStepProps) => ReactNode;
  /**
   * The step after the key, for the path that moves a bot ("אישור ההחלפה"): its dot is in the line from the start and cannot be used
   * until a key was checked. `busy` is true while the move is being written. Without it the key is the last step.
   */
  readonly confirmStep?: {
    readonly ready: boolean;
    readonly busy: boolean;
    readonly render: () => ReactNode;
  };
  /**
   * The step right after the choice of the exchange, for the path that STARTS a bot ("מצב המסחר"). While no mode is chosen every screen
   * after it is the mode's own, whatever the address says - the choice lives in the page's memory and never in the address, so a refresh
   * or a shared link cannot skip it - and the dots after it are locked, with the reason in their names. Without it (the path that moves
   * a bot, which keeps the bot's mode) the line of dots is as it was.
   */
  readonly modeStep?: {
    readonly chosen: boolean;
    readonly render: (props: ModeScreenProps) => ReactNode;
  };
}

const EXCHANGE_STEP = 'בחירת בורסה';
const KEY_STEP = 'חיבור המפתח';
const CONFIRM_STEP = 'אישור ההחלפה';
/** The heading of the confirmation's screen: the step is named short in the line of dots and in full over its content. */
const CONFIRM_HEADING = 'אישור החלפת חשבון';

/**
 * The path to a connected sub-account (docs/design/trading.md, round 2): the exchange's guide, one step per screen, then the key. A
 * timeline of dots is above it - the choice of the exchange is its first step, then (on the path that starts a bot) the mode, each step
 * of the guide has its dot, the key is the next and on the path that moves a bot the confirmation is the last - and every dot jumps, so "I
 * already have a key" is a press on the key's dot. Each screen is a place in the URL (the caller keeps it), so back and refresh land where
 * the person was. Arriving on a screen moves the focus to its heading. An operator with two-factor gets a link to the guide's editor,
 * which is a page of its own and sends them back to this very screen. While a request is being sent - the key being checked or started,
 * the move being written - every dot and the way back wait for its answer: leaving in the middle of a write would unmount the form that
 * shows the result, so a refusal would be lost.
 */
export const GuideFlow = ({
  exchange,
  screen,
  onScreen,
  onLeave,
  keyStep,
  confirmStep,
  modeStep,
}: GuideFlowProps) => {
  const client = useBotsClient();
  const location = useLocation();
  const load = useGuide(exchange);
  const [keyBusy, setKeyBusy] = useState(false);
  const busy = keyBusy || confirmStep?.busy === true;
  // Presentation only: the API refuses a guide write from anyone who is not an admin with two-factor on.
  const { isAdmin } = useAdminAccess();

  // Without the mode's step there is no such screen: a stray `mode` in the address is the key's screen.
  const hasMode = modeStep !== undefined;
  const modeChosen = modeStep?.chosen ?? true;
  const shown: FlowScreen =
    hasMode && !modeChosen ? 'mode' : !hasMode && screen === 'mode' ? 'connect' : screen;

  const headingRef = useRef<HTMLHeadingElement>(null);
  const settled = load.status !== 'loading';
  useEffect(() => {
    if (settled) headingRef.current?.focus();
  }, [shown, settled]);

  if (load.status === 'loading') return <LoadingState />;

  const guideSteps = load.status === 'ready' ? load.guide.steps : [];
  const offset = hasMode ? 1 : 0;
  const names = [
    EXCHANGE_STEP,
    ...(hasMode ? [MODE_STEP_NAME] : []),
    ...guideSteps.map((step) => step.title),
    KEY_STEP,
    ...(confirmStep !== undefined ? [CONFIRM_STEP] : []),
  ];
  const modeIndex = 1;
  const keyIndex = guideSteps.length + 1 + offset;
  const confirmIndex = keyIndex + 1;

  const onModeScreen = modeStep !== undefined && shown === 'mode';
  const onConfirmScreen = shown === 'confirm' && confirmStep !== undefined;
  const guideNumber =
    typeof shown === 'number' && shown >= 1 && shown <= guideSteps.length ? shown : 0;
  const onKeyScreen = !onModeScreen && !onConfirmScreen && guideNumber === 0;
  const current = onModeScreen
    ? modeIndex
    : onConfirmScreen
      ? confirmIndex
      : onKeyScreen
        ? keyIndex
        : guideNumber + offset;
  const guideStep =
    onModeScreen || onConfirmScreen || onKeyScreen ? undefined : guideSteps[guideNumber - 1];

  // Until a mode is chosen, every dot after the mode's own waits (the exchange and the mode stay free).
  const waitsForMode = (index: number): boolean => hasMode && !modeChosen && index > modeIndex;

  const jump = (index: number) => {
    if (index === 0) onLeave();
    else if (hasMode && index === modeIndex) onScreen('mode');
    else if (index === keyIndex) onScreen('connect');
    else if (index === confirmIndex) onScreen('confirm');
    else onScreen(index - offset);
  };
  const goBack = () => {
    if (onModeScreen) onLeave();
    else if (onKeyScreen && guideSteps.length > 0) onScreen(guideSteps.length);
    else if (guideNumber > 1) onScreen(guideNumber - 1);
    else if (hasMode) onScreen('mode');
    else onLeave();
  };
  const goNext = () => onScreen(guideNumber + 1 > guideSteps.length ? 'connect' : guideNumber + 1);

  const heading = onModeScreen
    ? MODE_STEP_NAME
    : onConfirmScreen
      ? CONFIRM_HEADING
      : (guideStep?.title ?? KEY_STEP);

  return (
    <div className="flex flex-col gap-6">
      <StepTimeline
        label="שלבי הדרך לתת-חשבון מחובר"
        steps={names}
        current={current}
        onJump={jump}
        isLocked={(index) =>
          busy || waitsForMode(index) || (index === confirmIndex && confirmStep?.ready === false)
        }
        lockReason={(index) => (waitsForMode(index) ? MODE_LOCKED_REASON : undefined)}
      />

      {isAdmin && load.status === 'ready' && !onModeScreen && (
        <div className="-ms-2.5 flex flex-wrap items-center gap-x-4 self-start">
          <Link
            to={guideEditPath(exchange, `${location.pathname}${location.search}`)}
            className={textActionClassName('link')}
          >
            <PencilIcon className="me-1.5" />
            {guideSteps.length === 0 ? 'כתיבת המדריך' : 'עריכת המדריך'}
          </Link>
          {guideStep !== undefined && (
            // The step on the screen, edited alone: its page opens with only this step, and comes back to this screen.
            <Link
              to={guideEditPath(exchange, `${location.pathname}${location.search}`, guideStep.id)}
              className={textActionClassName('link')}
            >
              <PencilIcon className="me-1.5" />
              עריכת השלב
            </Link>
          )}
        </div>
      )}

      {load.status === 'error' && !onModeScreen && (
        // The guide is a help, not a gate: without it the person can still enter a key they already have.
        <div className="flex flex-col gap-3">
          <Alert tone="error">{load.message}</Alert>
          <p className="text-muted">אם המפתח כבר מוכן, אפשר להמשיך גם בלי המדריך.</p>
        </div>
      )}

      <h2 ref={headingRef} tabIndex={-1} className="text-section font-semibold outline-none">
        {heading}
      </h2>

      {onModeScreen ? (
        modeStep.render({
          next: () => onScreen(guideSteps.length > 0 ? 1 : 'connect'),
          back: onLeave,
        })
      ) : onConfirmScreen ? (
        confirmStep.render()
      ) : guideStep !== undefined ? (
        <GuideBlocks blocks={guideStep.blocks} imageUrl={client.guideImageUrl} />
      ) : (
        keyStep({
          guideIsEmpty: load.status === 'ready' && guideSteps.length === 0,
          onBack: goBack,
          busy,
          onBusyChange: setKeyBusy,
        })
      )}

      {guideStep !== undefined && (
        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-6">
          <Button variant="outline" onClick={goBack}>
            הקודם
          </Button>
          <Button onClick={goNext}>
            {guideNumber + 1 > guideSteps.length ? 'להזנת המפתח' : 'הבא'}
          </Button>
        </div>
      )}
    </div>
  );
};
