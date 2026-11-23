import mongoose, { Types } from 'mongoose';
import { BotModel } from '../../bots/bot.model.js';
import { UserModel } from '../../users/user.model.js';
import {
  DEFAULT_ROW_LIMIT,
  exportedPaths,
  PERSONAL_DATA_MAP,
  type PersonalCollection,
} from './personal-data-map.js';

/** What the person is told at the top of the file. The file itself is read by machines: English keys. */
export const EXPORT_ABOUT =
  'זהו עותק של המידע האישי ששמור עליכם באתר, נכון לתאריך ההפקה. שמות השדות באנגלית כדי שאפשר יהיה לקרוא את הקובץ במחשב. ' +
  'הקובץ אינו כולל סודות: הסיסמה, מפתחות ה-API של הבורסה, סוד האימות הדו-שלבי וקודי הגיבוי אינם נמסרים לעולם, וגם לא הנתונים הפנימיים של האבטחה. ' +
  'הוא אינו כולל את התוכן הכללי של האתר (אסטרטגיות, מדריכים ואיתותים), שאינו מידע עליך. ' +
  'בשדה securityLog יש את הפעולות שנרשמו בחשבון, בלי הפירוט החופשי שלהן ובלי כתובות IP ודפדפנים, שעשויים להיות של אדם אחר שניסה את החשבון. ' +
  'כתובות ה-IP והדפדפנים שלכם עצמכם נמצאים ב-devices וב-consents. ' +
  'בשדה proposals יש את ההצעות שקיבל כל בוט במצב ידני, מה החלטתם עליהן ומתי. ' +
  'בשדה replies יש את ההודעות שנכתבו בתוך הפניות שלכם, שלכם ושל התמיכה, ו-messageId מקשר כל אחת לפנייה שלה ב-messages (לשדה id שלה). מי מהתמיכה ענה אינו בקובץ. ' +
  'לשאלות על המידע, פנו לכתובת הפרטיות שבמדיניות הפרטיות.';

/** The sections of the file, in order. Every one is always present, empty when there is nothing. */
const LIST_SECTIONS = [
  'bots',
  'orders',
  'proposals',
  'consents',
  'devices',
  'securityLog',
  'emailLinks',
  'messages',
  'replies',
] as const;

type Row = Record<string, unknown>;

/** Dates as ISO strings, ids as hex: what a JSON file can carry. */
const plain = (value: unknown): unknown => {
  if (value instanceof Types.ObjectId) return value.toHexString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(plain);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, plain(inner)]));
  }
  return value;
};

/** The rows of one collection that belong to the person - only the fields the map exports. */
const rowsOf = async (
  modelName: string,
  rule: PersonalCollection,
  userId: Types.ObjectId,
): Promise<{ readonly rows: Row[]; readonly truncated: boolean }> => {
  const paths = exportedPaths(rule);
  // Inclusion only: a field that is not listed cannot come back, whatever the schema says. `_id`
  // comes by default and is switched off when the map keeps it out.
  const projection: Record<string, 0 | 1> = Object.fromEntries(paths.map((path) => [path, 1]));
  if (!paths.includes('_id')) projection['_id'] = 0;

  const model = mongoose.model(modelName);
  const query = model.find({ [rule.ownedBy]: userId }, projection);
  // A list is capped: the NEWEST rows are kept, and one more is asked for to know that it was cut.
  const limit = rule.shape === 'many' ? (rule.limit ?? DEFAULT_ROW_LIMIT) : undefined;
  const found = (await (limit === undefined
    ? query.lean()
    : query
        .sort({ createdAt: -1 })
        .limit(limit + 1)
        .lean())) as unknown as Row[];
  const truncated = limit !== undefined && found.length > limit;
  const kept = truncated ? found.slice(0, limit) : found;
  return {
    truncated,
    rows: kept.map((row) => {
      const { _id, ...rest } = row;
      return plain(_id === undefined ? rest : { id: _id, ...rest }) as Row;
    }),
  };
};

const byCreation = (a: Row, b: Row): number =>
  String(a['createdAt'] ?? '').localeCompare(String(b['createdAt'] ?? ''));

/** Each bot with the name of its strategy, which a bare id would not tell the reader. */
const withStrategyNames = async (bots: Row[]): Promise<Row[]> => {
  const ids = bots.map((bot) => bot['botId']).filter((id): id is string => typeof id === 'string');
  if (ids.length === 0) return bots;
  const strategies = await BotModel.find({ _id: { $in: ids } })
    .select('key name')
    .lean();
  const named = new Map(strategies.map((s) => [s._id.toHexString(), { key: s.key, name: s.name }]));
  return bots.map((bot) => {
    const strategy = typeof bot['botId'] === 'string' ? named.get(bot['botId']) : undefined;
    return strategy === undefined ? bot : { ...bot, strategy };
  });
};

export interface PersonalDataExport {
  readonly about: string;
  readonly generatedAt: string;
  /** The sections that hold only the newest rows (see `limit` in the map). Empty for nearly everyone. */
  readonly truncated: string[];
  readonly account: Row;
  readonly [section: string]: unknown;
}

/**
 * A copy of what the site holds about one person, built from `PERSONAL_DATA_MAP` and nothing else.
 * Secrets are not in it because the map says so, not because someone remembered to strip them.
 */
export const buildPersonalDataExport = async (
  userId: Types.ObjectId,
  now: Date = new Date(),
): Promise<PersonalDataExport> => {
  const lists = new Map<string, Row[]>(LIST_SECTIONS.map((section) => [section, []]));
  let account: Row = {};
  const truncated: string[] = [];

  for (const [modelName, rule] of Object.entries(PERSONAL_DATA_MAP)) {
    if (rule.kind !== 'person') continue;
    const { rows, truncated: cut } = await rowsOf(modelName, rule, userId);
    if (cut) truncated.push(rule.section);
    if (rule.shape === 'one') {
      account = rows[0] ?? {};
      continue;
    }
    const labelled =
      rule.label === undefined ? rows : rows.map((r) => ({ kind: rule.label, ...r }));
    const section = lists.get(rule.section);
    if (section === undefined)
      throw new Error(`The map names a section the file has no place for: ${rule.section}`);
    section.push(...labelled);
  }

  // Whether the account has a password is said, never the hash.
  const hasPassword =
    (await UserModel.exists({ _id: userId, passwordHash: { $type: 'string' } })) !== null;

  const file: Record<string, unknown> = {
    about: EXPORT_ABOUT,
    generatedAt: now.toISOString(),
    truncated,
    account: { ...account, hasPassword },
  };
  for (const section of LIST_SECTIONS) {
    const rows = [...(lists.get(section) ?? [])].sort(byCreation);
    file[section] = section === 'bots' ? await withStrategyNames(rows) : rows;
  }
  return file as unknown as PersonalDataExport;
};
