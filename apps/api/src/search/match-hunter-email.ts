import type { HunterEmailRow } from './hunter.service';

const STOP = new Set([
  'the',
  'and',
  'for',
  'des',
  'les',
  'une',
  'dans',
  'avec',
  'pour',
  'chez',
]);

function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .split(/\W+/)
    .filter((t) => t.length > 2 && !STOP.has(t));
}

export function scoreHunterEmail(
  e: HunterEmailRow,
  title: string,
  role: string,
): number {
  const t = tokens(`${title} ${role}`);
  const hay = `${e.position ?? ''} ${e.position_raw ?? ''} ${e.department ?? ''} ${e.seniority ?? ''}`.toLowerCase();
  const overlap = t.filter((w) => hay.includes(w)).length;
  let score =
    overlap * 14 +
    e.confidence * 0.45 +
    (e.type === 'personal' ? 18 : 0) +
    (e.linkedin ? 6 : 0) +
    (e.twitter ? 3 : 0);
  if (e.verification?.status?.toLowerCase() === 'valid') score += 14;
  return score;
}

export function sortHunterEmailsByRelevance(
  emails: HunterEmailRow[],
  title: string,
  role: string,
): HunterEmailRow[] {
  return [...emails].sort(
    (a, b) => scoreHunterEmail(b, title, role) - scoreHunterEmail(a, title, role),
  );
}

/**
 * Choisit la ligne Hunter la plus alignée avec titre + rôle saisis.
 */
export function pickBestHunterEmail(
  emails: HunterEmailRow[],
  title: string,
  role: string,
): HunterEmailRow | null {
  if (!emails.length) return null;

  const t = tokens(`${title} ${role}`);
  let best: HunterEmailRow | null = null;
  let bestScore = -1;

  for (const e of emails) {
    const hay = `${e.position ?? ''} ${e.position_raw ?? ''} ${e.department ?? ''} ${e.seniority ?? ''}`.toLowerCase();
    const overlap = t.filter((w) => hay.includes(w)).length;
    let score =
      overlap * 14 +
      e.confidence * 0.45 +
      (e.type === 'personal' ? 18 : 0);
    if (e.linkedin) score += 6;
    if (e.twitter) score += 3;
    if (e.verification?.status?.toLowerCase() === 'valid') score += 14;
    if (score > bestScore) {
      bestScore = score;
      best = e;
    }
  }

  if (bestScore < 8) {
    const personal = emails.filter((e) => e.type === 'personal');
    const pool = personal.length ? personal : emails;
    return [...pool].sort((a, b) => b.confidence - a.confidence)[0] ?? null;
  }

  return best;
}
