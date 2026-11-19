import { describe, expect, it } from 'vitest';
import { HELP_GROUPS } from '../../help/content.js';
import { questionsWord } from '../../help/pageContent.js';
import { GROUP_ICONS, iconOfGroup } from './groupIcons.js';

describe('the pictures of the help groups', () => {
  it('has a picture for every group, and none for a group that does not exist', () => {
    expect(Object.keys(GROUP_ICONS).sort()).toEqual(HELP_GROUPS.map((group) => group.id).sort());
  });

  it('gives a group nobody drew a picture for the information circle, never nothing', () => {
    expect(iconOfGroup('a-group-added-later')).toBe(GROUP_ICONS['how']);
  });
});

describe('questionsWord', () => {
  it('says one question as "שאלה אחת" and the rest as a number and "שאלות"', () => {
    expect(questionsWord(1)).toBe('שאלה אחת');
    expect(questionsWord(3)).toBe('3 שאלות');
    expect(questionsWord(6)).toBe('6 שאלות');
  });
});
