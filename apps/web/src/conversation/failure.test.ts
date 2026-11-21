import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '../api/http.js';
import { SECRET_IN_MESSAGE } from '../api/messages.js';
import { failureOf } from './failure.js';

const api = (status: number, code: string) => new ApiError(status, code, 'SERVER TEXT');

describe('failureOf: the code decides, never the status', () => {
  it('turns the daily limit into the limit state - and only that code', () => {
    expect(failureOf(api(429, 'CONTACT_DAILY_LIMIT'), 'person')).toMatchObject({ kind: 'limit' });
    expect(failureOf(api(429, 'TOO_MANY_REQUESTS'), 'person').kind).toBe('alert');
  });

  it('keeps the two 503s apart: a reply that could not be recorded and the service itself', () => {
    const notRecorded = failureOf(api(503, 'REPLY_NOT_RECORDED'), 'support');
    const unavailable = failureOf(api(503, 'SERVICE_UNAVAILABLE'), 'support');

    expect(notRecorded.text).toMatch(/יומן האבטחה/);
    expect(unavailable.text).not.toMatch(/יומן האבטחה/);
    expect(unavailable.text).toMatch(/^התשובה לא נשלחה/);
  });

  it('says a key-shaped text is an error of the field, in the words of the side', () => {
    expect(failureOf(api(400, 'CONTACT_LOOKS_LIKE_SECRET'), 'person')).toEqual({
      kind: 'secret',
      text: SECRET_IN_MESSAGE,
    });
    expect(failureOf(api(400, 'CONTACT_LOOKS_LIKE_SECRET'), 'support').text).toMatch(/^בתשובה/);
  });

  it('marks a conversation closed under the writer, so the page can load it again', () => {
    expect(failureOf(api(409, 'CONTACT_THREAD_CLOSED'), 'support')).toMatchObject({
      kind: 'closed',
    });
  });

  it('says that a conversation that cannot be written in is a mail matter', () => {
    const none = failureOf(api(409, 'CONTACT_NO_THREAD'), 'support');
    expect(none.kind).toBe('alert');
    expect(none.text).toMatch(/במייל/);
  });

  it('says the text stays in the box for the other reasons, and names the side', () => {
    const offline = failureOf(new NetworkError(), 'person');
    expect(offline).toMatchObject({ kind: 'alert' });
    expect(offline.text).toMatch(/^ההודעה לא נשלחה: אין חיבור לשרת/);
    expect(offline.text).toMatch(/נשאר בתיבה/);
    expect(failureOf(new Error('boom'), 'support').text).toMatch(/^התשובה לא נשלחה/);
  });

  it('never shows the server’s own text', () => {
    for (const code of [
      'CONTACT_DAILY_LIMIT',
      'REPLY_NOT_RECORDED',
      'CONTACT_THREAD_CLOSED',
      'X',
    ]) {
      expect(failureOf(api(500, code), 'person').text).not.toMatch(/SERVER/);
    }
  });
});
