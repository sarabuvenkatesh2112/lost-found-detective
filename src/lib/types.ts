export type ItemType = 'lost' | 'found';
export type ListingStatus = 'open' | 'resolved';
export type ClaimStatus = 'review' | 'promising' | 'approved' | 'returned';

export interface ItemReport {
  id: string;
  type: ItemType;
  title: string;
  category: string;
  description: string;
  location: string;
  occurredAt: string;
  createdAt: string;
  photo?: string;
  /** Private detail shared only with the claimant / verification workflow. */
  proofClue?: string;
  /** Contact is never rendered in the public item card. */
  contactEmail?: string;
  reporterId?: string;
  demo?: boolean;
  status: ListingStatus;
}

export interface ItemMatch {
  item: ItemReport;
  score: number;
  reasons: string[];
}

export interface OwnershipClaim {
  id: string;
  itemId: string;
  createdAt: string;
  details: string;
  contactEmail?: string;
  status: ClaimStatus;
  matchedLostItemId?: string;
}

export interface AgentStep {
  name: string;
  description: string;
  status: 'complete' | 'attention';
}

export interface AgentRun {
  id: string;
  itemId: string;
  itemTitle: string;
  createdAt: string;
  confidence: number;
  matchId?: string;
  steps: AgentStep[];
}

export interface AppData {
  items: ItemReport[];
  claims: OwnershipClaim[];
  agentRuns: AgentRun[];
}
