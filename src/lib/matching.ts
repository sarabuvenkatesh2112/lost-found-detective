import type { ItemMatch, ItemReport, MatchConfidence, PublicItemReport } from './types';

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'at', 'by', 'for', 'from', 'i', 'in', 'is', 'it', 'its',
  'located', 'of', 'on', 'or', 'the', 'to', 'was', 'with', 'near', 'my', 'one',
  'this', 'that', 'there', 'small', 'found', 'lost', 'item', 'very', 'has', 'had',
  'piece', 'thing', 'some', 'about', 'nearby', 'around',
]);

const SYNONYMS: Record<string, string> = {
  airpod: 'earbud', airpods: 'earbud', earbuds: 'earbud', headphone: 'headphone', headphones: 'headphone',
  headset: 'headset', buds: 'earbud', earpod: 'earbud', earphones: 'earbud',
  flask: 'bottle', hydroflask: 'bottle', hydro: 'bottle', tumbler: 'bottle',
  wallet: 'wallet', cardholder: 'wallet', purse: 'wallet',
  backpack: 'bag', handbag: 'bag', tote: 'bag', rucksack: 'bag',
  macbook: 'laptop', notebook: 'laptop', chromebook: 'laptop',
  spectacles: 'glasses', eyeglasses: 'glasses', shades: 'glasses',
  cellphone: 'phone', smartphone: 'phone', mobile: 'phone', iphone: 'phone',
  mice: 'mouse', keyring: 'key', keychain: 'key',
};

const ITEM_TYPES: { id: string; label: string; family: string; pattern: RegExp }[] = [
  { id: 'mouse-pad', label: 'mouse pad', family: 'mouse-accessory', pattern: /\bmouse\s*pad\b/ },
  { id: 'mouse', label: 'computer mouse', family: 'computer-input', pattern: /\b(?:computer\s+|wireless\s+|gaming\s+|optical\s+)?(?:mice|mouses?)\b/ },
  { id: 'earbuds', label: 'earbuds', family: 'audio', pattern: /\b(?:airpods?|earbuds?|earphones?|in-ear\s+buds?)\b/ },
  { id: 'headphones', label: 'headphones', family: 'audio', pattern: /\bheadphones?\b/ },
  { id: 'headset', label: 'headset', family: 'audio', pattern: /\bheadsets?\b/ },
  { id: 'keyboard', label: 'keyboard', family: 'computer-input', pattern: /\bkeyboards?\b/ },
  { id: 'charger', label: 'charger or adapter', family: 'power-accessory', pattern: /\b(?:chargers?|power\s+adapters?|adapters?)\b/ },
  { id: 'cable', label: 'cable', family: 'power-accessory', pattern: /\b(?:charging\s+)?cables?\b/ },
  { id: 'power-bank', label: 'power bank', family: 'power-accessory', pattern: /\b(?:power\s*banks?|powerbanks?)\b/ },
  { id: 'phone-case', label: 'phone case', family: 'phone-accessory', pattern: /\b(?:phone|mobile|iphone)\s+cases?\b/ },
  { id: 'phone', label: 'phone', family: 'mobile-device', pattern: /\b(?:phones?|mobiles?|smartphones?|iphones?)\b/ },
  { id: 'tablet', label: 'tablet', family: 'mobile-device', pattern: /\b(?:tablets?|ipads?)\b/ },
  { id: 'laptop', label: 'laptop', family: 'computer', pattern: /\b(?:laptops?|macbooks?|chromebooks?|notebook\s+computers?)\b/ },
  { id: 'monitor', label: 'monitor', family: 'computer', pattern: /\bmonitors?\b/ },
  { id: 'speaker', label: 'speaker', family: 'audio', pattern: /\b(?:speakers?|soundbars?)\b/ },
  { id: 'camera', label: 'camera', family: 'camera', pattern: /\b(?:cameras?|dslrs?)\b/ },
  { id: 'watch', label: 'watch', family: 'wearable', pattern: /\b(?:smartwatches?|watches?)\b/ },
  { id: 'wallet', label: 'wallet', family: 'wallet', pattern: /\b(?:wallets?|card\s*holders?|purses?)\b/ },
  { id: 'bottle', label: 'drink bottle', family: 'drinkware', pattern: /\b(?:water\s+)?bottles?|flasks?|tumblers?\b/ },
  { id: 'backpack', label: 'backpack', family: 'bag', pattern: /\bbackpacks?|rucksacks?\b/ },
  { id: 'tote-bag', label: 'tote bag', family: 'bag', pattern: /\btote\s+bags?\b/ },
  { id: 'bag', label: 'bag', family: 'bag', pattern: /\b(?:bags?|handbags?)\b/ },
  { id: 'keys', label: 'keys', family: 'keys', pattern: /\b(?:keys?|keyrings?|keychains?)\b/ },
  { id: 'glasses', label: 'glasses', family: 'eyewear', pattern: /\b(?:glasses|spectacles|eyeglasses|sunglasses)\b/ },
  { id: 'umbrella', label: 'umbrella', family: 'weather-gear', pattern: /\bumbrellas?\b/ },
];

const RELATED_TYPE_PAIRS = new Set([
  'earbuds|headphones', 'earbuds|headset', 'headphones|headset',
  'mouse|mouse-pad', 'backpack|bag', 'bag|tote-bag', 'backpack|tote-bag',
  'phone|phone-case', 'phone|tablet', 'laptop|monitor',
]);

const BRAND_PATTERNS: { id: string; label: string; pattern: RegExp }[] = [
  { id: 'hp', label: 'HP', pattern: /\b(?:hp|hewlett[ -]?packard)\b/i },
  { id: 'apple', label: 'Apple', pattern: /\b(?:apple|macbook|airpods?|iphone|ipad)\b/i },
  { id: 'samsung', label: 'Samsung', pattern: /\bsamsung\b/i },
  { id: 'sony', label: 'Sony', pattern: /\bsony\b/i },
  { id: 'logitech', label: 'Logitech', pattern: /\blogitech\b/i },
  { id: 'dell', label: 'Dell', pattern: /\bdell\b/i },
  { id: 'microsoft', label: 'Microsoft', pattern: /\bmicrosoft\b/i },
  { id: 'razer', label: 'Razer', pattern: /\brazer\b/i },
  { id: 'asus', label: 'ASUS', pattern: /\basus\b/i },
  { id: 'lenovo', label: 'Lenovo', pattern: /\blenovo\b/i },
  { id: 'acer', label: 'Acer', pattern: /\bacer\b/i },
  { id: 'bose', label: 'Bose', pattern: /\bbose\b/i },
  { id: 'jbl', label: 'JBL', pattern: /\bjbl\b/i },
  { id: 'beats', label: 'Beats', pattern: /\bbeats\b/i },
  { id: 'anker', label: 'Anker', pattern: /\banker\b/i },
  { id: 'boat', label: 'boAt', pattern: /\bboat\b/i },
  { id: 'oneplus', label: 'OnePlus', pattern: /\boneplus\b/i },
  { id: 'realme', label: 'realme', pattern: /\brealme\b/i },
  { id: 'xiaomi', label: 'Xiaomi', pattern: /\b(?:xiaomi|mi)\b/i },
  { id: 'razer', label: 'Razer', pattern: /\brazer\b/i },
];

const COLOR_PATTERNS: { id: string; pattern: RegExp }[] = [
  { id: 'black', pattern: /\b(?:black|jet[ -]?black)\b/i },
  { id: 'white', pattern: /\b(?:white|ivory|cream)\b/i },
  { id: 'blue', pattern: /\b(?:blue|navy|teal|cyan)\b/i },
  { id: 'green', pattern: /\b(?:green|olive|mint)\b/i },
  { id: 'red', pattern: /\b(?:red|maroon|burgundy)\b/i },
  { id: 'brown', pattern: /\b(?:brown|tan|beige|camel)\b/i },
  { id: 'gray', pattern: /\b(?:gray|grey|silver|charcoal)\b/i },
  { id: 'gold', pattern: /\b(?:gold|golden)\b/i },
  { id: 'pink', pattern: /\bpink\b/i },
  { id: 'purple', pattern: /\b(?:purple|violet|lavender)\b/i },
  { id: 'orange', pattern: /\borange\b/i },
  { id: 'yellow', pattern: /\byellow\b/i },
];

const FEATURE_PATTERNS: { id: string; pattern: RegExp }[] = [
  { id: 'star detail', pattern: /\bstar\b/i },
  { id: 'mountain detail', pattern: /\bmountain\b/i },
  { id: 'flower detail', pattern: /\bflower|floral\b/i },
  { id: 'sticker or decal', pattern: /\b(?:sticker|decal)\b/i },
  { id: 'logo or emblem', pattern: /\b(?:logo|emblem|badge)\b/i },
  { id: 'left-side piece', pattern: /\bleft\b/i },
  { id: 'right-side piece', pattern: /\bright\b/i },
  { id: 'dent', pattern: /\bdent(?:ed)?\b/i },
  { id: 'scratch', pattern: /\bscratches?|scuffed?\b/i },
  { id: 'crack', pattern: /\bcracked?|fractured\b/i },
  { id: 'stain', pattern: /\bstains?|discolored\b/i },
  { id: 'matte finish', pattern: /\bmatte\b/i },
  { id: 'glossy finish', pattern: /\bglossy|shiny\b/i },
  { id: 'leather material', pattern: /\bleather\b/i },
  { id: 'canvas material', pattern: /\bcanvas\b/i },
  { id: 'wooden handle', pattern: /\bwood(?:en)?\b/i },
  { id: 'rubber material', pattern: /\brubber\b/i },
  { id: 'metal material', pattern: /\bmetal(?:lic)?\b/i },
  { id: 'stitched detail', pattern: /\bstitch(?:ed|ing)?\b/i },
  { id: 'zipper', pattern: /\bzip(?:per)?\b/i },
  { id: 'wired design', pattern: /\bwired\b/i },
  { id: 'wireless design', pattern: /\bwireless\b/i },
  { id: 'Bluetooth feature', pattern: /\bbluetooth\b/i },
  { id: 'case', pattern: /\bcase\b/i },
  { id: 'key ring', pattern: /\bring\b/i },
];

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

function getCategoryGroup(category: string): string {
  const value = category.toLocaleLowerCase();
  if (/electronic|computer|tech/.test(value)) return 'electronics';
  if (/bottle|drink|flask/.test(value)) return 'drinkware';
  if (/wallet|card|purse/.test(value)) return 'wallets';
  if (/bag|luggage|backpack/.test(value)) return 'bags';
  if (/key/.test(value)) return 'keys';
  if (/clothing|accessor|jewelry|wearable/.test(value)) return 'accessories';
  if (/other|misc/.test(value)) return 'other';
  return value.trim();
}

function findTypeInText(value: string) {
  return ITEM_TYPES.find((candidate) => candidate.pattern.test(value.toLocaleLowerCase())) ?? null;
}

function inferItemType(item: ItemReport) {
  const fromTitle = findTypeInText(item.title);
  if (fromTitle) return fromTitle;
  const fromDescription = findTypeInText(item.description);
  if (fromDescription) return fromDescription;

  const group = getCategoryGroup(item.category);
  if (group === 'drinkware') return ITEM_TYPES.find((type) => type.id === 'bottle') ?? null;
  if (group === 'wallets') return ITEM_TYPES.find((type) => type.id === 'wallet') ?? null;
  if (group === 'bags') return ITEM_TYPES.find((type) => type.id === 'bag') ?? null;
  if (group === 'keys') return ITEM_TYPES.find((type) => type.id === 'keys') ?? null;
  return null;
}

function typeRelationship(left: ItemReport, right: ItemReport): 'exact' | 'related' | 'unknown' | 'different' {
  const leftType = inferItemType(left);
  const rightType = inferItemType(right);
  if (!leftType || !rightType) return 'unknown';
  if (leftType.id === rightType.id) return 'exact';
  const pair = [leftType.id, rightType.id].sort().join('|');
  if (RELATED_TYPE_PAIRS.has(pair)) return 'related';
  return 'different';
}

function categoryRelationship(left: ItemReport, right: ItemReport): 'exact' | 'compatible' | 'different' {
  const leftGroup = getCategoryGroup(left.category);
  const rightGroup = getCategoryGroup(right.category);
  if (leftGroup === rightGroup) return 'exact';
  const leftType = inferItemType(left);
  const rightType = inferItemType(right);
  if (leftType && rightType && leftType.id === rightType.id) return 'compatible';
  return 'different';
}

function extractBrand(item: ItemReport) {
  const text = `${item.title} ${item.description}`;
  return BRAND_PATTERNS.find((brand) => brand.pattern.test(text)) ?? null;
}

function extractColors(value: string): Set<string> {
  return new Set(COLOR_PATTERNS.filter((color) => color.pattern.test(value)).map((color) => color.id));
}

function extractFeatures(item: ItemReport): Set<string> {
  const text = `${item.title} ${item.description}`;
  return new Set(FEATURE_PATTERNS.filter((feature) => feature.pattern.test(text)).map((feature) => feature.id));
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
  return Math.min(1, (2 * overlap) / (a.size + b.size) * 1.35);
}

function timeSimilarity(left: string, right: string): number {
  const leftTime = new Date(left).getTime();
  const rightTime = new Date(right).getTime();
  if (!Number.isFinite(leftTime) || !Number.isFinite(rightTime)) return 0;
  const days = Math.abs(leftTime - rightTime) / 86_400_000;
  if (days <= 1) return 1;
  if (days <= 3) return 0.85;
  if (days <= 7) return 0.65;
  if (days <= 30) return 0.4;
  return 0.2;
}

function publicItem(item: ItemReport): PublicItemReport {
  const { proofClue: _proofClue, contactEmail: _contactEmail, reporterId: _reporterId, ...publicFields } = item;
  return publicFields;
}

interface MatchAnalysis {
  score: number;
  reasons: string[];
  cautions: string[];
}

function analyzePair(left: ItemReport, right: ItemReport): MatchAnalysis {
  const leftType = inferItemType(left);
  const rightType = inferItemType(right);
  const typeRelation = typeRelationship(left, right);
  const categoryRelation = categoryRelationship(left, right);
  const leftBrand = extractBrand(left);
  const rightBrand = extractBrand(right);
  const leftColors = extractColors(`${left.title} ${left.description}`);
  const rightColors = extractColors(`${right.title} ${right.description}`);
  const leftFeatures = extractFeatures(left);
  const rightFeatures = extractFeatures(right);
  const sharedFeatures = [...leftFeatures].filter((feature) => rightFeatures.has(feature));
  const sharedColors = [...leftColors].filter((color) => rightColors.has(color));
  const location = locationSimilarity(left.location, right.location);
  const time = timeSimilarity(left.occurredAt, right.occurredAt);
  const text = diceSimilarity(`${left.title} ${left.description}`, `${right.title} ${right.description}`);

  let score = 0;
  score += categoryRelation === 'exact' ? 18 : categoryRelation === 'compatible' ? 8 : -15;
  score += typeRelation === 'exact'
    ? 38
    : typeRelation === 'related'
      ? 20
      : typeRelation === 'unknown'
        ? Math.round(diceSimilarity(left.title, right.title) * 10)
        : -45;

  if (leftBrand && rightBrand) score += leftBrand.id === rightBrand.id ? 10 : -10;
  if (sharedColors.length) score += 7;
  else if (leftColors.size && rightColors.size) score -= 5;
  score += Math.min(14, sharedFeatures.length * 4);
  score += Math.round(text * 5);
  score += Math.round(location * 7);
  score += Math.round(time * 5);

  // A shared broad category cannot make two known, unrelated item types a match.
  if (typeRelation === 'different') score = Math.min(score - 20, 18);
  if (categoryRelation === 'different') score = Math.min(score - 10, 24);
  if (typeRelation === 'related') score = Math.min(score, 72);
  if (typeRelation === 'unknown') score = Math.min(score, 69);
  score = Math.max(0, Math.min(100, Math.round(score)));

  const reasons: string[] = [];
  const cautions: string[] = [];
  if (categoryRelation === 'exact') reasons.push(`Same category: ${left.category}`);
  else if (categoryRelation === 'compatible') reasons.push('Item types agree despite different category labels');
  if (typeRelation === 'exact' && leftType) reasons.push(`Same item type: ${leftType.label}`);
  else if (typeRelation === 'related' && leftType && rightType) reasons.push(`Related types: ${leftType.label} and ${rightType.label}`);
  else if (typeRelation === 'different' && leftType && rightType) cautions.push(`Different item types: ${leftType.label} vs ${rightType.label}`);
  if (leftBrand && rightBrand && leftBrand.id === rightBrand.id) reasons.push(`Same brand: ${leftBrand.label}`);
  else if (leftBrand && rightBrand && leftBrand.id !== rightBrand.id) cautions.push(`Brand differs: ${leftBrand.label} vs ${rightBrand.label}`);
  if (sharedColors.length) reasons.push(`Same color: ${sharedColors.join(', ')}`);
  else if (leftColors.size && rightColors.size) cautions.push(`Colors differ: ${[...leftColors].join('/')} vs ${[...rightColors].join('/')}`);
  for (const feature of sharedFeatures.slice(0, 2)) reasons.push(`Shared detail: ${feature}`);
  if (location >= 0.45) reasons.push(`Nearby location: ${right.location}`);
  if (time >= 0.65) reasons.push('Dates are close');
  if (!reasons.length) reasons.push('Limited overlap in public listing details');

  return { score, reasons, cautions };
}

export function getConfidenceTier(score: number): MatchConfidence {
  if (score >= 78) return 'strong';
  if (score >= 52) return 'possible';
  return 'weak';
}

export function confidenceLabel(confidence: MatchConfidence): string {
  if (confidence === 'strong') return 'Strong candidate';
  if (confidence === 'possible') return 'Possible lead';
  return 'Weak clue';
}

/** Transparent, rules-based score. Only public report fields are compared; ownership clues are never used here. */
export function scorePair(left: ItemReport, right: ItemReport): number {
  return analyzePair(left, right).score;
}

/**
 * Return ranked opposite-side leads. Weak clues are retained for transparency,
 * but explicitly tiered; known unrelated types are penalized below the default cutoff.
 */
export function findMatches(item: ItemReport, items: ItemReport[], minScore = 20): ItemMatch[] {
  return items
    .filter((candidate) => candidate.id !== item.id && candidate.type !== item.type && candidate.status !== 'resolved')
    .map((candidate) => {
      const analysis = analyzePair(item, candidate);
      return {
        item: publicItem(candidate),
        score: analysis.score,
        confidence: getConfidenceTier(analysis.score),
        reasons: analysis.reasons,
        cautions: analysis.cautions,
      };
    })
    .filter((match) => match.score >= minScore)
    .sort((a, b) => b.score - a.score);
}

/** Ownership clues are used only at claim time, never in public candidate ranking. */
export function clueSimilarity(answer: string, privateClue: string): number {
  if (!answer.trim() || !privateClue.trim()) return 0;
  const normalizedAnswer = answer.toLocaleLowerCase().replace(/[^a-z0-9]/g, '');
  const normalizedClue = privateClue.toLocaleLowerCase().replace(/[^a-z0-9]/g, '');
  if (normalizedAnswer && normalizedAnswer === normalizedClue) return 1;
  return diceSimilarity(answer, privateClue);
}
