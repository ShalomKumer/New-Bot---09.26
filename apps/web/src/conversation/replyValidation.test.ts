import { describe, expect, it } from 'vitest';
import { SECRET_IN_MESSAGE } from '../api/messages.js';
import { secretWords, validateReply } from './replyValidation.js';

describe('validateReply', () => {
  it('lets a one-word reply through: a reply is not a first message, so there is no minimum of ten', () => {
    expect(validateReply('תודה', 'person')).toBeUndefined();
    expect(validateReply('א', 'support')).toBeUndefined();
  });

  it('asks for a text when there is none, and counts a text of spaces as none', () => {
    expect(validateReply('', 'person')).toBe('כתבו הודעה לפני השליחה');
    expect(validateReply('   \n  ', 'person')).toBe('כתבו הודעה לפני השליחה');
    expect(validateReply('', 'support')).toBe('כתבו תשובה לפני השליחה');
  });

  it('measures the limit on the trimmed text: 2,000 pass, 2,001 do not, and the sentence says the limit', () => {
    expect(validateReply(`  ${'א'.repeat(2000)}  `, 'person')).toBeUndefined();
    expect(validateReply('א'.repeat(2001), 'person')).toMatch(/ארוכה מדי.*2,000 תווים/);
    expect(validateReply('א'.repeat(2001), 'support')).toMatch(/^התשובה ארוכה מדי/);
  });

  it('refuses a control character and a character that changes the direction of the text', () => {
    expect(validateReply('שלום\u0000', 'person')).toMatch(/תווים שאי אפשר לשלוח/);
    expect(validateReply('שלום ‮ דנה', 'support')).toMatch(/^בתשובה יש תווים/);
  });

  it('keeps a line break and a tab: they are text', () => {
    expect(validateReply('שורה\nשורה\tשורה', 'person')).toBeUndefined();
  });

  it('refuses a text shaped like a key, in the words of the side that wrote it', () => {
    const key = `קח ${'aB3'.repeat(12)}`;
    expect(validateReply(key, 'person')).toBe(SECRET_IN_MESSAGE);
    expect(validateReply(key, 'support')).toBe(secretWords('support'));
    expect(secretWords('support')).not.toBe(SECRET_IN_MESSAGE);
  });
});
