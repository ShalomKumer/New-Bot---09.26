import { describe, expect, it } from 'vitest';
import { updatePreferencesSchema } from './account-preferences.js';

describe('updatePreferencesSchema', () => {
  it('takes the choice, true or false', () => {
    expect(updatePreferencesSchema.parse({ hideAmounts: true })).toEqual({ hideAmounts: true });
    expect(updatePreferencesSchema.parse({ hideAmounts: false })).toEqual({ hideAmounts: false });
  });

  it('refuses a missing choice, a word for a boolean and a field it does not know', () => {
    expect(updatePreferencesSchema.safeParse({}).success).toBe(false);
    expect(updatePreferencesSchema.safeParse({ hideAmounts: 'true' }).success).toBe(false);
    expect(updatePreferencesSchema.safeParse({ hideAmounts: 1 }).success).toBe(false);
    expect(updatePreferencesSchema.safeParse({ hideAmounts: null }).success).toBe(false);
    expect(updatePreferencesSchema.safeParse({ hideAmounts: true, role: 'admin' }).success).toBe(
      false,
    );
  });
});
