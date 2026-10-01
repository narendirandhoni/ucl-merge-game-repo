/* Shared leaderboard for Unify Merge.
 *
 * Phones and the booth laptop all talk to this endpoint, so everyone sees the
 * same board. State is a single JSON document in Netlify Blobs.
 */
import { getStore } from '@netlify/blobs';

const KEY = 'leaderboard';
const MAX_ENTRIES = 50;
const MAX_SCORE = 500000;
const MODES = ['sprint', 'endless'];

const empty = () => ({ sprint: [], endless: [], divisionTotals: [0, 0, 0, 0] });

function readStore() {
  return getStore({ name: 'unify-merge', consistency: 'strong' });
}

function normalise(board) {
  const safe = empty();
  if (!board || typeof board !== 'object') return safe;
  for (const mode of MODES) {
    if (Array.isArray(board[mode])) safe[mode] = board[mode].slice(0, MAX_ENTRIES);
  }
  if (Array.isArray(board.divisionTotals) && board.divisionTotals.length === 4) {
    safe.divisionTotals = board.divisionTotals.map((n) => clampInt(n, 0, 10_000_000));
  }
  return safe;
}

function clampInt(value, min, max) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function cleanName(value) {
  return String(value ?? '')
    // Names land on a public screen, so strip control characters and angle brackets.
    .replace(/[\u0000-\u001f<>]/g, '')
    .trim()
    .slice(0, 14);
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store'
    }
  });
}

export default async (req) => {
  const store = readStore();

  if (req.method === 'GET') {
    const board = normalise(await store.get(KEY, { type: 'json' }));
    return json(board);
  }

  if (req.method !== 'POST') {
    return json({ error: 'method not allowed' }, 405);
  }

  let payload;
  try {
    payload = await req.json();
  } catch {
    return json({ error: 'invalid json' }, 400);
  }

  const mode = MODES.includes(payload.mode) ? payload.mode : null;
  const name = cleanName(payload.name);
  if (!mode || !name) return json({ error: 'name and mode are required' }, 400);

  const entry = {
    name,
    division: clampInt(payload.division, 0, 3),
    score: clampInt(payload.score, 0, MAX_SCORE),
    ucl: clampInt(payload.ucl, 0, 999),
    at: Date.now()
  };

  const board = normalise(await store.get(KEY, { type: 'json' }));

  board[mode] = [...board[mode], entry]
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_ENTRIES);

  const counts = Array.isArray(payload.divisionCounts) ? payload.divisionCounts : [];
  board.divisionTotals = board.divisionTotals.map(
    (total, index) => total + clampInt(counts[index], 0, 999)
  );

  await store.setJSON(KEY, board);
  return json(board);
};

export const config = { path: '/api/scores' };
