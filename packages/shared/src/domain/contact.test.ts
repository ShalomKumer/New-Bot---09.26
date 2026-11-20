import { describe, expect, it } from 'vitest';
import {
  CONTACT_MESSAGE_MAX_LENGTH,
  CONTACT_MESSAGE_MIN_LENGTH,
  CONTACT_TOPICS,
  contactMessageSchema,
  contactReplySchema,
  contactTopicSchema,
  looksLikeSecret,
  THREAD_AUTHORS,
} from './contact.js';

describe('contactTopicSchema', () => {
  it('has the topic accessibility, before "other" (iron rule A6: the statement sends people to it)', () => {
    expect(contactTopicSchema.safeParse('accessibility').success).toBe(true);
    expect(CONTACT_TOPICS.indexOf('accessibility')).toBeLessThan(CONTACT_TOPICS.indexOf('other'));
    expect(CONTACT_TOPICS.at(-1)).toBe('other');
  });

  it('accepts the listed topics and nothing else', () => {
    for (const topic of CONTACT_TOPICS)
      expect(contactTopicSchema.safeParse(topic).success).toBe(true);
    for (const wrong of ['', 'Account', 'account ', 'billing', '$ne', 'other\n']) {
      expect(contactTopicSchema.safeParse(wrong).success).toBe(false);
    }
  });
});

describe('contactMessageSchema', () => {
  const lengthOf = (n: number): string => 'א'.repeat(n);

  it('trims, and holds the boundaries of the length', () => {
    expect(contactMessageSchema.parse(`  ${lengthOf(CONTACT_MESSAGE_MIN_LENGTH)}  `)).toBe(
      lengthOf(CONTACT_MESSAGE_MIN_LENGTH),
    );
    expect(contactMessageSchema.safeParse(lengthOf(CONTACT_MESSAGE_MIN_LENGTH - 1)).success).toBe(
      false,
    );
    expect(contactMessageSchema.safeParse(lengthOf(CONTACT_MESSAGE_MAX_LENGTH)).success).toBe(true);
    expect(contactMessageSchema.safeParse(lengthOf(CONTACT_MESSAGE_MAX_LENGTH + 1)).success).toBe(
      false,
    );
  });

  it('counts a message of spaces as empty', () => {
    expect(contactMessageSchema.safeParse(' '.repeat(50)).success).toBe(false);
  });

  it('keeps line breaks and tabs, and refuses every other control character', () => {
    expect(contactMessageSchema.safeParse('שורה ראשונה\nשורה שנייה\tעם טאב').success).toBe(true);
    expect(contactMessageSchema.safeParse('שורה ראשונה\r\nשורה שנייה').success).toBe(true);
    for (const bad of ['\u0000', '\u0007', '\u001b', '\u007f']) {
      expect(contactMessageSchema.safeParse(`שלום לכם, יש לי שאלה ${bad} על הבוט`).success).toBe(
        false,
      );
    }
  });

  it('refuses what changes the direction of the text around it, a line separator and a C1 control - but not a mark', () => {
    for (const bad of [
      '\u202a',
      '\u202b',
      '\u202c',
      '\u202d',
      '\u202e',
      '\u2066',
      '\u2067',
      '\u2068',
      '\u2069',
      '\u2028',
      '\u2029',
      '\u0085',
      '\u009f',
    ]) {
      expect(
        contactMessageSchema.safeParse(`שלום לכם, יש לי שאלה ${bad} על הבוט`).success,
        bad.codePointAt(0)?.toString(16),
      ).toBe(false);
    }
    // A left-to-right or right-to-left mark is ordinary in Hebrew text.
    expect(
      contactMessageSchema.safeParse('שלום לכם, יש לי שאלה \u200f על הבוט \u200e').success,
    ).toBe(true);
  });

  it('is a string: anything else fails, not coerced', () => {
    for (const wrong of [undefined, null, 1234567890, ['a'.repeat(20)], { $ne: 'x' }]) {
      expect(contactMessageSchema.safeParse(wrong).success).toBe(false);
    }
  });
});

describe('looksLikeSecret', () => {
  it('catches what an exchange key or a token looks like', () => {
    const key = 'vmPUZE6mv9SD5VNHk4HlWFsOr6aKE2zvsw0MuIgwCIPy6utIco14y7Ju91duEh8A';
    expect(looksLikeSecret(key)).toBe(true);
    expect(looksLikeSecret(`המפתח שלי הוא ${key} ואין לי בוט`)).toBe(true);
    expect(looksLikeSecret('abc_DEF-ghi_JKL-mno_PQR-stu_VWX-yz0123')).toBe(true);
    expect(looksLikeSecret('0123456789012345678901234567890123a')).toBe(true);
  });

  it('does not take a sentence, a short code or an address for one', () => {
    expect(looksLikeSecret('לא קיבלתי את המייל לאימות הכתובת, גם אחרי כמה דקות')).toBe(false);
    expect(looksLikeSecret('הקוד שלי הוא 123456')).toBe(false);
    expect(looksLikeSecret('שלחו לי ל-someone@example.com בבקשה')).toBe(false);
    expect(looksLikeSecret('a1'.repeat(15))).toBe(false);
    expect(looksLikeSecret('a1'.repeat(15) + ' ' + 'b2'.repeat(15))).toBe(false);
  });

  it('counts a run of 32 as a key and a run of 31 as not', () => {
    expect(looksLikeSecret('x1'.repeat(16))).toBe(true);
    expect(looksLikeSecret('x1'.repeat(15) + 'x')).toBe(false);
  });

  it('does not take a line of dashes, a row of underscores or a long word for a key: a key has a letter and a digit', () => {
    expect(looksLikeSecret('-'.repeat(60))).toBe(false);
    expect(looksLikeSecret('_'.repeat(40))).toBe(false);
    expect(looksLikeSecret('a'.repeat(40))).toBe(false);
    expect(looksLikeSecret('1'.repeat(40))).toBe(false);
    expect(looksLikeSecret('-'.repeat(20) + '_'.repeat(20))).toBe(false);
    // ...but a run that has both is one, however it is padded.
    expect(looksLikeSecret('-'.repeat(20) + 'a1' + '-'.repeat(20))).toBe(true);
  });

  it('looks at every run, not only the first', () => {
    expect(looksLikeSecret('-'.repeat(40) + ' ' + 'k9'.repeat(20))).toBe(true);
  });
});

describe('contactReplySchema', () => {
  it('takes a reply of one word, which a first message could not be', () => {
    expect(contactReplySchema.parse('  תודה  ')).toBe('תודה');
    expect(contactReplySchema.parse('כן')).toBe('כן');
    expect(contactMessageSchema.safeParse('תודה').success).toBe(false);
  });

  it('refuses an empty reply and one of spaces, and holds the longest length of a message', () => {
    expect(contactReplySchema.safeParse('').success).toBe(false);
    expect(contactReplySchema.safeParse(' \n\t ').success).toBe(false);
    expect(contactReplySchema.safeParse('א'.repeat(CONTACT_MESSAGE_MAX_LENGTH)).success).toBe(true);
    expect(contactReplySchema.safeParse('א'.repeat(CONTACT_MESSAGE_MAX_LENGTH + 1)).success).toBe(
      false,
    );
  });

  it('keeps the text rules of a message: line breaks yes, controls and direction changes no', () => {
    expect(contactReplySchema.safeParse('שורה\nשורה').success).toBe(true);
    for (const bad of ['\u0000', '\u001b', '\u202e', '\u2066', '\u2028', '\u0085']) {
      expect(contactReplySchema.safeParse(`תודה ${bad} רבה`).success).toBe(false);
    }
  });

  it('is a string: anything else fails, not coerced', () => {
    for (const wrong of [undefined, null, 7, ['תודה'], { $ne: 'x' }]) {
      expect(contactReplySchema.safeParse(wrong).success).toBe(false);
    }
  });
});

describe('THREAD_AUTHORS', () => {
  it('is the person and the support - never an operator by name', () => {
    expect([...THREAD_AUTHORS]).toEqual(['person', 'support']);
  });
});
