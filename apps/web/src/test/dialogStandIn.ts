// jsdom draws a `<dialog>` but cannot open one as a modal: it has no `showModal`, no `close` and no Escape. The DNA's confirmation
// (`dna/ui/dialog/ConfirmDialog.tsx`) is built on the native element, which gives the real browser the inert page behind it, the
// trapped Tab and Escape for free (docs/design/account.md, round 2). This stand-in makes the parts a test can see work: the `open`
// attribute, the `close` event, Escape (a `cancel` that can be refused, then a close) and focus going back to where it was. What it
// cannot show - the page behind being inert and Tab staying inside - is walked in a real browser, in the gallery (`/dev/dna`).

/** The element that had focus when each dialog was opened: where focus goes back to when it closes. */
const openers = new WeakMap<HTMLDialogElement, Element | null>();

const openModals = (): HTMLDialogElement[] =>
  [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].filter((dialog) =>
    openers.has(dialog),
  );

function showModal(this: HTMLDialogElement) {
  if (this.hasAttribute('open')) throw new DOMException('already open', 'InvalidStateError');
  openers.set(this, document.activeElement);
  this.setAttribute('open', '');
}

function close(this: HTMLDialogElement, returnValue?: string) {
  if (!this.hasAttribute('open')) return;
  this.removeAttribute('open');
  if (returnValue !== undefined) this.returnValue = returnValue;
  const opener = openers.get(this);
  openers.delete(this);
  this.dispatchEvent(new Event('close'));
  if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
}

/** Escape asks the topmost modal dialog to cancel; a `cancel` that is not refused closes it, as a browser does. */
const onEscape = (event: KeyboardEvent) => {
  if (event.key !== 'Escape') return;
  const top = openModals().at(-1);
  if (top === undefined) return;
  const cancel = new Event('cancel', { cancelable: true });
  top.dispatchEvent(cancel);
  if (!cancel.defaultPrevented) top.close();
};

let installed = false;

/** Gives jsdom's `HTMLDialogElement` the modal methods, once; a jsdom that already has them keeps its own. */
export const installDialogStandIn = (): void => {
  if (installed) return;
  installed = true;
  if (typeof HTMLDialogElement.prototype.showModal === 'function') return;
  HTMLDialogElement.prototype.showModal = showModal;
  HTMLDialogElement.prototype.close = close;
  document.addEventListener('keydown', onEscape);
};
