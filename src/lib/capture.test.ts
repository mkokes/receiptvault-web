import { describe, expect, it } from 'vitest';
import { moveItem } from './capture';

describe('moveItem', () => {
  it('moves an item left or right while preserving the other items', () => {
    expect(moveItem(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'c', 'b']);
    expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
  });

  it('returns a copy without changing the order for invalid positions', () => {
    const items = ['a', 'b'];
    const result = moveItem(items, -1, 0);

    expect(result).toEqual(items);
    expect(result).not.toBe(items);
  });
});
