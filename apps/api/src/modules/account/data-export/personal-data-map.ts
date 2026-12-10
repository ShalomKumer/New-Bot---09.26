/**
 * The map of the personal data the site holds: every collection, and for the ones that belong to a
 * person, every field - is it handed back in their copy, or kept out, and why.
 *
 * It is a TRIPWIRE as much as a list (`personal-data-map.test.ts`): the test walks every registered
 * Mongoose model and fails for a collection or a field that is not written down here. So a secret
 * added to a model cannot reach a person's file by accident (nothing is exported unless it says so
 * below), and a new collection about people cannot be forgotten. Deleting an account
 * (`delete-account/account-erasure.ts`) reads the same map: each collection says what becomes of its
 * rows (`onDelete`), so a collection cannot be forgotten there either.
 *
 * Adding a field or a model: classify it here, in the same change. When in doubt, do not export it,
 * and erase it with the account.
 */

/** A field of a person's collection: in their copy, or out of it with the reason. */
export type FieldRule =
  { readonly export: true } | { readonly export: false; readonly why: string };

const yes: FieldRule = { export: true };
const no = (why: string): FieldRule => ({ export: false, why });

/**
 * What becomes of a person's rows when their account is deleted: erased with it, or kept - and why.
 * Keeping is the exception, and only what the privacy policy says is kept may be (the test pins the list).
 */
export type DeletionRule =
  { readonly erase: true } | { readonly erase: false; readonly keepBecause: string };

const erase: DeletionRule = { erase: true };
const keep = (keepBecause: string): DeletionRule => ({ erase: false, keepBecause });

/** A collection whose rows are about one person, and whose fields are classified one by one. */
export interface PersonalCollection {
  readonly kind: 'person';
  /** The section of the person's file the rows go into. Collections that share one are merged by date. */
  readonly section: string;
  /** `one`: the section is a single object (the account); `many`: a list. */
  readonly shape: 'one' | 'many';
  /** The field that holds the person's id (`_id` for the account itself). */
  readonly ownedBy: string;
  /** Put on every row of a merged section, to tell the collections apart. */
  readonly label?: string;
  /**
   * The most rows given back (the newest) from a list. Every list has one - `DEFAULT_ROW_LIMIT` unless
   * set here - so a collection that grows with use (orders) or that a stranger can add rows to (a failed
   * sign-in is logged under the account it tried) cannot make a download unbounded. The file says
   * so when it was cut (`truncated`).
   */
  readonly limit?: number;
  /** What happens to the rows when the account is deleted. */
  readonly onDelete: DeletionRule;
  /**
   * Some rows of the collection are not the account's but a stranger's, and carry the address the stranger
   * TYPED instead of an account id (a visitor's message to the operator). They are not in anyone's copy - the
   * address is unproven - but the rows that hold the address of a deleted account go with it
   * (`erasePreAccountRows`).
   */
  readonly addressField?: string;
  readonly fields: Readonly<Record<string, FieldRule>>;
}

/**
 * Short-lived security state of a person (a sign-in challenge, a grant): not in the copy, and nothing to
 * give. Always erased with the account.
 */
export interface SecurityStateCollection {
  readonly kind: 'security-state';
  readonly ownedBy: string;
  readonly why: string;
}

/**
 * What is left of an account after it is deleted (`ClosedAccount`): kept on purpose, found by the id of an
 * account that no longer exists - so it is never part of anyone's copy.
 */
export interface EvidenceCollection {
  readonly kind: 'evidence';
  readonly ownedBy: string;
  readonly why: string;
}

/**
 * A link emailed to an address that has no account of its own yet (`AddressClaim`): it holds the address and
 * the stored form of the link, lives an hour, and points at no account - so it is in no one's copy and no
 * deletion has anything to erase. The test pins it: no id of any account, and an expiry.
 */
export interface PreAccountCollection {
  readonly kind: 'pre-account';
  /** The field that holds the address: the rows go when the account that had the address is deleted. */
  readonly addressField: string;
  readonly why: string;
}

/** The operator's own content: not any person's data. */
export interface OperatorCollection {
  readonly kind: 'operator';
  readonly why: string;
  /** The only fields allowed to point at an account: who wrote it. Any other pointer fails the test. */
  readonly authoredBy: readonly string[];
}

export type CollectionRule =
  | PersonalCollection
  | SecurityStateCollection
  | EvidenceCollection
  | PreAccountCollection
  | OperatorCollection;

const BOOKKEEPING = no('internal bookkeeping');
const INTERNAL_ID = no('an internal id, of no use to the person');
const THE_PERSON = no('the person themselves: the whole file is theirs');
const LINK_SECRET = no('the stored form of a link; the link itself exists only in the email');

/** What every email-link collection says the same way. */
const emailLink = (
  label: string,
  own: Readonly<Record<string, FieldRule>>,
): PersonalCollection => ({
  kind: 'person',
  section: 'emailLinks',
  shape: 'many',
  ownedBy: 'userId',
  label,
  onDelete: erase,
  fields: {
    _id: INTERNAL_ID,
    __v: BOOKKEEPING,
    userId: THE_PERSON,
    tokenHash: LINK_SECRET,
    expiresAt: yes,
    usedAt: yes,
    createdAt: yes,
    updatedAt: BOOKKEEPING,
    ...own,
  },
});

/** By Mongoose model name. */
export const PERSONAL_DATA_MAP: Readonly<Record<string, CollectionRule>> = {
  User: {
    kind: 'person',
    section: 'account',
    shape: 'one',
    ownedBy: '_id',
    onDelete: erase,
    fields: {
      _id: yes,
      __v: BOOKKEEPING,
      email: yes,
      emailVerified: yes,
      displayName: yes,
      // The eye button's choice (hide the amounts of money): the person's own setting, given back in their copy and erased with the account.
      hideAmounts: yes,
      role: yes,
      status: yes,
      googleId: yes,
      twoFactorEnabled: yes,
      termsVersion: yes,
      privacyVersion: yes,
      lastLoginAt: yes,
      createdAt: yes,
      updatedAt: yes,
      passwordHash: no('a credential: the file says only whether the account has a password'),
      twoFactorSecret: no('a credential, sealed under the server key'),
      twoFactorPendingSecret: no('a credential of a setup that was never finished'),
      twoFactorPendingUntil: no('internal state of a two-factor setup'),
      twoFactorLastStep: no('internal replay guard of the two-factor code'),
      twoFactorFailedCount: no('internal counter of the two-factor lock'),
      twoFactorLockedUntil: no('internal state of the two-factor lock'),
      twoFactorBackupCodes: no('credentials, stored as HMACs'),
      sessionVersion: no('internal counter that ends sessions'),
      passwordResetSentAt: no('internal cooldown of the reset mail'),
      emailChangeSentAt: no('internal cooldown of the email-change mail'),
      dataExportSentAt: no('internal cooldown of the data-export mail'),
      deleteAccountSentAt: no('internal cooldown of the account-deletion mail'),
      failedLoginCount: no('internal counter of the sign-in lock'),
      lockedUntil: no('internal state of the sign-in lock'),
    },
  },

  Connection: {
    kind: 'person',
    section: 'bots',
    shape: 'many',
    ownedBy: 'userId',
    // The bot and its exchange keys go first: nothing may trade for an account that is being deleted.
    onDelete: erase,
    fields: {
      _id: yes,
      __v: BOOKKEEPING,
      userId: THE_PERSON,
      botId: yes,
      status: yes,
      disabledReason: no(
        'free text (up to 300 characters) that the signal worker may fill with exchange or server error text; the state of the bot is in `status` and `pauseReason`. Revisit with the worker',
      ),
      pauseReason: yes,
      // How the bot trades (`auto` or `manual`): the person's own choice, empty until they make it.
      mode: yes,
      lastTradeAt: yes,
      createdAt: yes,
      updatedAt: yes,
      signalLockUntil: no('internal lock while a signal is being executed'),
      'account.exchange': yes,
      // The market the account is on (the play-money testnet or the real exchange): the person's own choice, and part of the account's identity.
      'account.network': yes,
      'account.label': yes,
      'account.subAccountRef': yes,
      // The person's own sub-account id at the exchange. Hidden from the site's own JSON only because
      // nothing there shows it; it is theirs, and an access request gets it.
      'account.exchangeUid': yes,
      'account.permissions.canTrade': yes,
      'account.permissions.canWithdraw': yes,
      'account.permissions.verifiedAt': yes,
      'account.isUsable': yes,
      'account.lastVerifiedAt': yes,
      'account.lastErrorAt': yes,
      'account.lastCheckedAt': yes,
      // What the balance reader read from the person's own sub-account (ADR-13): the free amount of the coin the bot buys with, the time of the
      // request, and the reader's stamps (when it is next due, when it took the bot, when a try last failed). Theirs, so in their copy; erased with the bot.
      'account.balance.asset': yes,
      'account.balance.free': yes,
      'account.balance.readAt': yes,
      'account.balanceDueAt': yes,
      'account.balanceClaimedAt': yes,
      'account.balanceFailedAt': yes,
      'account.apiKeyEncrypted': no(
        'an exchange credential, sealed under the server key: never leaves',
      ),
      'account.apiSecretEncrypted': no(
        'an exchange credential, sealed under the server key: never leaves',
      ),
    },
  },

  Order: {
    kind: 'person',
    section: 'orders',
    shape: 'many',
    ownedBy: 'userId',
    // The worker writes these (`modules/engine/`). Whether the law asks for trading records to be kept is a question for the
    // lawyer (`docs/legal.md`, "Before launch"): until it answers, an order is erased with the account like the rest.
    onDelete: erase,
    fields: {
      _id: INTERNAL_ID,
      __v: BOOKKEEPING,
      userId: THE_PERSON,
      signalId: yes,
      connectionId: yes,
      strategyId: yes,
      signalReceivedAt: yes,
      notAfter: yes,
      // The time the owner approved the proposal the order came from: the person's own decision.
      approvedAt: yes,
      nextAttemptAt: no('internal scheduling: when the worker looks at the order again'),
      // The order waited for the person (since when), and the person renewed it (when): what happened to them, and their own decision.
      heldAt: yes,
      // Why it waited, in our own closed words (a key the exchange refused, or an exchange that did not answer): what happened to them.
      heldReason: yes,
      resumedAt: yes,
      exchangeFailures: no(
        'internal count that bounds how often one order is tried against the exchange',
      ),
      // The signal that closed it while it waited, like `signalId`.
      closedBy: yes,
      releasedAt: no('internal marker of the recovery that released the order'),
      attemptsAtRenewal: no('internal count that bounds how often one order is sent'),
      outageStartedAt: no('internal: the outage a sent order waited through'),
      outageWentDown: no('internal: the outage a sent order waited through'),
      outageUnwatched: no('internal: the outage a sent order waited through'),
      unconfirmedFrom: no('internal scheduling: from when the wait for a confirmation counts'),
      heldCheckedAt: no('internal scheduling: when the bot of a waiting order was last checked'),
      skipReason: yes,
      // The account the order was made for, as it was: the same values the bot's account holds (and the person's own data like it).
      accountExchangeUid: yes,
      accountLabel: yes,
      // The market the account was on: the person's own choice, as the bot's account holds it.
      network: yes,
      exchange: yes,
      symbol: yes,
      side: yes,
      type: yes,
      clientOrderId: yes,
      requestedQuantity: yes,
      requestedQuoteQuantity: yes,
      executedQuantity: yes,
      executedQuoteQuantity: yes,
      averagePrice: yes,
      status: yes,
      failureKind: yes,
      attempts: yes,
      // The two coins of the symbol as the exchange named them (ADA and USDT in ADAUSDT): what the order traded, written with the send.
      baseAsset: yes,
      quoteAsset: yes,
      exchangeOrderId: yes,
      'commission.amount': yes,
      'commission.asset': yes,
      // Every commission of the fill, one entry per asset (amount and asset): what the exchange charged the person for it.
      'commissions.amount': yes,
      'commissions.asset': yes,
      submittedAt: yes,
      completedAt: yes,
      createdAt: yes,
      updatedAt: BOOKKEEPING,
      error: no(
        'a diagnostic text that may carry server or exchange details; revisit with the worker',
      ),
      exchangeResponse: no(
        "the exchange's raw reply: more than the order, and not ours to hand out",
      ),
    },
  },

  Proposal: {
    kind: 'person',
    section: 'proposals',
    shape: 'many',
    ownedBy: 'userId',
    // What a manual bot was offered and what the person decided (the decision and its time): theirs, so they get it, and it goes with the bot
    // and the account. The privacy policy says what is recorded (`docs/engine.md`, "Manual mode").
    onDelete: erase,
    fields: {
      _id: INTERNAL_ID,
      __v: BOOKKEEPING,
      userId: THE_PERSON,
      signalId: yes,
      connectionId: yes,
      strategyId: yes,
      exchange: yes,
      symbol: yes,
      side: yes,
      price: yes,
      // The person's own account at the exchange, as it was: the same two values the bot's account and an order keep.
      accountExchangeUid: yes,
      accountLabel: yes,
      network: yes,
      signalReceivedAt: yes,
      warnAt: yes,
      state: yes,
      // The id of the signal that closed it (a newer alert): a strategy's own id, never a person's.
      closedBy: yes,
      decidedAt: yes,
      orderWrittenAt: no(
        'internal marker: the worker finishes an approval whose order was not written yet',
      ),
      createdAt: yes,
      updatedAt: BOOKKEEPING,
    },
  },

  Consent: {
    kind: 'person',
    section: 'consents',
    shape: 'many',
    ownedBy: 'userId',
    onDelete: keep(
      'the evidence of what was accepted and when, which the privacy policy keeps after the account is closed',
    ),
    fields: {
      _id: INTERNAL_ID,
      __v: BOOKKEEPING,
      userId: THE_PERSON,
      document: yes,
      version: yes,
      via: yes,
      connectionId: yes,
      strategyId: yes,
      exchange: yes,
      ip: yes,
      userAgent: yes,
      createdAt: yes,
    },
  },

  AuditLog: {
    kind: 'person',
    section: 'securityLog',
    shape: 'many',
    ownedBy: 'actorUserId',
    limit: 5_000,
    onDelete: keep(
      'the security log, which the privacy policy keeps after the account is closed to defend a claim',
    ),
    fields: {
      _id: INTERNAL_ID,
      __v: BOOKKEEPING,
      actorUserId: THE_PERSON,
      action: yes,
      targetType: yes,
      outcome: yes,
      createdAt: yes,
      targetId: no(
        "it names what the entry was about, which is another person's account when the person acted on someone: an admin who looked at an account (`admin.user_view`, or the log filtered by it, `admin.audit_list`) is logged with the id of the account they looked at. Never given back; whether the person should be told who looked at them is a question for the lawyer",
      ),
      ip: no(
        "a failed sign-in or a reset request is logged under the account it was aimed at, with the address of whoever sent it - another person's data. The person's own addresses are in `devices` and `consents`",
      ),
      userAgent: no(
        'the same as the address: it may be the browser of someone who only tried the account',
      ),
      metadata: no(
        'free-form: a test cannot certify what it holds (other addresses, reasons); decided with the lawyer',
      ),
    },
  },

  RefreshSession: {
    kind: 'person',
    section: 'devices',
    shape: 'many',
    ownedBy: 'userId',
    onDelete: erase,
    fields: {
      _id: INTERNAL_ID,
      __v: BOOKKEEPING,
      userId: THE_PERSON,
      ip: yes,
      userAgent: yes,
      signedInAt: yes,
      expiresAt: yes,
      revokedAt: yes,
      createdAt: yes,
      updatedAt: BOOKKEEPING,
      tokenHash: no('the stored form of a sign-in token'),
      familyId: no('internal id that links the renewals of one sign-in'),
      sessionVersion: no('internal counter that ends sessions'),
      replacedByHash: no('the stored form of a sign-in token'),
    },
  },

  EmailVerificationToken: emailLink('verify_email', { email: yes }),
  PasswordResetToken: emailLink('reset_password', { email: yes }),
  EmailChangeToken: emailLink('change_email', {
    fromEmail: yes,
    newEmail: yes,
    sessionVersion: no('internal counter that ends sessions'),
  }),
  EmailChangeUndoToken: emailLink('undo_email_change', {
    restoreEmail: yes,
    hadGoogle: no('internal state for putting the account back'),
  }),
  DataExportToken: emailLink('data_export', {
    email: yes,
    sessionVersion: no('internal counter that ends sessions'),
  }),
  DeleteAccountToken: emailLink('delete_account', {
    email: yes,
    sessionVersion: no('internal counter that ends sessions'),
  }),

  ContactMessage: {
    kind: 'person',
    section: 'messages',
    shape: 'many',
    ownedBy: 'userId',
    // A visitor's message holds only the address typed with it, and no account: those rows are in no copy.
    addressField: 'email',
    onDelete: erase,
    fields: {
      // Given back: the `messageId` of each row of `replies` is this id, so the person can tell which conversation a reply is in.
      _id: yes,
      __v: BOOKKEEPING,
      userId: THE_PERSON,
      topic: yes,
      message: yes,
      state: yes,
      handledAt: yes,
      createdAt: yes,
      updatedAt: BOOKKEEPING,
      activityAt: yes,
      lastReplyBy: yes,
      readAt: yes,
      reopenedAt: yes,
      email: no(
        'the address a VISITOR typed, on a row with no account: nobody proved it is theirs, so it is in no copy; a signed-in sender has none (the address is read from the account)',
      ),
      handledBy: no("the operator's own account, not the person's"),
    },
  },
  // The conversation that follows a message of an account: the person's lines and the support's answers, all owned by the person.
  ContactReply: {
    kind: 'person',
    section: 'replies',
    shape: 'many',
    ownedBy: 'userId',
    onDelete: erase,
    fields: {
      _id: INTERNAL_ID,
      __v: BOOKKEEPING,
      userId: THE_PERSON,
      messageId: yes,
      author: yes,
      text: yes,
      createdAt: yes,
      operatorId: no(
        'the operator who answered: the person sees "התמיכה", and which operator it was is for the security log alone',
      ),
    },
  },

  AddPasswordGrant: {
    kind: 'security-state',
    ownedBy: 'userId',
    why: 'a single-use proof that lasts minutes; holds nothing about the person',
  },
  TwoFactorChallenge: {
    kind: 'security-state',
    ownedBy: 'userId',
    why: 'a single-use sign-in step that lasts minutes; holds nothing about the person',
  },

  MailOutbox: {
    kind: 'security-state',
    ownedBy: 'userId',
    why: 'a mail the engine owes the person, or sent to them within the last week (docs/engine.md, ADR-8): its kind, the id of what it is about, the moment of the event and the state of its delivery. No address and no words of the person - the letter is built when it is sent - and nothing the mail itself does not already say. It goes after a week, and with the account',
  },

  ClosedAccount: {
    kind: 'evidence',
    ownedBy: 'userId',
    why: 'the id and a keyed fingerprint of the address of an account that was deleted, kept with the consents and the log it connects to; written only once the account is gone from the copy',
  },

  AddressClaim: {
    kind: 'pre-account',
    addressField: 'email',
    why: 'a link mailed to an address that has no account of its own: the address and the stored form of the link, for an hour; it points at no account',
  },

  Bot: {
    kind: 'operator',
    why: "a strategy: the operator's product, public to every account",
    authoredBy: ['createdBy'],
  },
  Guide: {
    kind: 'operator',
    why: "the operator's connection guide",
    authoredBy: ['updatedBy'],
  },
  GuideImage: {
    kind: 'operator',
    why: "a picture in the operator's connection guide",
    authoredBy: ['createdBy'],
  },
  TimeframeList: {
    kind: 'operator',
    why: "the operator's list of time frames that a strategy's select offers",
    authoredBy: ['updatedBy'],
  },
  ExchangeHealth: {
    kind: 'operator',
    why: "the platform's own state: whether an exchange answers on a network; nothing about a person",
    authoredBy: [],
  },
  OpsHeartbeat: {
    kind: 'operator',
    why: "the platform's own state: when each loop of the worker last finished a pass and when the daily copy was first expected; nothing about a person",
    authoredBy: [],
  },
  OpsProblem: {
    kind: 'operator',
    why: "the platform's own state: what the monitoring found wrong and whether the operator was told; counts and names of exchanges, nothing about a person",
    authoredBy: [],
  },
  Signal: {
    kind: 'operator',
    why: "a strategy's signal, the same for every subscriber; what it did for a person is in their orders",
    authoredBy: [],
  },
};

/**
 * The collections whose rows are kept when an account is deleted, by model name. Pinned by the test to what
 * the privacy policy says is kept: a collection joins this list by a decision, not by accident.
 */
export const keptOnDelete = (): string[] =>
  Object.entries(PERSONAL_DATA_MAP)
    .filter(
      ([, rule]) => rule.kind === 'evidence' || (rule.kind === 'person' && !rule.onDelete.erase),
    )
    .map(([name]) => name);

/** The most rows of one list a copy holds, unless the map says less. */
export const DEFAULT_ROW_LIMIT = 20_000;

/** The fields of a collection that go into the person's copy, as database paths. */
export const exportedPaths = (rule: PersonalCollection): string[] =>
  Object.entries(rule.fields)
    .filter(([, field]) => field.export)
    .map(([path]) => path);

/**
 * Names that mark a credential. An exported path that matches fails the test, whatever the table
 * above says: a mistake in a classification should not be able to hand out a hash or a key.
 */
export const SECRET_LOOKING_PATH =
  /hash|secret|ciphertext|cipher|encrypt|sealed|password|apikey|key|salt|seed|otp|backup|recovery|token|credential|signature|cookie/i;
