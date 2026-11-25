/**
 * Who may use the real exchange (docs/engine.md, 2026-11-25): ONE account of the site, named by `REAL_MONEY_OWNER_ID`. Nothing else decides it -
 * not a role, not a flag on an account - so no request, no page and no admin action can make another account the owner: it is a fact about
 * the server, written by the person who runs it. Unset, nobody is: that is the kill switch (nothing new goes out; what was sent is still asked about).
 *
 * Injected, like everything that reads the environment, so a test names its owner without building a production environment.
 */
export interface RealMoneyGate {
  /** Whether this account is the one the site names for real money. A missing owner means nobody is. */
  isOwner(userId: { toString(): string }): boolean;
}

export const createRealMoneyGate = ({
  ownerId,
}: {
  /** The id the server names, in lower case (the environment writes it so), or `undefined`: nobody. */
  readonly ownerId: string | undefined;
}): RealMoneyGate => ({
  isOwner: (userId) => ownerId !== undefined && userId.toString().toLowerCase() === ownerId,
});
