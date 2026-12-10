import { API_BASE_URL, authHeaders, delay, USE_MOCK } from './client.js';
import { loadMockReviewHistory, saveMockReviewHistory } from './mockStore.js';

const allowedOutcomes = new Set([
  'Completed',
  'Completed - no findings',
  'Completed - no extractable text',
  'Failed',
  'Cancelled',
  'Not available (demo mode)',
]);
export async function getReviewHistory() {
  if (USE_MOCK) {
    await delay(200);
    return loadMockReviewHistory()
      .map((entry) => ({ ...entry, findingsCounts: entry.findingsCounts ? { ...entry.findingsCounts } : null }))
      .sort((first, second) => new Date(second.runTime) - new Date(first.runTime));
  }

  const response = await fetch(`${API_BASE_URL}/review-history`, {
    headers: authHeaders(),
  });
  if (!response.ok) throw new Error('Review history could not be loaded. Please try again.');
  return response.json();
}

export async function logReviewRun(entry) {
  if (!allowedOutcomes.has(entry.outcome)) {
    throw new Error('Unsupported review outcome.');
  }

  const logEntry = {
    ...entry,
    id: entry.id || `run-${Date.now()}`,
    runTime: entry.runTime ?? new Date().toISOString(),
    findingsCounts: entry.findingsCounts ? { ...entry.findingsCounts } : null,
  };
  if (!USE_MOCK) {
    const response = await fetch(`${API_BASE_URL}/review-history`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(logEntry),
    });
    if (!response.ok) throw new Error('The review could not be added to history.');
    return response.json();
  }

  await delay(50);
  const current = loadMockReviewHistory();
  const next = [logEntry, ...current];
  saveMockReviewHistory(next);
  return { ...logEntry, findingsCounts: logEntry.findingsCounts ? { ...logEntry.findingsCounts } : null };
}
