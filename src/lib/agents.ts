import { confidenceLabel, findMatches } from './matching';
import type { AgentRun, ItemReport } from './types';

/** A deterministic specialist workflow for the MVP. No external AI or private data leaves this browser. */
export function runTriage(item: ItemReport, items: ItemReport[]): AgentRun {
  const matches = findMatches(item, items);
  const best = matches[0];
  const area = item.location.split(',').map((part) => part.trim()).filter(Boolean).at(-1) ?? item.location;
  const steps: AgentRun['steps'] = [
    {
      name: 'Intake agent',
      description: `Structured “${item.type}” report for ${item.category.toLocaleLowerCase()}.`,
      status: 'complete',
    },
    {
      name: 'Visual cues agent',
      description: item.photo
        ? 'Photo attached; category and written descriptors are ready for comparison.'
        : 'No photo attached yet; using the title and written descriptors.',
      status: item.photo ? 'complete' : 'attention',
    },
    {
      name: 'Context agent',
      description: `Checking the ${area} area and report date against nearby cases.`,
      status: 'complete',
    },
    {
      name: 'Match agent',
      description: best
        ? `${matches.length} candidate${matches.length === 1 ? '' : 's'} ranked; top clue is “${best.item.title}” — ${confidenceLabel(best.confidence).toLocaleLowerCase()} at ${best.score}%.`
        : 'No compatible opposite-side report yet. The listing stays on the neighborhood watchlist.',
      status: best && best.confidence !== 'weak' ? 'complete' : 'attention',
    },
    {
      name: 'Ownership agent',
      description: item.type === 'lost' && item.proofClue
        ? 'Private ownership clue saved for a later claim review; it is not part of the public listing.'
        : 'A person must review any ownership evidence before a handoff.',
      status: 'complete',
    },
  ];

  return {
    id: `run-${item.id}`,
    itemId: item.id,
    itemTitle: item.title,
    createdAt: new Date().toISOString(),
    confidence: best?.score ?? 0,
    matchId: best?.item.id,
    matchReasons: best?.reasons,
    matchCautions: best?.cautions,
    steps,
  };
}
