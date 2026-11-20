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

/** A screen of the path: a guide step, the key, or (only on the path that moves a bot) the last look before anything is saved. */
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
}

const EXCHANGE_STEP = 'בחירת בורסה';
const KEY_STEP = 'חיבור המפתח';
const CONFIRM_STEP = 'אישור ההחלפה';
/** The heading of the confirmation's screen: the step is named short in the line of dots and in full over its content. */
const CONFIRM_HEADING = 'אישור החלפת חשבון';

/**
 * The path to a connected sub-account (docs/design/trading.md, round 2): the exchange's guide, one step per screen, then the key. A
 * timeline of dots is above it - the choice of the exchange is its first step, each step of the guide has its dot, the key is the next
 * and on the path that moves a bot the confirmation is the last - and every dot jumps, so "I already have a key" is a press on the key's
 * dot. Each screen is a place in the URL (the caller keeps it), so back and refresh land where the person was. Arriving on a screen moves
 * the focus to its heading. An operator with two-factor gets a link to the guide's editor, which is a page of its own and sends them back
 * to this very screen. While a request is being sent - the key being checked or started, the move being written - every dot and the way back
 * wait for its answer: leaving in the middle of a write would unmount the form that shows the result, so a refusal would be lost.
 */
export const GuideFlow = ({
  exchange,
  screen,
  onScreen,
  onLeave,
  keyStep,
  confirmStep,
}: GuideFlowProps) => {
  const client = useBotsClient();
  const location = useLocation();
  const load = useGuide(exchange);
  const [keyBusy, setKeyBusy] = useState(false);
  const busy = keyBusy || confirmStep?.busy === true;
  // Presentation only: the API refuses a guide write from anyone who is not an admin with two-factor on.
  const { isAdmin } = useAdminAccess();

  const headingRef = useRef<HTMLHeadingElement>(null);
  const settled = load.status !== 'loading';
  useEffect(() => {
    if (settled) headingRef.current?.focus();
  }, [screen, settled]);

  if (load.status === 'loading') return <LoadingState />;

  const guideSteps = load.status === 'ready' ? load.guide.steps : [];
  const names = [
    EXCHANGE_STEP,
    ...guideSteps.map((step) => step.title),
    KEY_STEP,
    ...(confirmStep !== undefined ? [CONFIRM_STEP] : []),
  ];
  const keyIndex = guideSteps.length + 1;
  const confirmIndex = keyIndex + 1;

  const onConfirmScreen = screen === 'confirm' && confirmStep !== undefined;
  const number =
    screen === 'connect' || screen === 'confirm' || screen > guideSteps.length ? 0 : screen;
  const onKeyScreen = number === 0 && !onConfirmScreen;
  const current = onConfirmScreen ? confirmIndex : onKeyScreen ? keyIndex : number;
  const guideStep = onConfirmScreen || onKeyScreen ? undefined : guideSteps[number - 1];

  const jump = (index: number) => {
    if (index === 0) onLeave();
    else if (index === keyIndex) onScreen('connect');
    else if (index === confirmIndex) onScreen('confirm');
    else onScreen(index);
  };
  const goBack = () => {
    if (onKeyScreen) {
      if (guideSteps.length > 0) onScreen(guideSteps.length);
      else onLeave();
    } else if (number > 1) onScreen(number - 1);
    else onLeave();
  };
  const goNext = () => onScreen(number + 1 > guideSteps.length ? 'connect' : number + 1);

  const heading = onConfirmScreen ? CONFIRM_HEADING : (guideStep?.title ?? KEY_STEP);

  return (
    <div className="flex flex-col gap-6">
      <StepTimeline
        label="שלבי הדרך לתת-חשבון מחובר"
        steps={names}
        current={current}
        onJump={jump}
        isLocked={(index) => busy || (index === confirmIndex && confirmStep?.ready === false)}
      />

      {isAdmin && load.status === 'ready' && (
        <Link
          to={guideEditPath(exchange, `${location.pathname}${location.search}`)}
          className={textActionClassName('link', '-ms-2.5 self-start')}
        >
          <PencilIcon className="me-1.5" />
          {guideSteps.length === 0 ? 'כתיבת המדריך' : 'עריכת המדריך'}
        </Link>
      )}

      {load.status === 'error' && (
        // The guide is a help, not a gate: without it the person can still enter a key they already have.
        <div className="flex flex-col gap-3">
          <Alert tone="error">{load.message}</Alert>
          <p className="text-muted">אם המפתח כבר מוכן, אפשר להמשיך גם בלי המדריך.</p>
        </div>
      )}

      <h2 ref={headingRef} tabIndex={-1} className="text-section font-semibold outline-none">
        {heading}
      </h2>

      {onConfirmScreen ? (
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
          <Button onClick={goNext}>{number + 1 > guideSteps.length ? 'להזנת המפתח' : 'הבא'}</Button>
        </div>
      )}
    </div>
  );
};
