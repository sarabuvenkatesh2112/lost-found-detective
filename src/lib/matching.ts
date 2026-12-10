import type { ItemMatch, ItemReport } from './types';

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'at', 'by', 'for', 'from', 'i', 'in', 'is', 'it', 'its',
  'located', 'of', 'on', 'or', 'the', 'to', 'was', 'with', 'near', 'my', 'one',
  'this', 'that', 'there', 'small', 'found', 'lost', 'item', 'very', 'has', 'had',
]);

const SYNONYMS: Record<string, string> = {
  airpod: 'earbud', airpods: 'earbud', earbuds: 'earbud', headphone: 'earbud', headphones: 'earbud',
  headset: 'earbud', buds: 'earbud', earpod: 'earbud',
  flask: 'bottle', hydroflask: 'bottle', hydro: 'bottle', tumbler: 'bottle',
  wallet: 'wallet', cardholder: 'wallet', 'card-holder': 'wallet', purse: 'wallet',
  backpack: 'bag', handbag: 'bag', tote: 'bag', rucksack: 'bag',
  macbook: 'laptop', notebook: 'laptop', computer: 'laptop',
  spectacles: 'glasses', eyeglasses: 'glasses', shades: 'glasses',
  cellphone: 'phone', smartphone: 'phone', mobile: 'phone',
};

function tokens(value: string): Set<string> {
  const words = value
    .toLocaleLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/[\s-]+/)
    .filter((word) => word.length > 1 && !STOP_WORDS.has(word))
    .map((word) => SYNONYMS[word] ?? word);
  return new Set(words);
}

function diceSimilarity(left: string, right: string): number {
  const a = tokens(left);
  const b = tokens(right);
  if (!a.size || !b.size) return 0;
  let overlap = 0;
  for (const token of a) if (b.has(token)) overlap += 1;
  return (2 * overlap) / (a.size + b.size);
}

function areaTokens(location: string): Set<string> {
  const normalized = location.toLocaleLowerCase();
  const areas = [
    'hitec city', 'hi-tech city', 'madhapur', 'gachibowli', 'jubilee hills',
    'banjara hills', 'kondapur', 'secunderabad', 'ameerpet', 'begumpet',
    'university of hyderabad', 'uoh', 'inorbit mall', 'financial district',
  ];
  const matched = areas.find((area) => normalized.includes(area));
  return matched ? new Set(tokens(matched)) : tokens(location);
}

function locationSimilarity(left: string, right: string): number {
  const a = areaTokens(left);
  const b = areaTokens(right);
  if (!a.size || !b.size) return 0;
  let overlap = 0;
  for (const token of a) if (b.has(token)) overlap += 1;
  const dice = (2 * overlap) / (a.size + b.size);
  // Exact neighborhood tokens are more meaningful than matching a street number.
  return Math.min(1, dice * 1.35);
}

function timeSimilarity(left: string, right: string): number {
  const leftTime = new Date(left).getTime();
  const rightTime = new Date(right).getTime();
  if (!Number.isFinite(leftTime) || !Number.isFinite(rightTime)) return 0.35;
  const days = Math.abs(leftTime - rightTime) / 86_400_000;
  if (days <= 1) return 1;
  if (days <= 3) return 0.85;
  if (days <= 7) return 0.65;
  if (days <= 30) return 0.4;
  return 0.2;
}

export function scorePair(left: ItemReport, right: ItemReport): number {
  const category = left.category.toLocaleLowerCase() === right.category.toLocaleLowerCase() ? 1 : 0.15;
  const title = diceSimilarity(left.title, right.title);
  const details = diceSimilarity(left.description, right.description);
  const location = locationSimilarity(left.location, right.location);
  const time = timeSimilarity(left.occurredAt, right.occurredAt);

  return Math.round(
    category * 22 +
    title * 26 +
    details * 22 +
    location * 18 +
    time * 12,
  );
}

function explainPair(left: ItemReport, right: ItemReport): string[] {
  const reasons: string[] = [];
  if (left.category.toLocaleLowerCase() === right.category.toLocaleLowerCase()) reasons.push('same item category');
  if (locationSimilarity(left.location, right.location) >= 0.34) reasons.push('nearby locations');
  if (diceSimilarity(`${left.title} ${left.description}`, `${right.title} ${right.description}`) >= 0.3) {
    reasons.push('similar item details');
  }
  if (timeSimilarity(left.occurredAt, right.occurredAt) >= 0.65) reasons.push('close in time');
  return reasons.slice(0, 3);
}

/** Transparent, rules-based candidate ranking. This is a lead for human review, not proof of ownership. */
export function findMatches(item: ItemReport, items: ItemReport[], minScore = 32): ItemMatch[] {
  return items
    .filter((candidate) => candidate.id !== item.id && candidate.type !== item.type && candidate.status !== 'resolved')
    .map((candidate) => ({ item: candidate, score: scorePair(item, candidate), reasons: explainPair(item, candidate) }))
    .filter((match) => match.score >= minScore)
    .sort((a, b) => b.score - a.score);
}

export function clueSimilarity(answer: string, privateClue: string): number {
  if (!answer.trim() || !privateClue.trim()) return 0;
  const normalizedAnswer = answer.toLocaleLowerCase().replace(/[^a-z0-9]/g, '');
  const normalizedClue = privateClue.toLocaleLowerCase().replace(/[^a-z0-9]/g, '');
  if (normalizedAnswer && normalizedAnswer === normalizedClue) return 1;
  return diceSimilarity(answer, privateClue);
}
