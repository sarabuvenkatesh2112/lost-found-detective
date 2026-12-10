import { runTriage } from './agents';
import type { AppData, ItemReport } from './types';

const STORAGE_KEY = 'trace-demo-store-v1';
const DEMO_USER = 'local-demo-user';

export interface LostFoundRepository {
  readonly mode: 'local-demo';
  load(): AppData;
  save(data: AppData): void;
}

/** Persistence boundary: replace this adapter with Supabase without changing UI/domain logic. */
class BrowserRepository implements LostFoundRepository {
  readonly mode = 'local-demo' as const;

  load(): AppData {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as Partial<AppData>;
        if (Array.isArray(parsed.items) && Array.isArray(parsed.claims) && Array.isArray(parsed.agentRuns)) {
          return parsed as AppData;
        }
      }
    } catch {
      // Bad or unavailable local storage should never prevent the dashboard from opening.
    }
    const initial = createDemoData();
    this.save(initial);
    return initial;
  }

  save(data: AppData): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // The UI remains usable in-memory if a browser denies storage or runs out of quota.
    }
  }
}

export const repository: LostFoundRepository = new BrowserRepository();
export const currentReporterId = DEMO_USER;

function dayOffset(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString().slice(0, 10);
}

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

function demoItem(item: Omit<ItemReport, 'id' | 'demo' | 'status' | 'createdAt'> & { id: string; ago: number }): ItemReport {
  const { ago, ...report } = item;
  return {
    ...report,
    demo: true,
    status: 'open',
    createdAt: hoursAgo(ago),
  };
}

function createDemoData(): AppData {
  const items: ItemReport[] = [
    demoItem({
      id: 'demo-found-earbuds', type: 'found', title: 'Black wireless earbuds case', category: 'Electronics',
      description: 'Black charging case with the left earbud inside. A tiny blue star sticker is tucked inside the lid.',
      location: 'Raheja Mindspace, Hitec City', occurredAt: dayOffset(0), ago: 1,
    }),
    demoItem({
      id: 'demo-lost-airpods', type: 'lost', title: 'Black AirPods Pro case', category: 'Electronics',
      description: 'Matte black case with one left earbud. There is a little blue star sticker inside the lid.',
      location: 'T-Hub, Hitec City', occurredAt: dayOffset(1), ago: 5,
      proofClue: 'Blue star sticker inside the lid', reporterId: 'sample-reporter-a',
    }),
    demoItem({
      id: 'demo-found-bottle', type: 'found', title: 'Green Hydro Flask bottle', category: 'Bottles & drinkware',
      description: 'Forest green insulated bottle with a white mountain sticker near the bottom and a small dent on the base.',
      location: 'UoH main library, Gachibowli', occurredAt: dayOffset(1), ago: 8,
    }),
    demoItem({
      id: 'demo-lost-bottle', type: 'lost', title: 'Forest green water bottle', category: 'Bottles & drinkware',
      description: 'Hydro Flask, white mountain sticker on the bottom, dent on the base. Left it near the library.',
      location: 'University of Hyderabad, Gachibowli', occurredAt: dayOffset(2), ago: 12,
      proofClue: 'White mountain sticker and a dent on the base', reporterId: 'sample-reporter-b',
    }),
    demoItem({
      id: 'demo-lost-wallet', type: 'lost', title: 'Brown leather wallet', category: 'Wallets & cards',
      description: 'Slim brown leather bifold with a stitched corner. Has a tiny pressed flower mark inside.',
      location: 'Inorbit Mall, Madhapur', occurredAt: dayOffset(2), ago: 15,
      proofClue: 'A pressed flower mark inside the wallet', reporterId: 'sample-reporter-c',
    }),
    demoItem({
      id: 'demo-found-tote', type: 'found', title: 'Canvas tote bag', category: 'Bags & luggage',
      description: 'Natural canvas tote with a small orange sun printed near the bottom. Handed to the front desk.',
      location: 'Jubilee Hills Check Post', occurredAt: dayOffset(0), ago: 3,
    }),
    demoItem({
      id: 'demo-found-keys', type: 'found', title: 'Set of three silver keys', category: 'Keys',
      description: 'Three keys on a plain brass ring, picked up by the coffee counter.',
      location: 'Ameerpet Metro Station', occurredAt: dayOffset(3), ago: 25,
    }),
    demoItem({
      id: 'demo-lost-glasses', type: 'lost', title: 'Tortoiseshell reading glasses', category: 'Clothing & accessories',
      description: 'Oval frames in a dark tortoiseshell pattern, inside a soft green case.',
      location: 'Botanical Garden, Kondapur', occurredAt: dayOffset(1), ago: 18,
      proofClue: 'Soft green glasses case', reporterId: 'sample-reporter-d',
    }),
  ];

  const agentRuns = [items[0], items[2], items[4]].map((item) => runTriage(item, items));
  return { items, claims: [], agentRuns };
}
