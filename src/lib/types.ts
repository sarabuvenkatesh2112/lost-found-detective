export type ItemType = 'lost' | 'found';
export type ListingStatus = 'open' | 'resolved';
export type ClaimStatus = 'review' | 'promising' | 'verified' | 'rejected' | 'approved' | 'returned';
export type MatchConfidence = 'strong' | 'possible' | 'weak';

export interface ItemReport {
  id: string;
  type: ItemType;
  title: string;
  category: string;
  description: string;
  location: string;
  occurredAt: string;
  createdAt: string;
  /** Local reference photo for curated community samples. User uploads continue to use `photo`. */
  image?: string;
  photo?: string;
  /** Private detail shared only with the claimant / verification workflow. */
  proofClue?: string;
  /** Contact is never rendered in the public item card. */
  contactEmail?: string;
  reporterId?: string;
  demo?: boolean;
  status: ListingStatus;
}

export type PublicItemReport = Omit<ItemReport, 'proofClue' | 'contactEmail' | 'reporterId'>;

export interface ItemMatch {
  /** Redacted candidate view: private clue, contact, and reporter identity are omitted. */
  item: PublicItemReport;
  score: number;
  confidence: MatchConfidence;
  reasons: string[];
  cautions: string[];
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
  matchReasons?: string[];
  matchCautions?: string[];
  steps: AgentStep[];
}

export interface AppData {
  items: ItemReport[];
  claims: OwnershipClaim[];
  agentRuns: AgentRun[];
}
