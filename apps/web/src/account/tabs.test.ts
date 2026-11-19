import { describe, expect, it } from 'vitest';
import { ACCOUNT_TABS, accountPath, tabFromSearch } from './tabs.js';

describe('the account page tabs', () => {
  it('are three, named by what a person came to do', () => {
    expect(ACCOUNT_TABS.map((tab) => tab.label)).toEqual(['פרטים וסיסמה', 'אבטחה', 'מידע ומחיקה']);
  });

  it('are read from the address, and anything that is not a tab is the first one', () => {
    expect(tabFromSearch('security')).toBe('security');
    expect(tabFromSearch('data')).toBe('data');
    expect(tabFromSearch('details')).toBe('details');
    expect(tabFromSearch(null)).toBe('details');
    expect(tabFromSearch('')).toBe('details');
    expect(tabFromSearch('SECURITY')).toBe('details');
    expect(tabFromSearch('settings')).toBe('details');
  });

  it('have an address each, and the first needs no query', () => {
    expect(accountPath()).toBe('/account');
    expect(accountPath('details')).toBe('/account');
    expect(accountPath('security')).toBe('/account?tab=security');
    expect(accountPath('data')).toBe('/account?tab=data');
  });
});
