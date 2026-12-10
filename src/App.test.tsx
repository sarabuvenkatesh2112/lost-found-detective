// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { scorePair } from './lib/matching';
import { currentReporterId, repository } from './lib/repository';
import type { AppData, ItemReport } from './lib/types';

class MockImage {
  naturalWidth = 480;
  naturalHeight = 360;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;

  set src(_value: string) {
    queueMicrotask(() => this.onload?.());
  }
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('Image', MockImage);
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:trace-test-image') });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: vi.fn(() => ({ drawImage: vi.fn() })),
  });
  Object.defineProperty(HTMLCanvasElement.prototype, 'toDataURL', {
    configurable: true,
    value: vi.fn(() => 'data:image/jpeg;base64,dGVzdA=='),
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const REVIEW_PRIVATE_CLUE = 'Tiny crescent scratch under the battery cover';

function seedClaimReviewData() {
  const found: ItemReport = {
    id: 'owner-found-mouse', type: 'found', title: 'HP wireless mouse', category: 'Electronics',
    description: 'Wireless optical mouse with silver side buttons and a black scroll wheel.',
    location: 'T-Hub, Hitec City', occurredAt: '2026-12-10', createdAt: '2026-12-10T05:00:00.000Z',
    reporterId: currentReporterId, status: 'open',
  };
  const lost: ItemReport = {
    id: 'claimant-lost-mouse', type: 'lost', title: 'HP computer mouse', category: 'Electronics',
    description: 'Wireless optical mouse with silver side buttons and a black scroll wheel.',
    location: 'T-Hub, Hitec City', occurredAt: '2026-12-10', createdAt: '2026-12-10T04:00:00.000Z',
    reporterId: currentReporterId, proofClue: REVIEW_PRIVATE_CLUE, status: 'open',
  };
  const data: AppData = { items: [found, lost], claims: [], agentRuns: [] };
  localStorage.setItem('trace-demo-store-v1', JSON.stringify(data));
  return { found, lost };
}

function seedReportOnlyData() {
  const found: ItemReport = {
    id: 'single-found-bottle', type: 'found', title: 'Sage water bottle', category: 'Bottles & drinkware',
    description: 'A sage-green bottle with a small silver dent near the base.',
    location: 'Central Library, Hyderabad', occurredAt: '2026-12-10', createdAt: '2026-12-10T05:00:00.000Z',
    reporterId: currentReporterId, status: 'open',
  };
  const data: AppData = { items: [found], claims: [], agentRuns: [] };
  localStorage.setItem('trace-demo-store-v1', JSON.stringify(data));
}

async function submitClaimAndOpenReview(user: ReturnType<typeof userEvent.setup>, answer: string) {
  render(<App />);
  await user.click(screen.getByRole('button', { name: 'Explore items' }));
  await user.click(screen.getByRole('button', { name: 'Open HP wireless mouse' }));
  await user.click(screen.getByRole('button', { name: /i think this is mine/i }));
  const claimDialog = screen.getByRole('dialog');
  await user.type(within(claimDialog).getByLabelText(/what detail can verify it is yours/i), answer);
  await user.click(within(claimDialog).getByRole('button', { name: /submit private claim/i }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await user.click(screen.getByRole('button', { name: 'My reports' }));
  await user.click(screen.getByRole('button', { name: 'Review claim for HP wireless mouse' }));
  return screen.getByRole('dialog');
}

describe('Trace MVP flows', () => {
  it('loads neighborhood sample reports and filters the browse board', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByRole('heading', { name: /good (morning|afternoon|evening), detective/i })).toBeTruthy();
    expect(screen.getAllByText('Black wireless earbuds case').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Green Hydro Flask bottle').length).toBeGreaterThan(0);
    expect(screen.getAllByRole('img', { name: /rules-based lead: \d+%/i }).length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: 'Explore items' }));
    const foundTab = screen.getByRole('tab', { name: /^found$/i });
    await user.click(foundTab);
    expect(foundTab.getAttribute('aria-selected')).toBe('true');
    expect(screen.getAllByText('Black wireless earbuds case').length).toBeGreaterThan(0);
    expect(screen.queryByText('Black AirPods Pro case')).toBeNull();

    await user.click(screen.getByRole('tab', { name: /all items/i }));
    const search = screen.getByRole('textbox', { name: 'Search listings' });
    await user.type(search, 'wallet');
    fireEvent.submit(search.closest('form')!);
    expect(screen.getByText('Brown leather wallet')).toBeTruthy();
    expect(screen.queryByText('Canvas tote bag')).toBeNull();
    const searchAction = screen.getByRole('button', { name: 'Search listings' });
    expect(searchAction.classList.contains('glass-button')).toBe(true);
    searchAction.focus();
    expect(document.activeElement).toBe(searchAction);
    await user.click(searchAction);
    expect(screen.getByText('Brown leather wallet')).toBeTruthy();
  });

  it('backfills cached community photos without overwriting an uploaded photo', () => {
    const uploadedPhoto = 'data:image/jpeg;base64,dXBsb2FkZWQ=';
    const cachedSample: ItemReport = {
      id: 'demo-found-earbuds', type: 'found', title: 'Black wireless earbuds case', category: 'Electronics',
      description: 'Black charging case with the left earbud inside. A tiny blue star sticker is tucked inside the lid.',
      location: 'Raheja Mindspace, Hitec City', occurredAt: '2026-12-10', createdAt: '2026-12-10T05:00:00.000Z',
      photo: uploadedPhoto, demo: true, status: 'open',
    };
    const unrelatedReport: ItemReport = {
      id: 'user-found-umbrella', type: 'found', title: 'Navy umbrella', category: 'Other',
      description: 'Compact navy umbrella with a wooden handle.', location: 'Jubilee Hills',
      occurredAt: '2026-12-10', createdAt: '2026-12-10T05:00:00.000Z',
      photo: 'data:image/jpeg;base64,dXNlci1pbWFnZQ==', reporterId: currentReporterId, status: 'open',
    };
    localStorage.setItem('trace-demo-store-v1', JSON.stringify({ items: [cachedSample, unrelatedReport], claims: [], agentRuns: [] }));

    const loaded = repository.load();
    expect(loaded.items[0]).toMatchObject({
      image: '/demo-assets/earbuds-found-wood.webp', photo: uploadedPhoto,
      description: 'Black charging case with the left earbud inside.',
    });
    expect(loaded.items[1]).toEqual(unrelatedReport);
    const saved = JSON.parse(localStorage.getItem('trace-demo-store-v1') ?? '{}') as AppData;
    expect(saved.items[0]).toMatchObject({ image: '/demo-assets/earbuds-found-wood.webp', photo: uploadedPhoto });
    expect(saved.items[0]?.description).not.toMatch(/blue star sticker/i);
    expect(saved.items[1]).toEqual(unrelatedReport);

    render(<App />);
    expect((screen.getByAltText('Uploaded photo for Black wireless earbuds case') as HTMLImageElement).getAttribute('src')).toBe(uploadedPhoto);
  });

  it('uses local community photos in cards and details, and shows an accessible fallback on image error', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Explore items' }));

    const cardPhotos = Array.from(document.querySelectorAll<HTMLImageElement>('.item-card .item-photo'));
    expect(cardPhotos).toHaveLength(8);
    for (const photo of cardPhotos) {
      expect(photo.getAttribute('src')).toMatch(/^\/demo-assets\/.+\.webp$/);
      expect(photo.getAttribute('alt')).toBeTruthy();
    }
    expect(screen.getAllByText('COMMUNITY SAMPLE')).toHaveLength(8);
    expect(screen.queryByText(/blue star sticker|white mountain sticker|pressed flower mark|soft green glasses case/i)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Open Black wireless earbuds case' }));
    const detail = screen.getByRole('dialog');
    const detailPhoto = within(detail).getByRole('img', { name: 'Black wireless earbuds in an open charging case on weathered wood.' });
    expect(detailPhoto.getAttribute('src')).toBe('/demo-assets/earbuds-found-wood.webp');
    expect(within(detail).getByText('COMMUNITY SAMPLE')).toBeTruthy();

    fireEvent.error(detailPhoto);
    expect(within(detail).getByRole('img', { name: 'Photo unavailable for Black wireless earbuds case' })).toBeTruthy();
    expect(within(detail).getByText('COMMUNITY SAMPLE')).toBeTruthy();
  });

  it('posts a found report without requiring a lost-owner clue and keeps contact private', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /i found something/i }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/what is the item/i), 'Navy umbrella');
    await user.type(within(dialog).getByLabelText(/describe it/i), 'Compact navy umbrella with a wooden handle.');
    await user.type(within(dialog).getByLabelText(/where was it found/i), 'Cafe near Jubilee Hills Check Post');
    await user.type(within(dialog).getByLabelText(/contact email/i), 'finder@example.test');
    expect(within(dialog).queryByLabelText(/private ownership clue/i)).toBeNull();

    const submitReportButton = within(dialog).getByRole('button', { name: /post found item/i });
    expect(submitReportButton.classList.contains('glass-button--primary')).toBe(true);
    await user.click(submitReportButton);
    expect(submitReportButton.getAttribute('aria-busy')).toBe('true');
    expect((submitReportButton as HTMLButtonElement).disabled).toBe(true);
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem('trace-demo-store-v1') ?? '{}') as { items: { title: string; type: string; contactEmail?: string; proofClue?: string }[] };
      const report = saved.items.find((item) => item.title === 'Navy umbrella');
      expect(report?.type).toBe('found');
      expect(report?.contactEmail).toBe('finder@example.test');
      expect(report?.proofClue).toBeUndefined();
    });
    expect(screen.queryByText('finder@example.test')).toBeNull();
  });

  it('accepts a photo, posts a lost report, ranks a match, and submits private ownership evidence', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /i lost something/i }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/what is the item/i), 'Black AirPods Pro case');
    await user.type(within(dialog).getByLabelText(/describe it/i), 'Matte black charging case with the left earbud and a little blue star sticker inside the lid.');
    await user.type(within(dialog).getByLabelText(/where was it last seen/i), 'T-Hub, Hitec City');
    await user.type(within(dialog).getByLabelText(/private ownership clue/i), 'Blue star sticker inside the lid');

    const upload = dialog.querySelector<HTMLInputElement>('input[type="file"]');
    expect(upload).not.toBeNull();
    await user.upload(upload!, new File(['photo'], 'earbuds.png', { type: 'image/png' }));
    expect(await within(dialog).findByAltText('Item preview')).toBeTruthy();

    await user.click(within(dialog).getByRole('button', { name: /start the search/i }));
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem('trace-demo-store-v1') ?? '{}') as { items: { title: string; photo?: string }[]; agentRuns: unknown[] };
      expect(saved.items.some((item) => item.title === 'Black AirPods Pro case' && item.photo?.startsWith('data:image/jpeg'))).toBe(true);
      expect(saved.agentRuns.length).toBeGreaterThan(3);
    });
    expect(await screen.findByText(/agents found a \d+% lead/i)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Explore items' }));
    await user.click(screen.getByRole('button', { name: /open black wireless earbuds case/i }));
    await user.click(screen.getByRole('button', { name: /i think this is mine/i }));
    const claimDialog = screen.getByRole('dialog');
    await user.type(within(claimDialog).getByLabelText(/what detail can verify it is yours/i), 'Blue star sticker inside the lid');
    await user.click(within(claimDialog).getByRole('button', { name: /submit private claim/i }));
    expect(await screen.findByText(/evidence aligns/i)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'My reports' }));
    expect(screen.getByText('Black AirPods Pro case')).toBeTruthy();
    expect(screen.getByText('Evidence aligns')).toBeTruthy();
    const uploadedPhoto = JSON.parse(localStorage.getItem('trace-demo-store-v1') ?? '{}') as { items: { title: string; photo?: string }[] };
    const uploadedReport = uploadedPhoto.items.find((item) => item.title === 'Black AirPods Pro case');
    expect(document.querySelector('.my-report-art img')?.getAttribute('src')).toBe(uploadedReport?.photo);

    await user.click(screen.getByRole('button', { name: 'Agent activity' }));
    for (const label of ['Intake agent', 'Visual cues agent', 'Context agent', 'Match agent', 'Ownership agent']) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
  });

  it('closes the report modal with Escape and restores keyboard focus to its opener', async () => {
    const user = userEvent.setup();
    render(<App />);
    const reportButton = screen.getByRole('button', { name: /i lost something/i });
    await user.click(reportButton);
    const dialog = screen.getByRole('dialog');
    expect(document.activeElement).toBe(within(dialog).getByLabelText(/what is the item/i));

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(reportButton);
  });

  it('lets the found-item reporter approve a claim and immediately shows Verified to the claimant', async () => {
    const user = userEvent.setup();
    const { found, lost } = seedClaimReviewData();
    const answer = 'Tiny crescent scratch under the battery cover';
    expect(scorePair(lost, found)).toBeGreaterThanOrEqual(78);

    const reviewDialog = await submitClaimAndOpenReview(user, answer);
    expect(within(reviewDialog).getAllByText(answer)).toHaveLength(2);
    expect(within(reviewDialog).getByText(/private clue from lost report/i)).toBeTruthy();
    expect(within(reviewDialog).getByText('High text overlap')).toBeTruthy();
    expect(within(reviewDialog).getByText(/demo reviewer controls/i)).toBeTruthy();
    expect(within(reviewDialog).getByText(/public match score never approves a claim/i)).toBeTruthy();
    const beforeDecision = JSON.parse(localStorage.getItem('trace-demo-store-v1') ?? '{}') as { claims: { status: string }[] };
    expect(beforeDecision.claims[0]?.status).toBe('promising');

    const approveButton = within(reviewDialog).getByRole('button', { name: 'Approve Claim' });
    expect(approveButton.classList.contains('glass-button--primary')).toBe(true);
    await user.click(approveButton);
    expect(approveButton.getAttribute('aria-busy')).toBe('true');
    expect((approveButton as HTMLButtonElement).disabled).toBe(true);
    expect(await screen.findAllByText('Verified')).toHaveLength(2);
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem('trace-demo-store-v1') ?? '{}') as { claims: { status: string }[] };
      expect(saved.claims[0]?.status).toBe('verified');
    });
    expect(screen.queryByText(answer)).toBeNull();
    expect(screen.queryByText(REVIEW_PRIVATE_CLUE)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Explore items' }));
    expect(screen.queryByText(answer)).toBeNull();
    expect(screen.queryByText(REVIEW_PRIVATE_CLUE)).toBeNull();
  });

  it('does not auto-approve a high-scoring public match and lets the reporter reject the claim', async () => {
    const user = userEvent.setup();
    const { found, lost } = seedClaimReviewData();
    const unrelatedAnswer = 'The left mouse button feels loose';
    expect(scorePair(lost, found)).toBeGreaterThanOrEqual(78);

    const reviewDialog = await submitClaimAndOpenReview(user, unrelatedAnswer);
    expect(within(reviewDialog).getByText(unrelatedAnswer)).toBeTruthy();
    expect(within(reviewDialog).getByText(REVIEW_PRIVATE_CLUE)).toBeTruthy();
    expect(within(reviewDialog).getByText('Low text overlap')).toBeTruthy();
    const beforeDecision = JSON.parse(localStorage.getItem('trace-demo-store-v1') ?? '{}') as { claims: { status: string }[] };
    expect(beforeDecision.claims[0]?.status).toBe('review');
    expect(beforeDecision.claims[0]?.status).not.toBe('verified');

    const rejectButton = within(reviewDialog).getByRole('button', { name: 'Reject Claim' });
    expect(rejectButton.classList.contains('glass-button--danger')).toBe(true);
    await user.click(rejectButton);
    expect(rejectButton.getAttribute('aria-busy')).toBe('true');
    expect((rejectButton as HTMLButtonElement).disabled).toBe(true);
    expect(await screen.findAllByText('Rejected')).toHaveLength(2);
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem('trace-demo-store-v1') ?? '{}') as { claims: { status: string }[] };
      expect(saved.claims[0]?.status).toBe('rejected');
    });
    expect(screen.queryByText(unrelatedAnswer)).toBeNull();
    expect(screen.queryByText(REVIEW_PRIVATE_CLUE)).toBeNull();
  });

  it('offers a working report action when matching and agent activity are empty', async () => {
    const user = userEvent.setup();
    seedReportOnlyData();
    render(<App />);

    expect(screen.getByText(/rules-based leads compare public item details/i)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /add a report/i }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await user.click(screen.getByRole('button', { name: 'Agent activity' }));
    expect(screen.getByRole('heading', { name: 'No investigations yet' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Start a report' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(within(screen.getByRole('dialog')).getByLabelText(/what is the item/i)).toBeTruthy();
  });
});
