import mongoose, { type Schema } from 'mongoose';
import { describe, expect, it } from 'vitest';
import '../../../platform/db/models.js';
import {
  exportedPaths,
  PERSONAL_DATA_MAP,
  SECRET_LOOKING_PATH,
  type PersonalCollection,
} from './personal-data-map.js';

/**
 * The tripwire of docs/personal-data.md: every collection and every field of the database is written
 * down in the map, so nothing reaches a person's file - or is forgotten when an account is deleted -
 * by accident. A failure here means a model or a field was added: classify it in the map.
 */

interface WalkedField {
  readonly path: string;
  readonly hidden: boolean;
}

/** Every path of a schema that the map's `fields` names, and the ones it does not name at all. */
const walk = (
  schema: Schema,
  fields: Readonly<Record<string, unknown>>,
  prefix = '',
  hiddenAbove = false,
): { readonly matched: WalkedField[]; readonly unclassified: string[] } => {
  const matched: WalkedField[] = [];
  const unclassified: string[] = [];
  schema.eachPath((path, type) => {
    const full = prefix + path;
    const hidden = hiddenAbove || (type.options as { select?: boolean }).select === false;
    if (full in fields) {
      matched.push({ path: full, hidden });
      return;
    }
    const sub = (type as { schema?: Schema }).schema;
    if (sub === undefined) {
      unclassified.push(full);
      return;
    }
    const inner = walk(sub, fields, `${full}.`, hidden);
    matched.push(...inner.matched);
    unclassified.push(...inner.unclassified);
  });
  return { matched, unclassified };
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

describe('the map of personal data', () => {
  it('names every registered model, and nothing else', () => {
    expect(Object.keys(PERSONAL_DATA_MAP).sort()).toEqual(Object.keys(mongoose.models).sort());
  });

  it.each(personal())(
    '%s: every field is classified, and no rule is left over',
    (_name, rule, schema) => {
      const { matched, unclassified } = walk(schema, rule.fields);
      expect(unclassified).toEqual([]);
      expect(Object.keys(rule.fields).filter((p) => !matched.some((m) => m.path === p))).toEqual(
        [],
      );
    },
  );

  it.each(personal())(
    '%s: a field the schema hides by default is never exported',
    (_name, rule, schema) => {
      const { matched } = walk(schema, rule.fields);
      const leaked = matched.filter((m) => m.hidden && rule.fields[m.path]?.export === true);
      expect(leaked.map((m) => m.path)).toEqual([]);
    },
  );

  it.each(personal())('%s: nothing that looks like a credential is exported', (_name, rule) => {
    expect(exportedPaths(rule).filter((p) => SECRET_LOOKING_PATH.test(p))).toEqual([]);
  });

  it.each(personal())('%s: every field that stays out says why', (_name, rule) => {
    for (const [path, field] of Object.entries(rule.fields)) {
      if (!field.export) expect(field.why.trim(), path).not.toBe('');
    }
  });

  it('every collection is found by a field that exists', () => {
    for (const [name, schema] of models()) {
      const rule = PERSONAL_DATA_MAP[name];
      if (rule === undefined || rule.kind === 'operator') continue;
      expect(schema.path(rule.ownedBy), `${name}.${rule.ownedBy}`).toBeDefined();
    }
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
      for (const author of rule.authoredBy)
        expect(schema.path(author), `${name}.${author}`).toBeDefined();
    }
  });

  it('a collection with a pointer to an account is never left out as the operator’s', () => {
    // The same fact from the other side: any model that refers to a User and is not in the person's
    // or the security collections must be an author's pointer, never an owner's.
    for (const [name, schema] of models()) {
      const rule = PERSONAL_DATA_MAP[name];
      if (rule?.kind !== 'operator') continue;
      expect(schema.path('userId'), `${name} has a userId`).toBeUndefined();
      expect(schema.path('actorUserId'), `${name} has an actorUserId`).toBeUndefined();
    }
  });
});
