import { describe, expect, it } from 'vitest';
import { CONTACT_TOPICS } from '@app/shared';
import { SECRET_IN_MESSAGE } from '../../api/messages.js';
import { isTopic, validateMessage, validateTopic } from './validation.js';

describe('validateTopic', () => {
  it('accepts each topic on the list and nothing else', () => {
    for (const topic of CONTACT_TOPICS) {
      expect(validateTopic(topic)).toBeUndefined();
      expect(isTopic(topic)).toBe(true);
    }
    for (const wrong of ['', 'Account', ' account', 'billing', '__proto__', 'toString']) {
      expect(validateTopic(wrong), wrong).toBe('נא לבחור נושא');
      expect(isTopic(wrong), wrong).toBe(false);
    }
  });
});

describe('validateMessage', () => {
  it('holds the boundaries of the length, after trimming', () => {
    expect(validateMessage('א'.repeat(9))).toContain('קצרה מדי');
    expect(validateMessage('א'.repeat(10))).toBeUndefined();
    expect(validateMessage('א'.repeat(2000))).toBeUndefined();
    expect(validateMessage('א'.repeat(2001))).toContain('ארוכה מדי');
    expect(validateMessage(`   ${'א'.repeat(9)}   `)).toContain('קצרה מדי');
    expect(validateMessage(' '.repeat(50))).toContain('קצרה מדי');
  });

  it('refuses something shaped like a key, with the reason', () => {
    expect(validateMessage(`המפתח שלי הוא ${'aB3dE6gH9jK2mN5pQ8sT1vW4yZ7cF0hL'}`)).toBe(
      SECRET_IN_MESSAGE,
    );
  });

  it('accepts an ordinary message, line breaks included', () => {
    expect(validateMessage('לא קיבלתי מייל\nגם אחרי עשר דקות')).toBeUndefined();
  });
});
