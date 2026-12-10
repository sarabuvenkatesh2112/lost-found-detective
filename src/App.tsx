import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import {
  Activity, ArrowRight, ArrowUpRight, Bell, Briefcase, CalendarDays, Check, CheckCircle2, ChevronDown,
  ChevronRight, Clock3, Compass, Crosshair, Database, FileText, GlassWater, Glasses, Headphones,
  HeartHandshake, Inbox, Info, KeyRound, Laptop, MapPin, Menu, Package, Plus, Search, ShieldCheck,
  Shirt, Smartphone, Sparkles, Upload, Wallet, X, Zap,
} from 'lucide-react';
import { runTriage } from './lib/agents';
import { clueSimilarity, confidenceLabel, findMatches, getConfidenceTier } from './lib/matching';
import { currentReporterId, repository } from './lib/repository';
import type { AgentRun, AppData, ClaimStatus, ItemMatch, ItemReport, ItemType, OwnershipClaim } from './lib/types';

type View = 'overview' | 'browse' | 'reports' | 'activity';
type FeedFilter = 'all' | 'lost' | 'found';

const CATEGORY_OPTIONS = [
  'Electronics', 'Bottles & drinkware', 'Wallets & cards', 'Bags & luggage',
  'Clothing & accessories', 'Keys', 'Other',
];

function createId(prefix: string): string {
  const random = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2, 11);
  return `${prefix}-${random}`;
}

function formatDate(date: string): string {
  const parsed = new Date(`${date}T12:00:00`);
  return Number.isNaN(parsed.getTime())
    ? date
    : new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(parsed);
}

function relativeTime(date: string): string {
  const hours = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 3_600_000));
  if (hours < 1) return 'Just now';
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return formatDate(date.slice(0, 10));
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function itemGlyph(item: ItemReport): typeof Package {
  const text = `${item.title} ${item.category}`.toLowerCase();
  if (/earbud|airpod|headphone/.test(text)) return Headphones;
  if (/bottle|drinkware|flask/.test(text)) return GlassWater;
  if (/wallet|card/.test(text)) return Wallet;
  if (/bag|tote|backpack/.test(text)) return Briefcase;
  if (/key/.test(text)) return KeyRound;
  if (/glass|spectacle/.test(text)) return Glasses;
  if (/laptop|computer/.test(text)) return Laptop;
  if (/phone|mobile/.test(text)) return Smartphone;
  if (/shirt|clothing|clothes/.test(text)) return Shirt;
  return Package;
}

function ItemGlyph({ item }: { item: ItemReport }) {
  const Icon = itemGlyph(item);
  return <Icon className="item-glyph-icon" aria-hidden="true" strokeWidth={1.55} />;
}

function artTone(item: ItemReport): string {
  const text = `${item.title} ${item.category}`.toLowerCase();
  if (/earbud|airpod|headphone|electronic/.test(text)) return 'tone-blue';
  if (/bottle|drinkware|flask/.test(text)) return 'tone-green';
  if (/wallet|card/.test(text)) return 'tone-coral';
  if (/bag|tote/.test(text)) return 'tone-yellow';
  if (/key/.test(text)) return 'tone-lilac';
  if (/glass|spectacle/.test(text)) return 'tone-peach';
  return 'tone-neutral';
}

const SAMPLE_IMAGE_ALTS: Record<string, string> = {
  'demo-found-earbuds': 'Black wireless earbuds in an open charging case on weathered wood.',
  'demo-lost-airpods': 'Black earbuds and their charging case on a vivid yellow background.',
  'demo-found-bottle': 'Green Hydro Flask bottle on a wood slab outdoors.',
  'demo-lost-bottle': 'Unbranded forest-green stainless-steel water bottle on a white table.',
  'demo-lost-wallet': 'Brown leather bifold wallet on a wooden tabletop.',
  'demo-found-tote': 'Brown canvas tote on a white tabletop beside potted plants.',
  'demo-found-keys': 'Three silver keys and a ring on a white background.',
  'demo-lost-glasses': 'Tortoiseshell eyeglasses in shallow focus on a tabletop.',
};

function itemImageSource(item: ItemReport): string | undefined {
  return item.photo || (item.demo ? item.image : undefined);
}

function itemImageAlt(item: ItemReport): string {
  if (item.photo) return `Uploaded photo for ${item.title}`;
  return SAMPLE_IMAGE_ALTS[item.id] ?? `Reference photo of ${item.title}`;
}

function ItemPhoto({ item, alt }: { item: ItemReport; alt: string }) {
  const source = itemImageSource(item);
  const [imageState, setImageState] = useState<{ source: string; status: 'loading' | 'loaded' | 'error' } | null>(null);
  if (!source) return null;

  const status = imageState?.source === source ? imageState.status : 'loading';
  return (
    <>
      {status !== 'loaded' && (
        <span
          className={`item-photo-fallback photo-${status}`}
          {...(status === 'error' ? { role: 'img', 'aria-label': `Photo unavailable for ${item.title}` } : { 'aria-hidden': true })}
        >
          {status === 'error' ? 'Photo unavailable' : 'Loading photo…'}
        </span>
      )}
      {status !== 'error' && (
        <img
          className={`item-photo${status === 'loaded' ? ' is-loaded' : ''}`}
          src={source}
          alt={alt}
          loading="lazy"
          decoding="async"
          onLoad={() => setImageState({ source, status: 'loaded' })}
          onError={() => setImageState({ source, status: 'error' })}
        />
      )}
    </>
  );
}

function ItemThumbnail({ item, className }: { item: ItemReport; className: string }) {
  const source = itemImageSource(item);
  const [failedSource, setFailedSource] = useState<string | undefined>();
  const showPhoto = Boolean(source) && failedSource !== source;
  return (
    <span className={`${className} ${artTone(item)}`}>
      {showPhoto ? (
        <img className="item-thumbnail-photo" src={source} alt="" loading="lazy" decoding="async" onError={() => setFailedSource(source)} />
      ) : item.demo ? (
        <span className="item-thumbnail-placeholder" aria-hidden="true" />
      ) : (
        <ItemGlyph item={item} />
      )}
    </span>
  );
}

function itemMatches(item: ItemReport, items: ItemReport[]): ItemMatch[] {
  return findMatches(item, items);
}

type MatchPair = {
  lost: ItemReport;
  found: ItemReport;
  score: number;
  confidence: ItemMatch['confidence'];
  reasons: string[];
  cautions: string[];
};

function pairList(items: ItemReport[]): MatchPair[] {
  return items
    .filter((item) => item.type === 'lost' && item.status === 'open')
    .map((lost) => {
      const match = findMatches(lost, items).find((candidate) => candidate.item.type === 'found');
      return match ? {
        lost, found: match.item, score: match.score, confidence: match.confidence,
        reasons: match.reasons, cautions: match.cautions,
      } : null;
    })
    .filter((pair): pair is MatchPair => Boolean(pair))
    .sort((a, b) => b.score - a.score);
}

function StatusPill({ type }: { type: ItemType }) {
  return <span className={`status-pill status-${type}`}><span />{type === 'lost' ? 'Lost' : 'Found'}</span>;
}

function MatchBadge({ score }: { score: number }) {
  const confidence = getConfidenceTier(score);
  const label = confidenceLabel(confidence);
  return <span className={`match-badge match-${confidence}`} role="img" aria-label={`Rules-based lead: ${score}%, ${label}. Public details only; not ownership proof.`} title="Ranked using public item details only; this is not ownership proof."><Sparkles size={12} /><strong>{score}%</strong><span>{label}</span></span>;
}

function ItemArtwork({ item, compact = false }: { item: ItemReport; compact?: boolean }) {
  const imageSource = itemImageSource(item);
  return (
    <div className={`item-art ${artTone(item)} ${compact ? 'art-compact' : ''}`}>
      {imageSource ? (
        <ItemPhoto item={item} alt={itemImageAlt(item)} />
      ) : item.demo ? (
        <span className="item-photo-fallback photo-error" role="img" aria-label={`Photo unavailable for ${item.title}`}>Photo unavailable</span>
      ) : (
        <>
          <div className="art-halo" />
          <span className="item-emoji" aria-hidden="true"><ItemGlyph item={item} /></span>
          <span className="art-spark art-spark-one">✦</span>
          <span className="art-spark art-spark-two">✦</span>
        </>
      )}
      <div className="art-topline"><StatusPill type={item.type} />{item.demo && <span className="sample-label">COMMUNITY SAMPLE</span>}</div>
    </div>
  );
}

function ItemCard({ item, items, onOpen }: { item: ItemReport; items: ItemReport[]; onOpen: (item: ItemReport) => void }) {
  const match = itemMatches(item, items).at(0);
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onOpen(item);
    }
  };
  return (
    <article className="item-card" role="button" tabIndex={0} onClick={() => onOpen(item)} onKeyDown={onKeyDown} aria-label={`Open ${item.title}`}>
      <ItemArtwork item={item} />
      <div className="item-card-body">
        <div className="item-card-kicker"><span>{item.category}</span>{match && <MatchBadge score={match.score} />}</div>
        <h3>{item.title}</h3>
        <p className="item-card-description">{item.description}</p>
        <div className="item-card-meta">
          <span><MapPin size={13} />{item.location}</span>
          <span><Clock3 size={13} />{relativeTime(item.createdAt)}</span>
        </div>
      </div>
    </article>
  );
}

function Sidebar({ view, setView, onReport }: { view: View; setView: (view: View) => void; onReport: () => void }) {
  const entries: { id: View; label: string; icon: typeof Compass }[] = [
    { id: 'overview', label: 'Overview', icon: Compass },
    { id: 'browse', label: 'Explore items', icon: Crosshair },
    { id: 'reports', label: 'My reports', icon: FileText },
    { id: 'activity', label: 'Agent activity', icon: Activity },
  ];
  return (
    <aside className="sidebar">
      <div className="sidebar-label">WORKSPACE</div>
      <nav className="side-nav" aria-label="Main navigation">
        {entries.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" aria-current={view === id ? 'page' : undefined} className={`nav-link glass-button glass-button--navigation ${view === id ? 'nav-active' : ''}`} onClick={() => setView(id)}>
            <Icon size={18} strokeWidth={1.8} /><span>{label}</span>{id === 'activity' && <span className="nav-live-dot" />}
          </button>
        ))}
      </nav>
      <button type="button" className="sidebar-report glass-button glass-button--secondary" onClick={onReport}>
        <span className="sidebar-report-icon"><Plus size={17} /></span>
        <span><strong>New report</strong><small>Lost or found something?</small></span>
        <ChevronRight size={16} />
      </button>
      <div className="sidebar-spacer" />
      <div className="safe-handoff-card">
        <div className="safe-card-icon"><ShieldCheck size={17} /></div>
        <div><strong>Safe handoffs</strong><p>We never publish your private clues.</p></div>
        <button className="quiet-icon glass-button glass-button--icon" aria-label="About safe handoffs" title="Private details are only used to review a claim."><Info size={14} /></button>
      </div>
      <div className="sidebar-footnote"><span className="live-dot" /> HYDERABAD COMMUNITY <span>·</span> LOCAL DEMO</div>
    </aside>
  );
}

function TopBar({
  search, onSearch, onSearchSubmit, onReport, mobileMenuOpen, onMenu,
}: {
  search: string; onSearch: (value: string) => void; onSearchSubmit: () => void;
  onReport: () => void; mobileMenuOpen: boolean; onMenu: () => void;
}) {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <button className="mobile-menu quiet-icon glass-button glass-button--icon" onClick={onMenu} aria-label={mobileMenuOpen ? 'Close navigation' : 'Open navigation'}>
          {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
        <button className="brand" onClick={() => onSearch('')} aria-label="Trace home">
          <span className="brand-mark"><Crosshair size={21} strokeWidth={2.2} /></span>
          <span className="brand-copy"><strong>trace<span>.</span></strong><small>LOST &amp; FOUND DETECTIVE</small></span>
        </button>
        <form className="top-search" onSubmit={(event) => { event.preventDefault(); onSearchSubmit(); }}>
          <Search size={17} />
          <input value={search} onChange={(event) => onSearch(event.target.value)} onFocus={() => {}} placeholder="Search an item, place, or clue..." aria-label="Search listings" />
          <button type="submit" className="search-submit glass-button glass-button--icon" aria-label="Search listings"><ArrowRight size={14} /></button>
        </form>
        <div className="topbar-actions">
          <div className="location-chip"><MapPin size={15} /><span>Hyderabad, IN</span><ChevronDown size={13} /></div>
          <span className="topbar-divider" />
          <button className="quiet-icon notification-button glass-button glass-button--icon" aria-label="Notifications"><Bell size={18} /><i /></button>
          <div className="avatar" aria-label="Local demo profile">D</div>
          <button type="button" className="top-report-button glass-button glass-button--primary" onClick={onReport}><Plus size={16} />New report</button>
        </div>
      </div>
    </header>
  );
}

function StatCard({ label, value, footnote, icon: Icon, tone }: { label: string; value: string | number; footnote: string; icon: typeof Inbox; tone: string }) {
  return (
    <div className="stat-card">
      <div className={`stat-icon ${tone}`}><Icon size={17} /></div>
      <div className="stat-value-row"><strong>{value}</strong><span>{label}</span></div>
      <small>{footnote}</small>
    </div>
  );
}

function MatchRadar({
  pairs, onOpen, onReport,
}: {
  pairs: ReturnType<typeof pairList>; onOpen: (item: ItemReport) => void;
  onReport: (type: ItemType) => void;
}) {
  const clues = pairs.slice(0, 3);
  return (
    <section className="panel match-radar">
      <div className="panel-heading">
        <div><div className="eyebrow">THE MATCH RADAR</div><h2>Candidate clues</h2></div>
        <span className="radar-pulse"><span />RULES-BASED</span>
      </div>
      {clues.length ? (
        <div className="radar-list">
          {clues.map((pair) => (
            <button type="button" className="radar-row glass-row" key={pair.lost.id} onClick={() => onOpen(pair.found)}>
              <ItemThumbnail item={pair.found} className="radar-thumb" />
              <span className="radar-copy"><strong>{pair.found.title}</strong><small><MapPin size={11} />{pair.found.location}</small><span className="radar-reasons">{pair.reasons.slice(0, 2).join(' · ')}</span>{pair.cautions.length > 0 && <span className="radar-cautions">{pair.cautions[0]}</span>}</span>
              <span className={`radar-confidence radar-${pair.confidence}`}><strong>{pair.score}%</strong><small>{confidenceLabel(pair.confidence)}</small></span>
              <ChevronRight className="radar-arrow" size={15} />
            </button>
          ))}
        </div>
      ) : (
        <div className="radar-empty"><Crosshair size={24} /><p>No compatible clues yet.</p><small>Report an item to start the search.</small><button type="button" className="text-link glass-link" onClick={() => onReport('lost')}>Add a report <ArrowRight size={13} /></button></div>
      )}
      <div className="radar-note"><Sparkles size={14} /><span>Rules-based leads compare public item details, then use place and date for context. A score is a clue, never proof of ownership.</span></div>
    </section>
  );
}

function AgentMini({ run, onViewAll }: { run?: AgentRun; onViewAll: () => void }) {
  const complete = run?.steps.filter((step) => step.status === 'complete').length ?? 0;
  return (
    <section className="panel agent-mini">
      <div className="panel-heading">
        <div><div className="eyebrow">YOUR DETECTIVE SQUAD</div><h2>Agent desk</h2></div>
        <div className="agent-orbit"><Sparkles size={16} /></div>
      </div>
      {run ? (
        <>
          <div className="agent-current"><span className="agent-live-icon"><Zap size={15} fill="currentColor" /></span><span><small>LAST CASE ANALYZED</small><strong>{run.itemTitle}</strong></span><span className="agent-complete">{complete}/5</span></div>
          <div className="agent-progress"><span style={{ width: `${(complete / 5) * 100}%` }} /></div>
          <div className="agent-mini-steps">
            {run.steps.slice(0, 3).map((step) => <div key={step.name}><Check size={12} /><span>{step.name.replace(' agent', '')}</span></div>)}
          </div>
        </>
      ) : <p className="muted-copy">Your agents are ready when you are.</p>}
      <button type="button" className="text-link glass-link" onClick={onViewAll}>See the full workflow <ArrowRight size={14} /></button>
    </section>
  );
}

function SafetyCard() {
  return (
    <div className="safety-note">
      <div className="safety-icon"><HeartHandshake size={18} /></div>
      <div><strong>Kindness is the best clue.</strong><p>Meet in a public place and keep sensitive details private until you can verify an owner.</p></div>
    </div>
  );
}

function EmptyState({ title, message, action, onAction }: { title: string; message: string; action: string; onAction: () => void }) {
  return (
    <div className="empty-state">
      <div className="empty-icon"><Inbox size={23} /></div>
      <h3>{title}</h3><p>{message}</p>
      <button type="button" className="button button-primary button-small glass-button glass-button--primary" onClick={onAction}><Plus size={15} />{action}</button>
    </div>
  );
}

function DashboardView({
  data, feedItems, filter, onFilter, onOpen, onReport, onBrowse, onActivity,
}: {
  data: AppData; feedItems: ItemReport[]; filter: FeedFilter; onFilter: (filter: FeedFilter) => void;
  onOpen: (item: ItemReport) => void; onReport: (type: ItemType) => void;
  onBrowse: () => void; onActivity: () => void;
}) {
  const pairs = useMemo(() => pairList(data.items), [data.items]);
  const strongPairs = pairs.filter((pair) => pair.confidence === 'strong').length;
  const openCount = data.items.filter((item) => item.status === 'open').length;
  const returnedCount = data.claims.filter((claim) => claim.status === 'returned').length;
  const latestRun = data.agentRuns[0];
  return (
    <>
      <div className="page-intro">
        <div><div className="eyebrow eyebrow-with-dot"><span className="live-dot" />YOUR NEIGHBORHOOD, ON THE CASE</div><h1>{greeting()}, detective<span className="title-period">.</span></h1><p>Good things find their way home. Let’s help them along.</p></div>
        <div className="intro-date"><CalendarDays size={15} />{new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date())}<span className="intro-date-separator">/</span> Hyderabad</div>
      </div>

      <section className="hero-card">
        <div className="hero-copy">
          <span className="hero-chip"><Sparkles size={13} /> THE NEIGHBORHOOD RECOVERY NETWORK</span>
          <h2>Lost something?<br /><em>Let’s find its way home.</em></h2>
          <p>One small report can bring a big piece of someone’s day back.</p>
          <div className="hero-actions">
            <button type="button" className="button button-lime glass-button glass-button--lime" onClick={() => onReport('lost')}>I lost something <ArrowUpRight size={16} /></button>
            <button type="button" className="hero-secondary glass-button glass-button--hero-secondary" onClick={() => onReport('found')}>I found something <ArrowRight size={15} /></button>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="hero-orbit hero-orbit-outer" /><div className="hero-orbit hero-orbit-inner" />
          <div className="hero-art-spark spark-a">✦</div><div className="hero-art-spark spark-b">✧</div>
          <div className="hero-pin"><Crosshair size={48} strokeWidth={1.25} /><span className="hero-pin-dot" /></div>
          <div className="hero-floating-note"><span className="mini-avatar">M</span><span><strong>Case connected</strong><small>Hitec City · just now</small></span><CheckCircle2 size={16} /></div>
        </div>
        <div className="hero-index">01 <span>—</span> COMMUNITY</div>
      </section>

      <section className="stats-grid" aria-label="Community activity">
        <StatCard label="Open reports" value={openCount} footnote="In your neighborhood" icon={Inbox} tone="stat-mint" />
        <StatCard label="Strong leads" value={strongPairs} footnote="Public details, human review" icon={Crosshair} tone="stat-lime" />
        <StatCard label="Items reunited" value={returnedCount} footnote="One happy ending at a time" icon={HeartHandshake} tone="stat-peach" />
      </section>

      <div className="dashboard-grid">
        <section className="feed-section">
          <div className="feed-heading">
            <div><div className="eyebrow">THE LATEST CLUES</div><h2>Fresh from the neighborhood</h2></div>
            <button type="button" className="view-all-link glass-link" onClick={onBrowse}>View all <ArrowRight size={14} /></button>
          </div>
          <div className="feed-toolbar">
            <div className="filter-tabs" role="tablist" aria-label="Filter listings">
              {(['all', 'lost', 'found'] as FeedFilter[]).map((option) => <button role="tab" aria-selected={filter === option} key={option} className={`glass-button glass-button--segmented ${filter === option ? 'filter-active' : ''}`} onClick={() => onFilter(option)}>{option === 'all' ? 'All items' : option === 'lost' ? 'Lost' : 'Found'}{option === 'all' && <span>{data.items.length}</span>}</button>)}
            </div>
            <button type="button" className="sort-button glass-button glass-button--secondary" onClick={onBrowse}>Latest <ChevronDown size={14} /></button>
          </div>
          {feedItems.length ? <div className="item-grid">{feedItems.slice(0, 4).map((item) => <ItemCard key={item.id} item={item} items={data.items} onOpen={onOpen} />)}</div> : <EmptyState title="No clues on this trail" message="Try another filter, or be the first to post a report." action="Create a report" onAction={() => onReport('lost')} />}
        </section>

        <aside className="right-rail">
          <MatchRadar pairs={pairs} onOpen={onOpen} onReport={onReport} />
          <AgentMini run={latestRun} onViewAll={onActivity} />
          <SafetyCard />
          <div className="storage-footnote"><Database size={13} /><span>Local demo data</span><span className="storage-divider">·</span><span>Saved in this browser</span></div>
        </aside>
      </div>
    </>
  );
}

function BrowseView({
  data, items, filter, onFilter, onOpen, onReport,
}: {
  data: AppData; items: ItemReport[]; filter: FeedFilter; onFilter: (filter: FeedFilter) => void;
  onOpen: (item: ItemReport) => void; onReport: (type: ItemType) => void;
}) {
  return (
    <>
      <div className="page-intro page-intro-compact">
        <div><div className="eyebrow eyebrow-with-dot"><span className="live-dot" />HYDERABAD COMMUNITY BOARD</div><h1>Explore the neighborhood<span className="title-period">.</span></h1><p>Every clue brings somebody a little closer to their stuff.</p></div>
        <button type="button" className="button button-primary glass-button glass-button--primary" onClick={() => onReport('lost')}><Plus size={16} />Post a report</button>
      </div>
      <div className="browse-insight"><div className="browse-insight-icon"><Crosshair size={20} /></div><div><strong>Transparent, rules-based leads.</strong><span>Only public listing details are compared. Private clues stay private, and a person confirms ownership.</span></div><span className="browse-count">{items.length}<small>LISTINGS</small></span></div>
      <div className="browse-toolbar">
        <div className="filter-tabs" role="tablist" aria-label="Filter listings">
          {(['all', 'lost', 'found'] as FeedFilter[]).map((option) => <button role="tab" aria-selected={filter === option} key={option} className={`glass-button glass-button--segmented ${filter === option ? 'filter-active' : ''}`} onClick={() => onFilter(option)}>{option === 'all' ? 'All items' : option === 'lost' ? 'Lost' : 'Found'}{option === 'all' && <span>{data.items.length}</span>}</button>)}
        </div>
        <span className="browse-results" aria-live="polite">Showing <strong>{items.length}</strong> reports</span>
      </div>
      {items.length ? <div className="item-grid item-grid-browse">{items.map((item) => <ItemCard key={item.id} item={item} items={data.items} onOpen={onOpen} />)}</div> : <EmptyState title="Nothing on this trail" message="Try a different search or filter. You can also add the first report." action="Create a report" onAction={() => onReport('lost')} />}
      <div className="browse-safety"><ShieldCheck size={16} /><span>Keep unique identifying details private. They help us verify the right owner later.</span></div>
    </>
  );
}

function ClaimStatusTag({ status }: { status: ClaimStatus }) {
  const labels: Record<ClaimStatus, string> = {
    review: 'Needs review', promising: 'Evidence aligns', verified: 'Verified', rejected: 'Rejected',
    approved: 'Approved', returned: 'Reunited',
  };
  return <span className={`claim-status claim-${status}`}><span />{labels[status]}</span>;
}

function ReportsView({
  data, onOpen, onReport, onReviewClaim,
}: {
  data: AppData; onOpen: (item: ItemReport) => void; onReport: (type: ItemType) => void;
  onReviewClaim: (claimId: string) => void;
}) {
  const mine = data.items.filter((item) => item.reporterId === currentReporterId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const claims = data.claims;
  const myFoundItemIds = new Set(mine.filter((item) => item.type === 'found').map((item) => item.id));
  const incomingClaims = data.claims.filter((claim) => myFoundItemIds.has(claim.itemId));
  return (
    <>
      <div className="page-intro page-intro-compact">
        <div><div className="eyebrow">YOUR CASE FILE</div><h1>My reports<span className="title-period">.</span></h1><p>Follow your reports and keep an eye on claim updates.</p></div>
        <button type="button" className="button button-primary glass-button glass-button--primary" onClick={() => onReport('lost')}><Plus size={16} />New report</button>
      </div>
      <div className="case-summary-grid">
        <div className="case-summary"><span className="case-summary-icon"><FileText size={17} /></span><span><strong>{mine.length}</strong><small>Reports you've filed</small></span></div>
        <div className="case-summary"><span className="case-summary-icon case-summary-lime"><HeartHandshake size={17} /></span><span><strong>{claims.length}</strong><small>Claims you've submitted</small></span></div>
        <div className="case-summary"><span className="case-summary-icon case-summary-blue"><Sparkles size={17} /></span><span><strong>{data.agentRuns.filter((run) => mine.some((item) => item.id === run.itemId)).length}</strong><small>Agent reviews completed</small></span></div>
      </div>
      <section className="panel report-list-panel">
        <div className="panel-heading"><div><div className="eyebrow">OPEN CASES</div><h2>Your neighborhood reports</h2></div><span className="case-count">{mine.length} total</span></div>
        {mine.length ? <div className="my-report-list">{mine.map((item) => {
          const best = itemMatches(item, data.items).at(0);
          return <button type="button" className="my-report-row glass-row" key={item.id} onClick={() => onOpen(item)}><ItemThumbnail item={item} className="my-report-art" /><span className="my-report-main"><span><StatusPill type={item.type} /><small>{item.category}</small></span><strong>{item.title}</strong><small><MapPin size={12} />{item.location} · reported {relativeTime(item.createdAt)}</small></span><span className="my-report-end">{best ? <MatchBadge score={best.score} /> : <span className="waiting-label"><Clock3 size={13} />Searching</span>}<ChevronRight size={17} /></span></button>;
        })}</div> : <EmptyState title="Your case file is clear" message="File a lost or found report and your detective squad will get right on it." action="File your first report" onAction={() => onReport('lost')} />}
      </section>
      <section className="panel claims-panel" aria-labelledby="submitted-claims-heading">
        <div className="panel-heading"><div><div className="eyebrow">CLAIMANT STATUS</div><h2 id="submitted-claims-heading">Claims you've submitted</h2></div><ShieldCheck className="panel-heading-icon" size={20} /></div>
        {claims.length ? <div className="claim-list">{claims.map((claim) => {
          const item = data.items.find((candidate) => candidate.id === claim.itemId);
          return <div className="claim-row" key={claim.id}><span className="claim-row-icon"><HeartHandshake size={16} /></span><span className="claim-row-main"><strong>{item?.title ?? 'Community item'}</strong><small>Submitted {relativeTime(claim.createdAt)}</small></span><ClaimStatusTag status={claim.status} /></div>;
        })}</div> : <div className="claims-empty"><div><strong>No claims yet.</strong><span>Found something that looks like yours? Share one private clue to request a review.</span></div><span className="claims-empty-badge"><ShieldCheck size={17} /> PRIVATE BY DESIGN</span></div>}
        <p className="review-disclaimer"><Info size={13} />An “Evidence aligns” status is a promising lead, not automatic verification. A person must review the private evidence.</p>
      </section>
      <section className="panel incoming-claims-panel" aria-labelledby="incoming-claims-heading">
        <div className="panel-heading"><div><div className="eyebrow">DEMO OWNER INBOX</div><h2 id="incoming-claims-heading">Incoming claims</h2></div><span className="demo-only-tag">DEMO ONLY</span></div>
        <p className="incoming-claims-intro">Claims on found reports filed in this browser. Open one to compare private evidence and record a decision.</p>
        {incomingClaims.length ? <div className="incoming-claim-list">{incomingClaims.map((claim) => {
          const item = data.items.find((candidate) => candidate.id === claim.itemId);
          if (!item) return null;
          const pending = claim.status === 'review' || claim.status === 'promising';
          return <button type="button" className="incoming-claim-row glass-row" key={claim.id} aria-label={`Review claim for ${item.title}`} onClick={() => onReviewClaim(claim.id)}>
            <span className="claim-row-icon"><HeartHandshake size={16} /></span>
            <span className="claim-row-main"><strong>{item.title}</strong><small>Received {relativeTime(claim.createdAt)}</small></span>
            <ClaimStatusTag status={claim.status} />
            <span className="incoming-claim-action">{pending ? 'Review' : 'View'}<ChevronRight size={14} /></span>
          </button>;
        })}</div> : <div className="claims-empty"><div><strong>No incoming claims yet.</strong><span>Claims on found reports you file in this browser will appear here.</span></div><span className="claims-empty-badge">DEMO REVIEWER MODE</span></div>}
        <p className="demo-review-note"><Info size={13} />Demo functionality only: there is no sign-in. Anyone using this browser can open reviewer controls.</p>
      </section>
    </>
  );
}

function ActivityView({ data, onOpenItem, onReport }: { data: AppData; onOpenItem: (item: ItemReport) => void; onReport: (type: ItemType) => void }) {
  const sortedRuns = [...data.agentRuns].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <>
      <div className="page-intro page-intro-compact">
        <div><div className="eyebrow eyebrow-with-dot"><span className="live-dot" />RULES-BASED MULTI-AGENT WORKFLOW</div><h1>Agent activity<span className="title-period">.</span></h1><p>Five specialist checks turn each report into better leads.</p></div>
        <span className="workflow-chip"><span className="workflow-chip-dot" />{sortedRuns.length} case reviews</span>
      </div>
      <div className="workflow-explainer"><div className="workflow-mark"><Sparkles size={21} /></div><div><strong>Meet the detective squad</strong><p>These focused, transparent agents use listing text, category, time, and location to rank leads. They do not decide ownership, and no private clue is displayed in the public feed.</p></div></div>
      <div className="workflow-legend">CASE WORKFLOW <span /><span className="legend-line" /></div>
      {sortedRuns.length ? <div className="activity-list">{sortedRuns.map((run) => <AgentRunCard key={run.id} run={run} onOpen={() => { const item = data.items.find((candidate) => candidate.id === run.itemId); if (item) onOpenItem(item); }} />)}</div> : <EmptyState title="No investigations yet" message="File a report and the rules-based workflow will begin." action="Start a report" onAction={() => onReport('lost')} />}
      <div className="activity-footnote"><ShieldCheck size={15} /><span>Matching is assistive only. Every item return must be verified and agreed to by a person.</span></div>
    </>
  );
}

function AgentRunCard({ run, onOpen }: { run: AgentRun; onOpen: () => void }) {
  const confidence = getConfidenceTier(run.confidence);
  return (
    <article className="activity-card">
      <div className="activity-timeline"><span className="activity-node"><Sparkles size={14} /></span></div>
      <div className="activity-card-content">
        <div className="activity-card-head"><div><span className="eyebrow">CASE REVIEW · {relativeTime(run.createdAt).toUpperCase()}</span><h2>{run.itemTitle}</h2></div><button type="button" className="quiet-icon glass-button glass-button--icon activity-open" aria-label={`Open ${run.itemTitle}`} onClick={onOpen}><ArrowUpRight size={17} /></button></div>
        <div className="agent-steps-grid">{run.steps.map((step, index) => <div key={step.name} className={`agent-step ${step.status === 'attention' ? 'step-attention' : ''}`}><span className="step-index">0{index + 1}</span><span className="step-check">{step.status === 'complete' ? <Check size={12} /> : <Clock3 size={12} />}</span><span className="step-name">{step.name}</span><p>{step.description}</p></div>)}</div>
        {run.confidence > 0 && <div className={`activity-match-result activity-${confidence}`}><span className="activity-result-label"><Crosshair size={14} /> TOP RANKED CLUE</span><span className="activity-result-copy"><strong>{run.confidence}% · {confidenceLabel(confidence)}</strong><small>{confidence === 'weak' ? 'Weak clue, not a likely match.' : 'Use this as a lead, never as ownership proof.'}</small>{run.matchReasons?.length ? <small className="activity-match-reasons">Why: {run.matchReasons.join(' · ')}</small> : null}{run.matchCautions?.length ? <small className="activity-match-cautions">Caution: {run.matchCautions.join(' · ')}</small> : null}</span><button type="button" className="glass-link" onClick={onOpen}>Review case <ArrowRight size={13} /></button></div>}
      </div>
    </article>
  );
}

interface ReportFormProps {
  initialType: ItemType;
  onClose: () => void;
  onSubmit: (item: ItemReport) => void;
}

function ReportModal({ initialType, onClose, onSubmit }: ReportFormProps) {
  const [type, setType] = useState<ItemType>(initialType);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(CATEGORY_OPTIONS[0]);
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [occurredAt, setOccurredAt] = useState(new Date().toISOString().slice(0, 10));
  const [proofClue, setProofClue] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [photo, setPhoto] = useState<string | undefined>();
  const [formError, setFormError] = useState('');
  const [imageBusy, setImageBusy] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLock = useRef(false);
  const { isClosing, close } = useModalExit(onClose);

  const handlePhoto = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setFormError('Please choose an image file.'); return; }
    if (file.size > 15 * 1024 * 1024) { setFormError('That image is over 15 MB. Please choose a smaller photo.'); return; }
    setFormError(''); setImageBusy(true);
    try { setPhoto(await compressImage(file)); }
    catch { setFormError('We could not read that image. Try a different file.'); }
    finally { setImageBusy(false); }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitLock.current || imageBusy) return;
    if (!title.trim() || !description.trim() || !location.trim()) { setFormError('Add the item name, a few details, and a location to continue.'); return; }
    if (type === 'lost' && !proofClue.trim()) { setFormError('Add one private detail to help verify the real owner later.'); return; }
    const item: ItemReport = {
      id: createId('case'), type, title: title.trim(), category, description: description.trim(),
      location: location.trim(), occurredAt, createdAt: new Date().toISOString(), photo,
      proofClue: type === 'lost' ? proofClue.trim() : undefined,
      contactEmail: contactEmail.trim() || undefined,
      reporterId: currentReporterId, demo: false, status: 'open',
    };
    submitLock.current = true;
    setIsSubmitting(true);
    close(() => onSubmit(item));
  };

  return (
    <ModalFrame onClose={close} isClosing={isClosing} className="report-modal">
      <div className="modal-heading"><div><div className="eyebrow">ADD A CLUE TO THE BOARD</div><h2>{type === 'lost' ? 'Let’s get it back.' : 'Good catch, neighbor.'}</h2><p>A few details help our agents find the right lead.</p></div><button className="modal-close glass-button glass-button--icon" onClick={() => close()} aria-label="Close report form"><X size={19} /></button></div>
      <div className="report-type-switch" role="tablist" aria-label="Report type"><button type="button" role="tab" aria-selected={type === 'lost'} className={`glass-button glass-button--segmented ${type === 'lost' ? 'report-type-active' : ''}`} onClick={() => setType('lost')}><span className="type-radio" />I lost something</button><button type="button" role="tab" aria-selected={type === 'found'} className={`glass-button glass-button--segmented ${type === 'found' ? 'report-type-active' : ''}`} onClick={() => setType('found')}><span className="type-radio" />I found something</button></div>
      <form className="report-form" onSubmit={submit}>
        <div className="form-field"><label htmlFor="item-title">What is the item? <span>*</span></label><input id="item-title" maxLength={80} data-modal-autofocus placeholder="e.g. Black wireless earbuds case" value={title} onChange={(event) => setTitle(event.target.value)} required /></div>
        <div className="form-row">
          <div className="form-field"><label htmlFor="item-category">Category <span>*</span></label><div className="select-wrap"><select id="item-category" value={category} onChange={(event) => setCategory(event.target.value)}>{CATEGORY_OPTIONS.map((option) => <option key={option}>{option}</option>)}</select><ChevronDown size={15} /></div></div>
          <div className="form-field"><label htmlFor="item-date">When? <span>*</span></label><input id="item-date" type="date" value={occurredAt} onChange={(event) => setOccurredAt(event.target.value)} required /></div>
        </div>
        <div className="form-field"><label htmlFor="item-description">Describe it <span>*</span><small>Color, brand, or anything you noticed</small></label><textarea id="item-description" rows={3} maxLength={450} placeholder="A forest green bottle with a sticker near the base..." value={description} onChange={(event) => setDescription(event.target.value)} required /></div>
        <div className="form-field"><label htmlFor="item-location">Where was it {type === 'lost' ? 'last seen' : 'found'}? <span>*</span></label><div className="input-with-icon"><MapPin size={16} /><input id="item-location" maxLength={120} placeholder="e.g. T-Hub, Hitec City" value={location} onChange={(event) => setLocation(event.target.value)} required /></div></div>
        <div className="form-field"><label>Photo <small>Optional, but it can make a big difference</small></label><label className={`upload-zone ${photo ? 'upload-has-photo' : ''}`}>
          <input type="file" accept="image/*" aria-label="Upload an item photo" onChange={(event) => { void handlePhoto(event.target.files?.[0]); event.currentTarget.value = ''; }} />
          {photo ? <><img src={photo} alt="Item preview" /><span className="upload-change"><CheckCircle2 size={15} /> Photo ready — tap to replace</span></> : <><span className="upload-icon">{imageBusy ? <span className="tiny-spinner" /> : <Upload size={18} />}</span><span><strong>{imageBusy ? 'Preparing your photo…' : 'Add a photo'}</strong><small>JPG, PNG, WEBP · up to 15 MB</small></span><span className="upload-browse">Browse</span></>}
        </label></div>
        {type === 'lost' ? <div className="form-field private-field"><label htmlFor="proof-clue">Private ownership clue <span>*</span><small>Never shown publicly — only use it to verify a claim</small></label><div className="private-input"><ShieldCheck size={15} /><input id="proof-clue" maxLength={140} placeholder="A detail only you would know" value={proofClue} onChange={(event) => setProofClue(event.target.value)} required /></div></div> : <div className="form-field"><label htmlFor="contact-email">Contact email <small>Optional, for a safe handoff</small></label><input id="contact-email" type="email" maxLength={160} placeholder="you@example.com" value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} /></div>}
        {formError && <div className="form-error" role="alert"><Info size={15} />{formError}</div>}
        <div className="form-privacy"><ShieldCheck size={15} /><span>{type === 'lost' ? 'Your private clue stays out of public listings and helps review ownership.' : 'Meet in a public place. Never share an address or sensitive personal details.'}</span></div>
        <div className="modal-actions"><button type="button" className="button button-quiet glass-button glass-button--secondary" onClick={() => close()}>Cancel</button><button type="submit" className="button button-primary glass-button glass-button--primary" disabled={imageBusy || isSubmitting} aria-busy={imageBusy || isSubmitting}>{(imageBusy || isSubmitting) && <span className="button-spinner" aria-hidden="true" />}{imageBusy ? 'Preparing photo…' : isSubmitting ? 'Saving report…' : type === 'lost' ? 'Start the search' : 'Post found item'}{!imageBusy && !isSubmitting && <ArrowRight size={15} />}</button></div>
        <p className="local-note"><Database size={12} />Local demo: this report is saved in this browser.</p>
      </form>
    </ModalFrame>
  );
}

function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const maxEdge = 1280;
      const scale = Math.min(1, maxEdge / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) { URL.revokeObjectURL(objectUrl); reject(new Error('Image canvas unavailable')); return; }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const result = canvas.toDataURL('image/jpeg', 0.76);
      URL.revokeObjectURL(objectUrl);
      resolve(result);
    };
    image.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error('Image could not be decoded')); };
    image.src = objectUrl;
  });
}

function useModalExit(onClose: () => void) {
  const [isClosing, setIsClosing] = useState(false);
  const closingRef = useRef(false);
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => () => {
    if (timerRef.current !== undefined) window.clearTimeout(timerRef.current);
  }, []);

  const close = (afterExit?: () => void) => {
    if (closingRef.current) return;
    closingRef.current = true;
    setIsClosing(true);
    const reduceMotion = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    timerRef.current = window.setTimeout(() => {
      afterExit?.();
      onClose();
    }, reduceMotion ? 0 : 145);
  };

  return { isClosing, close };
}

function ModalFrame({ children, onClose, isClosing = false, className = '' }: {
  children: ReactNode; onClose: () => void; isClosing?: boolean; className?: string;
}) {
  const panelRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = panelRef.current;
    const focusableSelector = 'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])';
    if (panel && !panel.contains(document.activeElement)) {
      (panel.querySelector<HTMLElement>('[data-modal-autofocus], [autofocus]')
        ?? panel.querySelector<HTMLElement>(focusableSelector)
        ?? panel).focus();
    }

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panel) return;
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(focusableSelector));
      if (focusable.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  return <div className={`modal-backdrop ${isClosing ? 'modal-backdrop-closing' : ''}`} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section ref={panelRef} tabIndex={-1} className={`modal-panel ${className} ${isClosing ? 'modal-panel-closing' : ''}`} role="dialog" aria-modal="true">{children}</section></div>;
}

function ClaimModal({ item, items, onClose, onSubmit }: {
  item: ItemReport; items: ItemReport[]; onClose: () => void; onSubmit: (claim: OwnershipClaim) => void;
}) {
  const [details, setDetails] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLock = useRef(false);
  const { isClosing, close } = useModalExit(onClose);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitLock.current) return;
    if (details.trim().length < 3) { setError('Share one specific detail that helps identify your item.'); return; }
    const ownMatch = findMatches(item, items).find((match) => {
      const fullCandidate = items.find((candidate) => candidate.id === match.item.id);
      return fullCandidate?.type === 'lost' && fullCandidate.reporterId === currentReporterId;
    });
    const privateLostReport = ownMatch ? items.find((candidate) => candidate.id === ownMatch.item.id) : undefined;
    const clueScore = privateLostReport?.proofClue ? clueSimilarity(details, privateLostReport.proofClue) : 0;
    const status: ClaimStatus = ownMatch && clueScore >= 0.35 ? 'promising' : 'review';
    const claim: OwnershipClaim = {
      id: createId('claim'), itemId: item.id, createdAt: new Date().toISOString(),
      details: details.trim(), contactEmail: contactEmail.trim() || undefined,
      status, matchedLostItemId: ownMatch?.item.id,
    };
    submitLock.current = true;
    setIsSubmitting(true);
    close(() => onSubmit(claim));
  };
  return (
    <ModalFrame onClose={close} isClosing={isClosing} className="claim-modal">
      <div className="modal-heading"><div><div className="eyebrow">OWNERSHIP CHECK</div><h2>Is this one yours?</h2><p>Share a private detail that is not visible in the listing.</p></div><button className="modal-close glass-button glass-button--icon" onClick={() => close()} aria-label="Close claim form"><X size={19} /></button></div>
      <div className="claim-item-preview"><ItemThumbnail item={item} className="claim-preview-art" /><span><small>FOUND ITEM</small><strong>{item.title}</strong><span><MapPin size={12} />{item.location}</span></span></div>
      <form className="report-form" onSubmit={submit}>
        <div className="claim-safety-copy"><ShieldCheck size={17} /><span>For example: a small mark, a hidden sticker, or what was inside. This answer is kept private.</span></div>
        <div className="form-field"><label htmlFor="claim-details">What detail can verify it is yours? <span>*</span></label><textarea id="claim-details" rows={3} maxLength={280} placeholder="A detail that you did not include in the public post..." value={details} onChange={(event) => setDetails(event.target.value)} required data-modal-autofocus /></div>
        <div className="form-field"><label htmlFor="claim-email">Contact email <small>Optional for this local demo</small></label><input id="claim-email" type="email" maxLength={160} placeholder="you@example.com" value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} /></div>
        {error && <div className="form-error" role="alert"><Info size={15} />{error}</div>}
        <div className="form-privacy"><Info size={15} /><span>A promising match is not automatic proof. A person must agree to the handoff.</span></div>
        <div className="modal-actions"><button type="button" className="button button-quiet glass-button glass-button--secondary" onClick={() => close()}>Cancel</button><button type="submit" className="button button-primary glass-button glass-button--primary" disabled={isSubmitting} aria-busy={isSubmitting}>{isSubmitting && <span className="button-spinner" aria-hidden="true" />} {isSubmitting ? 'Sending claim…' : 'Submit private claim'} {!isSubmitting && <ArrowRight size={15} />}</button></div>
        <p className="local-note"><Database size={12} />Claim details are stored only in this browser in demo mode.</p>
      </form>
    </ModalFrame>
  );
}

function ClaimReviewModal({
  claim, foundItem, lostItem, onClose, onDecision,
}: {
  claim: OwnershipClaim; foundItem: ItemReport; lostItem?: ItemReport;
  onClose: () => void; onDecision: (status: 'verified' | 'rejected') => void;
}) {
  const privateClue = lostItem?.proofClue?.trim();
  const overlap = privateClue ? clueSimilarity(claim.details, privateClue) : null;
  const overlapLabel = overlap === null
    ? 'No linked private clue'
    : overlap >= 0.7 ? 'High text overlap' : overlap >= 0.35 ? 'Some text overlap' : 'Low text overlap';
  const canReview = claim.status === 'review' || claim.status === 'promising';
  const [isDeciding, setIsDeciding] = useState(false);
  const decisionLock = useRef(false);
  const { isClosing, close } = useModalExit(onClose);
  const decide = (status: 'verified' | 'rejected') => {
    if (!canReview || decisionLock.current) return;
    decisionLock.current = true;
    setIsDeciding(true);
    close(() => onDecision(status));
  };

  return (
    <ModalFrame onClose={close} isClosing={isClosing} className="claim-review-modal">
      <div className="modal-heading"><div><div className="eyebrow">PRIVATE OWNERSHIP REVIEW</div><h2>Review incoming claim</h2><p>Compare the claimant’s answer with the private clue saved on their lost report.</p></div><button className="modal-close glass-button glass-button--icon" onClick={() => close()} aria-label="Close claim review"><X size={19} /></button></div>
      <div className="claim-review-item"><ItemThumbnail item={foundItem} className="claim-preview-art" /><span><small>YOUR FOUND REPORT</small><strong>{foundItem.title}</strong><span><MapPin size={12} />{foundItem.location}</span></span></div>
      <section className="claim-evidence-comparison" aria-labelledby="claim-evidence-heading">
        <div className="eyebrow" id="claim-evidence-heading">PRIVATE EVIDENCE COMPARISON</div>
        <div className="claim-evidence-grid">
          <div className="claim-evidence-copy"><small>CLAIMANT’S ANSWER</small><blockquote>{claim.details}</blockquote></div>
          <div className="claim-overlap"><small>TEXT OVERLAP</small><strong>{overlap === null ? '—' : `${Math.round(overlap * 100)}%`}</strong><span>{overlapLabel}</span></div>
          <div className="claim-evidence-copy claim-private-clue"><small>PRIVATE CLUE FROM LOST REPORT</small>{privateClue ? <blockquote>{privateClue}</blockquote> : <p>No linked lost report or private clue is available in this browser.</p>}</div>
        </div>
        <p className="claim-review-guidance">Overlap is only a review aid—not proof. A public match score never approves a claim; only an explicit reviewer decision changes its status.</p>
      </section>
      <div className="claim-demo-banner"><ShieldCheck size={17} /><span><strong>Demo reviewer controls</strong><small>No sign-in is used. Anyone with access to this browser can review these claims.</small></span></div>
      {canReview ? <div className="claim-review-actions"><button type="button" className="button button-reject glass-button glass-button--danger" onClick={() => decide('rejected')} disabled={isDeciding} aria-busy={isDeciding}>{isDeciding && <span className="button-spinner" aria-hidden="true" />}{isDeciding ? 'Rejecting…' : <><X size={15} />Reject Claim</>}</button><button type="button" className="button button-primary glass-button glass-button--primary" onClick={() => decide('verified')} disabled={isDeciding} aria-busy={isDeciding}>{isDeciding && <span className="button-spinner" aria-hidden="true" />}{isDeciding ? 'Approving…' : <><Check size={15} />Approve Claim</>}</button></div> : <div className="claim-review-final"><ClaimStatusTag status={claim.status} /><span>This claim has already been reviewed.</span></div>}
      <p className="local-note"><Database size={12} />Private claim data is stored in this browser’s local demo only.</p>
    </ModalFrame>
  );
}

function DetailModal({ item, items, claims, onClose, onOpen, onClaim }: {
  item: ItemReport; items: ItemReport[]; claims: OwnershipClaim[];
  onClose: () => void; onOpen: (item: ItemReport) => void; onClaim: (item: ItemReport) => void;
}) {
  const matches = itemMatches(item, items).slice(0, 3);
  const ownClaim = claims.find((claim) => claim.itemId === item.id);
  const { isClosing, close } = useModalExit(onClose);
  return (
    <ModalFrame onClose={close} isClosing={isClosing} className="detail-modal">
      <button className="modal-close detail-close glass-button glass-button--icon" onClick={() => close()} aria-label="Close item details"><X size={19} /></button>
      <ItemArtwork item={item} />
      <div className="detail-body">
        <div className="detail-kicker"><StatusPill type={item.type} /><span>{item.category}</span><span>·</span><span>Posted {relativeTime(item.createdAt)}</span></div>
        <h2>{item.title}</h2>
        <p className="detail-description">{item.description}</p>
        <div className="detail-facts"><span><MapPin size={15} /><span><small>{item.type === 'lost' ? 'LAST SEEN' : 'FOUND AT'}</small><strong>{item.location}</strong></span></span><span><CalendarDays size={15} /><span><small>WHEN</small><strong>{formatDate(item.occurredAt)}</strong></span></span></div>
        {item.demo && <div className="detail-demo-note"><Info size={14} />Community sample listing to help you explore the demo.</div>}
        {matches.length > 0 && <div className="detail-matches"><div className="eyebrow detail-match-heading">RELATED CLUES <span className="detail-match-count">{matches.length}</span><small>Ranked using public report details only; a weak clue is not a likely match.</small></div>{matches.map((match) => <button type="button" className="detail-match-row glass-row" key={match.item.id} onClick={() => onOpen(match.item)}><ItemThumbnail item={match.item} className="detail-match-thumb" /><span className="detail-match-copy"><strong>{match.item.title}</strong><small><MapPin size={11} />{match.item.location}</small><span className="detail-match-reasons">{match.reasons.join(' · ')}</span>{match.cautions.length > 0 && <span className="detail-match-cautions">Caution: {match.cautions.join(' · ')}</span>}</span><MatchBadge score={match.score} /><ChevronRight size={14} /></button>)}</div>}
        {ownClaim && <div className="claim-existing"><ClaimStatusTag status={ownClaim.status} /><span>Your private claim is on this browser.</span></div>}
        {item.type === 'found' && !ownClaim && <button className="button button-primary glass-button glass-button--primary detail-claim-button" onClick={() => onClaim(item)}><ShieldCheck size={16} />I think this is mine <ArrowRight size={15} /></button>}
        {item.type === 'lost' && <div className="detail-private-note"><ShieldCheck size={16} /><span>Ownership clue is private. It is never shared on the public listing.</span></div>}
      </div>
    </ModalFrame>
  );
}

function Toast({ message, onClose }: { message: string; onClose: () => void }) {
  return <div className="toast" role="status"><span className="toast-check"><Check size={15} /></span><span>{message}</span><button type="button" className="quiet-icon glass-button glass-button--icon" onClick={onClose} aria-label="Dismiss message"><X size={15} /></button></div>;
}

export default function App() {
  const [data, setData] = useState<AppData>(() => repository.load());
  const [view, setView] = useState<View>('overview');
  const [filter, setFilter] = useState<FeedFilter>('all');
  const [search, setSearch] = useState('');
  const [reportType, setReportType] = useState<ItemType>('lost');
  const [showReport, setShowReport] = useState(false);
  const [selectedItem, setSelectedItem] = useState<ItemReport | null>(null);
  const [claimTarget, setClaimTarget] = useState<ItemReport | null>(null);
  const [reviewingClaimId, setReviewingClaimId] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => { repository.save(data); }, [data]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const filteredItems = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return [...data.items]
      .filter((item) => filter === 'all' || item.type === filter)
      .filter((item) => !query || `${item.title} ${item.category} ${item.description} ${item.location}`.toLocaleLowerCase().includes(query))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [data.items, filter, search]);
  const dashboardItems = view === 'overview' ? filteredItems.slice(0, 4) : filteredItems;
  const reviewingClaim = data.claims.find((claim) => claim.id === reviewingClaimId);
  const reviewFoundItem = reviewingClaim
    ? data.items.find((item) => item.id === reviewingClaim.itemId && item.type === 'found')
    : undefined;
  const reviewLostItem = reviewingClaim?.matchedLostItemId
    ? data.items.find((item) => item.id === reviewingClaim.matchedLostItemId && item.type === 'lost')
    : undefined;

  const openReport = (type: ItemType) => { setReportType(type); setShowReport(true); setMobileMenuOpen(false); };
  const changeView = (nextView: View) => { setView(nextView); setMobileMenuOpen(false); if (nextView !== 'browse') setSearch(''); };
  const submitReport = (item: ItemReport) => {
    const items = [item, ...data.items];
    const run = runTriage(item, items);
    setData((current) => ({ ...current, items: [item, ...current.items], agentRuns: [run, ...current.agentRuns] }));
    setShowReport(false);
    setView('overview');
    setFilter('all');
    setSearch('');
    setToast(run.confidence >= 58 ? `Report posted — your agents found a ${run.confidence}% lead to review.` : 'Report posted — your five-agent squad is on the case.');
  };
  const submitClaim = (claim: OwnershipClaim) => {
    setData((current) => ({ ...current, claims: [claim, ...current.claims] }));
    setClaimTarget(null);
    setSelectedItem(null);
    setToast(claim.status === 'promising' ? 'Private claim received — evidence aligns. A person still needs to confirm the handoff.' : 'Private claim received — it is queued for a manual review.');
  };
  const decideClaim = (claimId: string, status: 'verified' | 'rejected') => {
    const claim = data.claims.find((candidate) => candidate.id === claimId);
    const foundItem = claim && data.items.find((item) => item.id === claim.itemId && item.type === 'found');
    const pending = claim && (claim.status === 'review' || claim.status === 'promising');
    if (!claim || !foundItem || foundItem.reporterId !== currentReporterId || !pending) return;
    setData((current) => ({
      ...current,
      claims: current.claims.map((candidate) => candidate.id === claimId ? { ...candidate, status } : candidate),
    }));
    setReviewingClaimId(null);
    setToast(status === 'verified' ? 'Claim approved — the claimant status is now Verified.' : 'Claim rejected — the claimant status is now Rejected.');
  };
  const handleSearchSubmit = () => { setView('browse'); setMobileMenuOpen(false); };

  return (
    <div className="app-shell">
      <TopBar search={search} onSearch={setSearch} onSearchSubmit={handleSearchSubmit} onReport={() => openReport('lost')} mobileMenuOpen={mobileMenuOpen} onMenu={() => setMobileMenuOpen((open) => !open)} />
      <div className="app-body">
        <div className={`sidebar-wrap ${mobileMenuOpen ? 'sidebar-visible' : ''}`}><Sidebar view={view} setView={changeView} onReport={() => openReport('lost')} /></div>
        <main className="main-content">
          <div key={view} className={`view-transition view-${view}`}>
            {view === 'overview' && <DashboardView data={data} feedItems={dashboardItems} filter={filter} onFilter={setFilter} onOpen={setSelectedItem} onReport={openReport} onBrowse={() => changeView('browse')} onActivity={() => changeView('activity')} />}
            {view === 'browse' && <BrowseView data={data} items={filteredItems} filter={filter} onFilter={setFilter} onOpen={setSelectedItem} onReport={openReport} />}
            {view === 'reports' && <ReportsView data={data} onOpen={setSelectedItem} onReport={openReport} onReviewClaim={setReviewingClaimId} />}
            {view === 'activity' && <ActivityView data={data} onOpenItem={setSelectedItem} onReport={openReport} />}
          </div>
          <footer className="page-footer"><span>TRACE<span className="footer-period">.</span> · A little detective work, a lot of community.</span><span>LOCAL DEMO MODE <span className="live-dot" /></span></footer>
        </main>
      </div>
      {showReport && <ReportModal initialType={reportType} onClose={() => setShowReport(false)} onSubmit={submitReport} />}
      {selectedItem && !claimTarget && <DetailModal item={selectedItem} items={data.items} claims={data.claims} onClose={() => setSelectedItem(null)} onOpen={setSelectedItem} onClaim={(item) => { setSelectedItem(null); setClaimTarget(item); }} />}
      {claimTarget && <ClaimModal item={claimTarget} items={data.items} onClose={() => setClaimTarget(null)} onSubmit={submitClaim} />}
      {reviewingClaim && reviewFoundItem && <ClaimReviewModal key={reviewingClaim.id} claim={reviewingClaim} foundItem={reviewFoundItem} lostItem={reviewLostItem} onClose={() => setReviewingClaimId(null)} onDecision={(status) => decideClaim(reviewingClaim.id, status)} />}
      {toast && <Toast message={toast} onClose={() => setToast('')} />}
    </div>
  );
}
