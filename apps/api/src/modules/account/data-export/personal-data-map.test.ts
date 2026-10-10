import mongoose, { Schema } from 'mongoose';
import { describe, expect, it } from 'vitest';
import '../../../platform/db/models.js';
import {
  keptOnDelete,
  PERSONAL_DATA_MAP,
  SECRET_LOOKING_PATH,
  type FieldRule,
  type PersonalCollection,
} from './personal-data-map.js';

/**
 * The tripwire of docs/personal-data.md: every collection and every field of the database is written
 * down in the map, so nothing reaches a person's file - or is forgotten when an account is deleted -
 * by accident. A failure here means a model or a field was added: classify it in the map.
 */

const yes: FieldRule = { export: true };
const no = (why = 'because'): FieldRule => ({ export: false, why });

/**
 * Everything wrong with how `fields` classifies `schema`, as sentences. Empty when the map is sound.
 * Kept apart from the real models so that each kind of mistake can be shown to be caught.
 */
const problemsOf = (schema: Schema, fields: Readonly<Record<string, FieldRule>>): string[] => {
  const problems: string[] = [];
  const matched = new Set<string>();

  const visit = (inner: Schema, prefix: string, hiddenAbove: boolean): void => {
    inner.eachPath((path, type) => {
      const full = prefix + path;
      // `select: false` in the options, or set on the path afterwards (`schema.path(x).select(false)`).
      const hidden =
        hiddenAbove ||
        (type.options as { select?: boolean }).select === false ||
        (type as { selected?: boolean }).selected === false;
      const sub = (type as { schema?: Schema }).schema;
      const rule = fields[full];

      // A Map lists its values as a path of their own (`dictionary.$*`): under a path the map classified,
      // so the classification of the parent is the decision for them.
      if (rule === undefined && Object.keys(fields).some((known) => full.startsWith(`${known}.`))) {
        return;
      }
      if (rule === undefined) {
        // Only a subdocument may be left to its children; a leaf nobody named is a field nobody decided on.
        if (sub === undefined) problems.push(`${full}: not classified`);
        else visit(sub, `${full}.`, hidden);
        return;
      }
      matched.add(full);
      if (!rule.export) return;
      // An exported field is ONE value. A subdocument, a list of them or a free-form object is exported
      // whole by the projection, children the map never looked at included.
      if (sub !== undefined)
        problems.push(`${full}: exported as a whole subdocument or list of them`);
      const inner = (type as { embeddedSchemaType?: { instance?: string } }).embeddedSchemaType;
      if (type.instance === 'Mixed' || type.instance === 'Map' || inner?.instance === 'Mixed') {
        problems.push(`${full}: free-form (Mixed, a Map or a list of them), cannot be certified`);
      }
      if (hidden) problems.push(`${full}: hidden by the schema (select: false) yet exported`);
      if (SECRET_LOOKING_PATH.test(full)) problems.push(`${full}: looks like a credential`);
    });
  };
  visit(schema, '', false);

  for (const [path, rule] of Object.entries(fields)) {
    if (!matched.has(path)) problems.push(`${path}: a rule that matches no field`);
    if (!rule.export && rule.why.trim() === '') problems.push(`${path}: kept out without a reason`);
  }
  return problems;
};

const models = (): [string, Schema][] =>
  Object.entries(mongoose.models).map(([name, model]) => [name, model.schema]);

const personal = (): [string, PersonalCollection, Schema][] =>
  models().flatMap(([name, schema]) => {
    const rule = PERSONAL_DATA_MAP[name];
    return rule?.kind === 'person'
      ? [[name, rule, schema] as [string, PersonalCollection, Schema]]
      : [];
  });

describe('the check itself - each kind of mistake is caught', () => {
  const synthetic = new Schema(
    {
      name: String,
      secret: { type: String, select: false },
      nested: new Schema({ a: String, b: { type: String, select: false } }, { _id: false }),
      free: Schema.Types.Mixed,
      freeList: [Schema.Types.Mixed],
      dictionary: { type: Map, of: String },
      list: [new Schema({ x: String }, { _id: false })],
      tags: [String],
    },
    { _id: false },
  );
  const sound: Record<string, FieldRule> = {
    name: yes,
    secret: no(),
    'nested.a': yes,
    'nested.b': no(),
    free: no(),
    freeList: no(),
    dictionary: no(),
    list: no(),
    tags: yes,
  };

  it('passes a sound classification', () => {
    expect(problemsOf(synthetic, sound)).toEqual([]);
  });

  it('catches a field nobody classified, also inside a subdocument', () => {
    const { name: _name, ...withoutName } = sound;
    expect(problemsOf(synthetic, withoutName)).toEqual(['name: not classified']);
    const { 'nested.b': _b, ...withoutChild } = sound;
    expect(problemsOf(synthetic, withoutChild)).toEqual(['nested.b: not classified']);
  });

  it('catches a rule that matches no field', () => {
    expect(problemsOf(synthetic, { ...sound, ghost: yes })).toEqual([
      'ghost: a rule that matches no field',
    ]);
  });

  it('catches a field kept out without saying why', () => {
    expect(problemsOf(synthetic, { ...sound, secret: no('  ') })).toEqual([
      'secret: kept out without a reason',
    ]);
  });

  it('catches a field the schema hides, and one that looks like a credential', () => {
    const problems = problemsOf(synthetic, { ...sound, secret: yes });
    expect(problems).toContain('secret: hidden by the schema (select: false) yet exported');
    expect(problems).toContain('secret: looks like a credential');
  });

  it('catches a whole subdocument exported - its hidden children would go with it', () => {
    const { 'nested.a': _a, 'nested.b': _b, ...rest } = sound;
    expect(problemsOf(synthetic, { ...rest, nested: yes })).toEqual([
      'nested: exported as a whole subdocument or list of them',
    ]);
  });

  it('catches a list of subdocuments, and a free-form object, exported whole', () => {
    expect(problemsOf(synthetic, { ...sound, list: yes })).toEqual([
      'list: exported as a whole subdocument or list of them',
    ]);
    expect(problemsOf(synthetic, { ...sound, free: yes })).toEqual([
      'free: free-form (Mixed, a Map or a list of them), cannot be certified',
    ]);
  });

  it('catches a list of free-form objects, and a Map', () => {
    expect(problemsOf(synthetic, { ...sound, freeList: yes })).toEqual([
      'freeList: free-form (Mixed, a Map or a list of them), cannot be certified',
    ]);
    expect(problemsOf(synthetic, { ...sound, dictionary: yes })).toEqual([
      'dictionary: free-form (Mixed, a Map or a list of them), cannot be certified',
    ]);
  });

  it('catches a field hidden after the schema was written, not only in its options', () => {
    const late = new Schema({ visible: String, hiddenLater: String });
    late.path('hiddenLater').select(false);
    expect(problemsOf(late, { visible: yes, hiddenLater: yes })).toContain(
      'hiddenLater: hidden by the schema (select: false) yet exported',
    );
  });

  it('knows the names of the credentials a person might add next', () => {
    for (const path of [
      'passwordHash',
      'apiKey',
      'recoveryCode',
      'otpSeed',
      'sessionCookie',
      'webhookSecret',
      'signingSalt',
      'sealedBox',
    ]) {
      expect(SECRET_LOOKING_PATH.test(path), path).toBe(true);
    }
    expect(SECRET_LOOKING_PATH.test('displayName')).toBe(false);
  });
});

describe('the map of personal data', () => {
  it('names every registered model, and nothing else', () => {
    expect(Object.keys(PERSONAL_DATA_MAP).sort()).toEqual(Object.keys(mongoose.models).sort());
  });

  it.each(personal())('%s: every field is classified soundly', (_name, rule, schema) => {
    expect(problemsOf(schema, rule.fields)).toEqual([]);
  });

  it('every collection is found by a field that exists', () => {
    for (const [name, schema] of models()) {
      const rule = PERSONAL_DATA_MAP[name];
      if (rule === undefined || rule.kind === 'operator') continue;
      expect(schema.path(rule.ownedBy), `${name}.${rule.ownedBy}`).toBeDefined();
    }
  });

  it('a collection a stranger can add rows to is capped', () => {
    // A failed sign-in is logged under the account it tried: the log grows without its owner.
    const audit = PERSONAL_DATA_MAP['AuditLog'];
    expect(audit?.kind === 'person' && audit.limit).toBeGreaterThan(0);
  });

  it("the operator's collections hold no pointer to an account but the author's", () => {
    for (const [name, schema] of models()) {
      const rule = PERSONAL_DATA_MAP[name];
      if (rule?.kind !== 'operator') continue;
      const pointers: string[] = [];
      schema.eachPath((path, type) => {
        if ((type.options as { ref?: string }).ref === 'User') pointers.push(path);
      });
      expect(
        pointers.filter((p) => !rule.authoredBy.includes(p)),
        `${name} points at an account: classify it as a person's collection, or name it in authoredBy`,
      ).toEqual([]);
      for (const author of rule.authoredBy) {
        expect(schema.path(author), `${name}.${author}`).toBeDefined();
      }
    }
  });

  it('an operator collection never has an owner field of its own', () => {
    for (const [name, schema] of models()) {
      const rule = PERSONAL_DATA_MAP[name];
      if (rule?.kind !== 'operator') continue;
      expect(schema.path('userId'), `${name} has a userId`).toBeUndefined();
      expect(schema.path('actorUserId'), `${name} has an actorUserId`).toBeUndefined();
    }
  });

  it('every collection of a person says what becomes of its rows when the account is deleted', () => {
    for (const [name, rule] of personal().map(([n, r]) => [n, r] as const)) {
      expect(rule.onDelete, `${name} has no onDelete`).toBeDefined();
      if (!rule.onDelete.erase) {
        expect(rule.onDelete.keepBecause.trim(), `${name} is kept without a reason`).not.toBe('');
      }
    }
  });

  it('keeps on deletion only what the privacy policy says it keeps', () => {
    // The consents and the security log (the evidence), and the fingerprint that connects them to a claim.
    // A collection joins this list by a decision - the policy text and the lawyer's review move with it.
    expect(keptOnDelete().sort()).toEqual(['AuditLog', 'ClosedAccount', 'Consent']);
  });

  it('erases the account itself, its bots and keys, its sessions and every link with it', () => {
    for (const name of [
      'User',
      'Connection',
      'Order',
      'RefreshSession',
      'EmailVerificationToken',
      'PasswordResetToken',
      'EmailChangeToken',
      'EmailChangeUndoToken',
      'DataExportToken',
      'DeleteAccountToken',
    ]) {
      const rule = PERSONAL_DATA_MAP[name];
      expect(rule?.kind === 'person' && rule.onDelete.erase, name).toBe(true);
    }
  });

  it('what is left of a deleted account holds an id, a fingerprint and a date - never the address', () => {
    const paths: string[] = [];
    mongoose.models['ClosedAccount']?.schema.eachPath((path) => paths.push(path));
    expect(paths.sort()).toEqual(['__v', '_id', 'closedAt', 'emailFingerprint', 'userId']);
  });
});
