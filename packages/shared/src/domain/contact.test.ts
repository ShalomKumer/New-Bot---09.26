import { describe, expect, it } from 'vitest';
import {
  CONTACT_MESSAGE_MAX_LENGTH,
  CONTACT_MESSAGE_MIN_LENGTH,
  CONTACT_TOPICS,
  contactMessageSchema,
  contactTopicSchema,
  looksLikeSecret,
} from './contact.js';

describe('contactTopicSchema', () => {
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
    expect(looksLikeSecret('0123456789012345678901234567890123')).toBe(true);
  });

  it('does not take a sentence, a short code or an address for one', () => {
    expect(looksLikeSecret('לא קיבלתי את המייל לאימות הכתובת, גם אחרי כמה דקות')).toBe(false);
    expect(looksLikeSecret('הקוד שלי הוא 123456')).toBe(false);
    expect(looksLikeSecret('שלחו לי ל-someone@example.com בבקשה')).toBe(false);
    expect(looksLikeSecret('a'.repeat(31))).toBe(false);
    expect(looksLikeSecret('a'.repeat(31) + ' ' + 'b'.repeat(31))).toBe(false);
  });

  it('counts a run of 32 as a key and a run of 31 as not', () => {
    expect(looksLikeSecret('x'.repeat(32))).toBe(true);
    expect(looksLikeSecret('x'.repeat(31))).toBe(false);
  });
});
