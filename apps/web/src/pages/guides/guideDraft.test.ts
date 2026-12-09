import { describe, expect, it } from 'vitest';
import { GUIDE_LIMITS, type GuideBlock } from '@app/shared';
import {
  countBlocks,
  insertBlockAfter,
  moveItem,
  newId,
  removeAt,
  replaceAt,
} from './guideDraft.js';

describe('newId', () => {
  it('is unique across many calls and acceptable to the shared schema', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => newId()));
    expect(ids.size).toBe(1000);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]{1,40}$/);
  });
});

describe('moveItem', () => {
  it('moves an item up or down by one, without changing the original', () => {
    const list = ['a', 'b', 'c'];
    expect(moveItem(list, 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(list, 1, 1)).toEqual(['a', 'c', 'b']);
    expect(list).toEqual(['a', 'b', 'c']);
  });

  it('leaves the list alone at either end or for an index that does not exist', () => {
    expect(moveItem(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
    expect(moveItem(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
    expect(moveItem(['a', 'b'], 5, -1)).toEqual(['a', 'b']);
    expect(moveItem([], 0, 1)).toEqual([]);
  });
});

describe('removeAt / replaceAt', () => {
  it('removes or replaces exactly one item, in a copy', () => {
    const list = ['a', 'b', 'c'];
    expect(removeAt(list, 1)).toEqual(['a', 'c']);
    expect(replaceAt(list, 2, 'z')).toEqual(['a', 'b', 'z']);
    expect(list).toEqual(['a', 'b', 'c']);
  });

  it('does nothing for an index that does not exist', () => {
    expect(removeAt(['a'], 3)).toEqual(['a']);
    expect(replaceAt(['a'], 3, 'z')).toEqual(['a']);
  });
});

describe('insertBlockAfter', () => {
  const para = (id: string): GuideBlock => ({ id, type: 'paragraph', text: id });
  const ids = (blocks: readonly GuideBlock[]): string[] => blocks.map((block) => block.id);

  it('puts the new block right after the one it follows, at the start, in the middle or at the end', () => {
    const list = [para('a'), para('b'), para('c')];
    expect(ids(insertBlockAfter(list, 'a', para('x')))).toEqual(['a', 'x', 'b', 'c']);
    expect(ids(insertBlockAfter(list, 'b', para('x')))).toEqual(['a', 'b', 'x', 'c']);
    expect(ids(insertBlockAfter(list, 'c', para('x')))).toEqual(['a', 'b', 'c', 'x']);
  });

  it('adds at the end of the step when it follows no block, and into an empty step', () => {
    expect(ids(insertBlockAfter([para('a'), para('b')], null, para('x')))).toEqual(['a', 'b', 'x']);
    expect(ids(insertBlockAfter([], null, para('x')))).toEqual(['x']);
  });

  it('adds at the end when the block it was to follow is gone (moved away, or removed while the picture was sent)', () => {
    expect(ids(insertBlockAfter([para('a'), para('b')], 'gone', para('x')))).toEqual([
      'a',
      'b',
      'x',
    ]);
  });

  it('keeps several in a row in the order they were added, each after the one before', () => {
    const first = insertBlockAfter([para('a'), para('b')], 'a', para('x1'));
    const second = insertBlockAfter(first, 'x1', para('x2'));
    expect(ids(insertBlockAfter(second, 'x2', para('x3')))).toEqual(['a', 'x1', 'x2', 'x3', 'b']);
  });

  it('changes nothing in a step that already holds the most the API takes', () => {
    const full = Array.from({ length: GUIDE_LIMITS.maxBlocksPerStep }, (_, i) => para(`p${i}`));
    expect(ids(insertBlockAfter(full, 'p3', para('x')))).toEqual(ids(full));
    expect(ids(insertBlockAfter(full, null, para('x')))).toEqual(ids(full));
  });

  it('works on a copy, and the list it was given stays as it was', () => {
    const list = [para('a'), para('b')];
    const next = insertBlockAfter(list, 'a', para('x'));
    expect(next).not.toBe(list);
    expect(ids(list)).toEqual(['a', 'b']);
  });
});

describe('countBlocks', () => {
  it('counts the paragraphs and the pictures of a step, apart', () => {
    expect(
      countBlocks({
        id: 's',
        title: 't',
        blocks: [
          { id: 'p1', type: 'paragraph', text: 'א' },
          { id: 'i1', type: 'image', imageId: 'a'.repeat(24), alt: 'ב' },
          { id: 'p2', type: 'paragraph', text: 'ג' },
        ],
      }),
    ).toEqual({ paragraphs: 2, images: 1 });
    expect(countBlocks({ id: 's', title: 't', blocks: [] })).toEqual({ paragraphs: 0, images: 0 });
  });
});
