import { describe, expect, it } from 'vitest';
import { editDistance, suggestEmail } from './emailSuggestion.js';

describe('editDistance', () => {
  it.each([
    ['gmail.com', 'gmail.com', 0],
    ['gmai.com', 'gmail.com', 1],
    ['gmial.com', 'gmail.com', 1],
    ['gmaill.com', 'gmail.com', 1],
    ['gnail.com', 'gmail.com', 1],
    ['', 'abc', 3],
  ])('%s -> %s is %i', (a, b, distance) => {
    expect(editDistance(a, b)).toBe(distance);
  });
});

describe('suggestEmail', () => {
  it.each([
    ['dana@gmial.com', 'dana@gmail.com'],
    ['dana@gmai.com', 'dana@gmail.com'],
    ['dana@gmail.con', 'dana@gmail.com'],
    ['dana@gmail.co', 'dana@gmail.com'],
    ['dana@gmail.cmo', 'dana@gmail.com'],
    ['dana@gmal.com', 'dana@gmail.com'],
    ['dana@gamil.com', 'dana@gmail.com'],
    ['dana@hotmial.com', 'dana@hotmail.com'],
    ['dana@hotnail.com', 'dana@hotmail.com'],
    ['dana@outlok.com', 'dana@outlook.com'],
    ['dana@yaho.com', 'dana@yahoo.com'],
    ['dana@yahooo.com', 'dana@yahoo.com'],
    ['dana@icloud.co', 'dana@icloud.com'],
    ['dana@wala.co.il', 'dana@walla.co.il'],
    ['dana@walla.co.l', 'dana@walla.co.il'],
    ['dana@GMIAL.COM', 'dana@gmail.com'],
    ['  dana@gmial.com  ', 'dana@gmail.com'],
  ])('%s -> %s', (typed, suggestion) => {
    expect(suggestEmail(typed)).toBe(suggestion);
  });

  it('keeps the part before the @ exactly as typed', () => {
    expect(suggestEmail('Dana.K+work@gmial.com')).toBe('Dana.K+work@gmail.com');
  });

  it('fixes a slipped .com on any domain', () => {
    expect(suggestEmail('dana@example.con')).toBe('dana@example.com');
    expect(suggestEmail('dana@my-firm.vom')).toBe('dana@my-firm.com');
  });

  it.each([
    'dana@gmail.com',
    'dana@GMAIL.com',
    'dana@hotmail.com',
    'dana@walla.co.il',
    'dana@mail.com',
    'dana@gmx.com',
    'dana@me.com',
    'dana@hotmail.co.uk',
    'dana@yahoo.co.uk',
    'dana@example.com',
    'dana@company.co.il',
    'dana@my-firm.io',
    'dana@live.co.il',
    'dana@ymail.com',
    'dana@email.com',
    'dana@cloud.com',
    'dana@rocketmail.com',
    'dana@protonmail.ch',
    'dana@proton.ch',
    'dana@yahoo.co.in',
    'dana@yahoo.co.jp',
    'dana@yahoo.com.au',
    'dana@gmail.co.il',
    'dana@line.com',
    'dana@lime.com',
  ])('says nothing about %s', (typed) => {
    expect(suggestEmail(typed)).toBeUndefined();
  });

  it.each([
    '',
    '   ',
    'dana',
    'dana@',
    '@gmail.com',
    'dana@gmail',
    'dana@@gmial.com',
    'a@b@gmial.com',
  ])('says nothing for the unfinished or malformed %j', (typed) => {
    expect(suggestEmail(typed)).toBeUndefined();
  });

  it('does not suggest a country top level that only looks like a slip', () => {
    expect(suggestEmail('dana@example.cm')).toBeUndefined();
    expect(suggestEmail('dana@example.om')).toBeUndefined();
  });

  it('is not tempted by a domain too far from every provider', () => {
    expect(suggestEmail('dana@gmx.org')).toBeUndefined();
    expect(suggestEmail('dana@googlemail.com')).toBeUndefined();
  });
});
