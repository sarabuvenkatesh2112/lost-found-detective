import { describe, expect, it } from 'vitest';
import {
  clueSimilarity, confidenceLabel, findMatches, getConfidenceTier, scorePair,
} from './matching';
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
  it('ranks an exact specific item type and explains matching clues', () => {
    const lost = report();
    const found = report({
      id: 'case-b', type: 'found', title: 'Black wireless earbuds case',
      description: 'Black case with left earbud and a blue star sticker inside the lid.',
      location: 'Raheja Mindspace, Hitec City', occurredAt: '2026-12-10',
    });
    const match = findMatches(lost, [lost, found])[0];
    expect(scorePair(lost, found)).toBeGreaterThanOrEqual(78);
    expect(match?.item.id).toBe(found.id);
    expect(match?.confidence).toBe('strong');
    expect(match?.reasons).toContain('Same item type: earbuds');
    expect(match?.reasons.some((reason) => reason.startsWith('Same color:') && reason.includes('black'))).toBe(true);
    expect(match?.reasons.some((reason) => reason.startsWith('Nearby location:'))).toBe(true);
    expect(match?.reasons).toContain('Dates are close');
  });

  it('rejects an HP computer mouse versus an earbuds case even when both are Electronics', () => {
    const mouse = report({
      id: 'hp-mouse', title: 'HP computer mouse', category: 'Electronics',
      description: 'Black wireless optical mouse with a red scroll wheel and textured grip.',
      location: 'T-Hub, Hitec City', occurredAt: '2026-12-10',
    });
    const earbuds = report({
      id: 'found-earbuds', type: 'found', title: 'Black wireless earbuds case', category: 'Electronics',
      description: 'Black wireless charging case with the left earbud inside.',
      location: 'T-Hub, Hitec City', occurredAt: '2026-12-10',
    });

    expect(scorePair(mouse, earbuds)).toBeLessThan(20);
    expect(findMatches(mouse, [mouse, earbuds])).toEqual([]);
    expect(findMatches(mouse, [mouse, earbuds], 0)[0]?.cautions).toContain('Different item types: computer mouse vs earbuds');
  });

  it('uses brand, color, physical features, location, and date as separate evidence', () => {
    const lost = report({
      id: 'hp-mouse-lost', title: 'Black HP computer mouse', category: 'Electronics',
      description: 'Wireless optical mouse with a red scroll wheel and textured side grip.',
      location: 'T-Hub, Hitec City', occurredAt: '2026-12-10',
    });
    const sameBrand = report({
      id: 'hp-mouse-found', type: 'found', title: 'HP black wireless mouse', category: 'Electronics',
      description: 'Optical HP mouse with a red scroll wheel and textured side grip.',
      location: 'Mindspace, Hitec City', occurredAt: '2026-12-10',
    });
    const differentBrand = report({
      ...sameBrand, id: 'logitech-mouse-found', title: 'Logitech black wireless mouse',
      description: 'Optical Logitech mouse with a red scroll wheel and textured side grip.',
    });

    const match = findMatches(lost, [lost, sameBrand])[0];
    expect(match?.reasons).toContain('Same item type: computer mouse');
    expect(match?.reasons).toContain('Same brand: HP');
    expect(match?.reasons.some((reason) => reason.startsWith('Same color:') && reason.includes('black'))).toBe(true);
    expect(match?.reasons.some((reason) => reason.startsWith('Shared detail:'))).toBe(true);
    expect(match?.reasons.some((reason) => reason.startsWith('Nearby location:'))).toBe(true);
    expect(match?.reasons).toContain('Dates are close');

    const brandMismatch = findMatches(lost, [lost, differentBrand])[0];
    expect(brandMismatch?.score).toBeLessThan(match?.score ?? 100);
    expect(brandMismatch?.cautions).toContain('Brand differs: HP vs Logitech');
  });

  it('labels low-confidence overlap as a weak clue, not a likely match', () => {
    const first = report({
      id: 'unknown-a', title: 'Mystery electronic device', description: '',
      location: 'Somewhere', occurredAt: '2026-12-10',
    });
    const second = report({
      id: 'unknown-b', type: 'found', title: 'Mystery electronic device', description: '',
      location: 'Somewhere', occurredAt: '2026-12-10',
    });
    const result = findMatches(first, [first, second])[0];
    expect(result).toBeDefined();
    expect(result?.score).toBeLessThan(52);
    expect(result?.confidence).toBe('weak');
    expect(confidenceLabel(getConfidenceTier(result?.score ?? 0))).toBe('Weak clue');
  });

  it('does not offer same-side items as matches', () => {
    const first = report();
    const second = report({ id: 'case-b', title: 'Black AirPods case' });
    expect(findMatches(first, [first, second])).toEqual([]);
  });

  it('does not return private ownership clues or contact details in public match results', () => {
    const lost = report({ proofClue: 'violet key hidden beneath seam', contactEmail: 'owner@example.test' });
    const found = report({
      id: 'case-b', type: 'found', title: 'Black AirPods Pro case',
      description: 'Black charging case with one left earbud and a blue star sticker.',
      proofClue: 'finder-only code 4421', contactEmail: 'finder@example.test', reporterId: 'private-user-id',
    });
    const results = findMatches(lost, [lost, found]);
    const serialized = JSON.stringify(results);

    expect(serialized).not.toContain('violet key hidden beneath seam');
    expect(serialized).not.toContain('finder-only code 4421');
    expect(serialized).not.toContain('owner@example.test');
    expect(serialized).not.toContain('finder@example.test');
    expect(serialized).not.toContain('private-user-id');
    expect(results[0]?.item).not.toHaveProperty('proofClue');
    expect(results[0]?.item).not.toHaveProperty('contactEmail');
    expect(results[0]?.item).not.toHaveProperty('reporterId');
    expect(scorePair(lost, found)).toBe(scorePair({ ...lost, proofClue: 'completely different secret' }, { ...found, proofClue: 'unrelated private detail' }));
  });

  it('gives exact private clues a stronger verification signal', () => {
    expect(clueSimilarity('Blue star sticker inside the lid', 'Blue star sticker inside the lid')).toBe(1);
    expect(clueSimilarity('A red ribbon', 'Blue star sticker')).toBeLessThan(0.35);
  });
});
