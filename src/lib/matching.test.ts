import { describe, expect, it } from 'vitest';
import { clueSimilarity, findMatches, scorePair } from './matching';
import type { ItemReport } from './types';

function report(overrides: Partial<ItemReport> = {}): ItemReport {
  return {
    id: 'case-a', type: 'lost', title: 'Black AirPods Pro case', category: 'Electronics',
    description: 'Charging case with one left earbud and a blue star sticker inside the lid.',
    location: 'T-Hub, Hitec City', occurredAt: '2026-12-09', createdAt: '2026-12-09T08:00:00.000Z',
    status: 'open', ...overrides,
  };
}

describe('intelligent match ranking', () => {
  it('ranks a similar opposite-side report using synonyms, clues, place, and date', () => {
    const lost = report();
    const found = report({
      id: 'case-b', type: 'found', title: 'Black wireless earbuds case',
      description: 'Black case with left earbud and a blue star sticker inside the lid.',
      location: 'Raheja Mindspace, Hitec City', occurredAt: '2026-12-10',
    });
    expect(scorePair(lost, found)).toBeGreaterThanOrEqual(70);
    expect(findMatches(lost, [lost, found])[0]?.item.id).toBe(found.id);
  });

  it('does not offer same-side items as matches', () => {
    const first = report();
    const second = report({ id: 'case-b', title: 'Black earbud case' });
    expect(findMatches(first, [first, second])).toEqual([]);
  });

  it('gives exact private clues a stronger verification signal', () => {
    expect(clueSimilarity('Blue star sticker inside the lid', 'Blue star sticker inside the lid')).toBe(1);
    expect(clueSimilarity('A red ribbon', 'Blue star sticker')).toBeLessThan(0.35);
  });
});
