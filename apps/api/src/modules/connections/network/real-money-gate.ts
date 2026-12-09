/**
 * Whether the real exchange is open on this site (docs/engine.md, 2026-12-09): ONE switch of the server, `REAL_MONEY_OPEN`, the same for every
 * person. It replaced the single account named by `REAL_MONEY_OWNER_ID` (2026-11-25). Nothing else decides it - not a role, not a flag on an
 * account - so no request, no page and no admin action can open it: it is a fact about the server, written by the person who runs it. Off, it is
 * the kill switch: nothing new goes out, and what was already sent is still asked about.
 *
 * It says nothing of a person: who may use the real exchange once it is open (two-factor on, the password and a code with each key) is
 * `real-money-access.ts`, and the check that two-factor is still on at the moment of a send is the worker's.
 *
 * Injected, like everything that reads the environment, so a test opens or closes it without building a production environment.
 */
export interface RealMoneyGate {
  /** Whether the site lets anyone connect a real key and have orders sent to the real exchange. */
  isOpen(): boolean;
}

export const createRealMoneyGate = ({
  open,
}: {
  /** `REAL_MONEY_OPEN`: false (the default) is the kill switch. */
  readonly open: boolean;
}): RealMoneyGate => ({
  isOpen: () => open,
});
