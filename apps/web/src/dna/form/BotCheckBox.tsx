import type { BotCheckControl } from '../../lib/botCheck/useBotCheck.js';
import { BOT_CHECK_NOTICE } from '../../lib/botCheck/content.js';
import { LegalLink } from './LegalLink.js';

export interface BotCheckBoxProps {
  readonly control: BotCheckControl;
}

/** The empty box the widget is drawn in: its own component, so the page's other reads of the control are not taken for reads of a ref. */
const WidgetSlot = ({ attach }: { readonly attach: BotCheckControl['attach'] }) => (
  <div ref={attach} />
);

/**
 * The place of the bot check inside a public form (docs/bot-check.md): an empty box that Cloudflare's widget is drawn in only when the
 * visitor has to do something, the sentence that says so (a status, so a screen reader hears it appear), and - once the check is known to
 * be on - the line that says who checks and what goes to them. With the check off (a development machine) the box stays empty and
 * the line never shows. The box is the widget's own; the form's focus order passes through it only when it holds a thing to tick.
 */
export const BotCheckBox = ({ control }: BotCheckBoxProps) => (
  <div className="flex flex-col gap-2">
    <WidgetSlot attach={control.attach} />
    <p role="status" className="text-small empty:hidden">
      {control.needsAction ? BOT_CHECK_NOTICE.action : null}
    </p>
    {control.visible && (
      <p className="text-small text-muted">
        {BOT_CHECK_NOTICE.text}
        <LegalLink document="privacy">{BOT_CHECK_NOTICE.policy}</LegalLink>.
      </p>
    )}
  </div>
);
