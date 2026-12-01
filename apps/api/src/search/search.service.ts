import { Injectable } from '@nestjs/common';
import type {
  HunterCompanyInsight,
  OnlinePresence,
  ProspectCandidate,
  ProspectCard,
  ProspectSearchDataSources,
  ProspectSearchResponse,
  ProfileListPreview,
  SourceAttribution,
  SourcedField,
} from '@contactflow/types';
import type {
  HunterCombinedSnippet,
  HunterDiscoverCompanyRow,
  HunterDomainPayload,
  HunterDomainSearchOutcome,
  HunterEmailRow,
} from './hunter.service';
import { HunterService } from './hunter.service';
import { sortHunterEmailsByRelevance } from './match-hunter-email';
import { ScoringService } from './scoring.service';

const RESULT_CAP = 100;
const RESULT_DEFAULT = 100;

function slugDomain(company: string): string {
  const base = company
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 48);
  return base || 'entreprise';
}

function normalizeDomainInput(raw: string | undefined): string | undefined {
  if (!raw?.trim()) return undefined;
  let s = raw.trim().toLowerCase();
  s = s.replace(/^https?:\/\//, '');
  const host = s.split('/')[0] ?? s;
  return host.replace(/^www\./, '').replace(/\.$/, '') || undefined;
}

function sourced(
  value: string | null,
  source: string | null,
  sourceType: SourcedField<string>['sourceType'],
): SourcedField<string> {
  return { value, source, sourceType };
}

function candidateId(index: number, email: string): string {
  const safe = email.replace(/[^a-z0-9@._-]/gi, '_').slice(0, 80);
  return `p-${index}-${safe}`;
}

const CREDENTIAL_NAME_TOKENS = new Set(
  [
    'cfa',
    'frm',
    'caia',
    'cpa',
    'mba',
    'phd',
    'msc',
    'basc',
    'pmp',
    'pe',
    'md',
    'jd',
    'llb',
    'llm',
    'fca',
    'ccc',
    'cdc',
    'cdir',
    'cisa',
    'cissp',
    'cpa cma',
    'cpa cga',
  ].map((s) => s.toLowerCase()),
);

function isLikelyCredentialNamePart(part: string): boolean {
  const t = part.trim();
  if (!t) return false;
  const bare = t.replace(/\./g, '').toLowerCase();
  if (CREDENTIAL_NAME_TOKENS.has(bare) || CREDENTIAL_NAME_TOKENS.has(t.toLowerCase())) {
    return true;
  }
  if (/^c\.dir\.?$/i.test(t)) return true;
  if (/^[A-Z]{2,6}$/.test(t)) return true;
  if (/^[A-Z]\.[A-Z]\.?$/i.test(t)) return true;
  return false;
}

function cleanPersonDisplayName(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null;
  const parts = raw.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length <= 1) return parts[0] ?? null;
  const [head, ...tail] = parts;
  if (tail.length > 0 && tail.every(isLikelyCredentialNamePart)) {
    return head;
  }
  return raw.trim();
}

function normalizeForMatch(raw: string): string {
  return raw
    .replace(/\uFFFD/g, 'e')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function compactName(raw: string | null | undefined): string {
  return normalizeForMatch(raw ?? '').replace(/\s+/g, '');
}

function rowFullName(row: HunterEmailRow): string {
  return [row.first_name, row.last_name]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' ');
}

function matchesTargetPerson(
  row: HunterEmailRow,
  firstName?: string,
  lastName?: string,
  fullName?: string,
): boolean {
  const rowFirst = compactName(row.first_name);
  const rowLast = compactName(row.last_name);
  const rowFull = compactName(rowFullName(row));
  const qFirst = compactName(firstName);
  const qLast = compactName(lastName);
  const qFull = compactName(fullName);

  if (qFirst && rowFirst !== qFirst) return false;
  if (qLast && rowLast !== qLast) return false;
  if (qFull && rowFull !== qFull) return false;
  return true;
}

function hasConcreteRoleInText(text: string): boolean {
  return /\b(manager|director|engineer|lead|head|chief|analyst|developer|specialist|coordinator|officer|executive|consultant|advisor|counsel|lawyer|avocat|president|vice\s+president|vice|\bvp\b|evp|svp|avp|gvp|ceo|cto|cfo|coo|assistant|chargé|responsable|ingénieur|directeur|conseiller|scientist|designer|architect)\b/i.test(
    text,
  );
}

function looksProfessionalContext(text: string | null | undefined): boolean {
  if (!text?.trim()) return false;
  return /\b(counsel|lawyer|avocat|associate|general counsel|director|directeur|manager|engineer|ingénieur|analyst|bank|banque|finance|bmo|rbc|td|cibc|investment|portfolio)\b/i.test(
    text,
  );
}

function shouldExcludeVerticalMismatch(url: string, professionalHint: string | null): boolean {
  if (!looksProfessionalContext(professionalHint)) return false;
  const u = url.toLowerCase();
  return /music|\/reel\/|\/videos\/|dj\b|official.*music|desjardinsmusic/i.test(u);
}

function presencePlatformFamily(url: string): string {
  const u = url.toLowerCase();
  if (u.includes('linkedin.com')) return 'linkedin';
  if (u.includes('facebook.com')) return 'facebook';
  if (u.includes('instagram.com')) return 'instagram';
  if (u.includes('tiktok.com')) return 'tiktok';
  if (u.includes('threads.net')) return 'threads';
  if (u.includes('twitter.com') || u.includes('x.com')) return 'twitter';
  if (u.includes('github.com')) return 'github';
  if (u.includes('youtube.com')) return 'youtube';
  return 'other';
}

function scoreSocialPresenceUrl(url: string, professionalHint: string): number {
  let score = 0;
  const u = url.toLowerCase();
  const pro = looksProfessionalContext(professionalHint);
  if (pro && /music|\/reel\/|\/videos\/|dj\b/i.test(u)) score -= 100;
  if (u.includes('facebook.com')) {
    if (/\/(reel|videos|watch|photo|photos|posts|stories|events|groups|share)\//.test(u)) {
      score -= 70;
    }
    try {
      const path = new URL(url).pathname;
      const segs = path.split('/').filter(Boolean);
      if (segs.length === 1) score += 30;
      else if (segs.length === 2) score += 12;
    } catch {
      /* ignore */
    }
  }
  if (u.includes('instagram.com') && /\/(p\/|reel\/|tv\/)/.test(u)) score -= 55;
  if (u.includes('tiktok.com') && /\/video\//.test(u)) score -= 45;
  if (/linkedin\.com\/in\//i.test(u)) score += 35;
  return score;
}

function consolidatePresencesOnePerPlatform(
  presences: OnlinePresence[],
  professionalHint?: string | null,
): OnlinePresence[] {
  const hint = professionalHint ?? '';
  const byFam = new Map<string, OnlinePresence[]>();
  for (const p of presences) {
    const fam = presencePlatformFamily(p.url);
    const arr = byFam.get(fam) ?? [];
    arr.push(p);
    byFam.set(fam, arr);
  }
  const order = [
    'linkedin',
    'facebook',
    'instagram',
    'twitter',
    'tiktok',
    'threads',
    'github',
    'youtube',
    'other',
  ];
  const out: OnlinePresence[] = [];
  for (const fam of order) {
    const arr = byFam.get(fam);
    if (!arr?.length) continue;
    arr.sort(
      (a, b) =>
        scoreSocialPresenceUrl(b.url, hint) - scoreSocialPresenceUrl(a.url, hint),
    );
    out.push(arr[0]!);
  }
  return out;
}

const HUNTER_DEPT_LABELS: Record<string, string> = {
  it: 'Informatique / IT',
  hr: 'Ressources humaines',
  sales: 'Ventes',
  marketing: 'Marketing',
  communication: 'Communication',
  finance: 'Finance',
  legal: 'Juridique',
  support: 'Support client',
  operations: 'Opérations',
  management: 'Direction / management',
  engineering: 'Ingénierie',
  product: 'Produit',
  design: 'Design',
};

function formatHunterDepartment(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null;
  const k = raw.trim().toLowerCase();
  if (HUNTER_DEPT_LABELS[k]) return HUNTER_DEPT_LABELS[k];
  return raw
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

function hunterSocialTwitterUrl(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null;
  const t = raw.trim();
  const fromUrl = t.match(
    /(?:twitter|x)\.com\/([A-Za-z0-9_]{1,30})\/?(?:\?|$)/i,
  );
  if (fromUrl?.[1]) return `https://x.com/${fromUrl[1]}`;
  const h = t.replace(/^@/, '');
  if (!/^[A-Za-z0-9_]{1,30}$/.test(h)) return null;
  return `https://x.com/${h}`;
}

function buildJobTitleFromHunter(
  companyTrim: string,
  titleUser: string,
  hunterPosition: string | null | undefined,
  positionRaw?: string | null | undefined,
): SourcedField<string> {
  const pos = (hunterPosition?.trim() || positionRaw?.trim() || '') || '';
  const userT = titleUser.trim();

  const fromHunter = (): SourcedField<string> | null => {
    if (!pos) return null;
    const pNorm = normalizeForMatch(pos);
    const cNorm = normalizeForMatch(companyTrim);
    const looksEmployerOnly =
      pNorm === cNorm ||
      (!hasConcreteRoleInText(pos) &&
        cNorm
          .split(/\s+/)
          .filter((t) => t.length > 1)
          .every((t) => pNorm.includes(t)) &&
        pNorm.length <= cNorm.length + 12);
    if (looksEmployerOnly) return null;
    const base =
      'Intitulé issu des sources professionnelles indexées.';
    if (userT && normalizeForMatch(userT) !== normalizeForMatch(pos)) {
      return sourced(
        pos,
        `${base} Votre recherche ciblait « ${userT} » (utilisée pour classer les contacts).`,
        'directory',
      );
    }
    return sourced(pos, base, 'directory');
  };

  const h = fromHunter();
  if (h) return h;

  if (userT) {
    return sourced(
      userT,
      'Saisie utilisateur — poste cible (aucun intitulé exploitable n’a été trouvé pour ce contact).',
      'aggregated',
    );
  }
  return sourced(
    'Inconnu',
    'Aucun intitulé de poste trouvé pour cette entrée.',
    'inferred',
  );
}

function socialPresenceLabel(url: string): string {
  const u = url.toLowerCase();
  if (u.includes('linkedin.com')) return 'LinkedIn';
  if (u.includes('facebook.com')) return 'Facebook';
  if (u.includes('instagram.com')) return 'Instagram';
  if (u.includes('tiktok.com')) return 'TikTok';
  if (u.includes('threads.net')) return 'Threads';
  if (u.includes('twitter.com') || u.includes('x.com')) return 'X (Twitter)';
  if (u.includes('github.com')) return 'GitHub';
  if (u.includes('youtube.com')) return 'YouTube';
  if (u.includes('crunchbase.com')) return 'Crunchbase';
  return 'Web';
}

/** Présences à partir des seules URLs Hunter (pas de crawl web tiers). */
function collectHunterPresences(opts: {
  fullName: string | null;
  companyTrim: string;
  primaryUrls: (string | null | undefined)[];
  professionalHint?: string | null;
}): OnlinePresence[] {
  const { fullName, companyTrim, primaryUrls, professionalHint } = opts;
  const prof = professionalHint ?? '';
  const out: OnlinePresence[] = [];
  const seen = new Set<string>();
  const add = (url: string, source: string | null) => {
    if (!url?.trim() || /linkedin\.com\/search\//i.test(url)) return;
    if (!/^https?:\/\//i.test(url)) return;
    if (shouldExcludeVerticalMismatch(url, `${prof} ${fullName ?? ''}`)) return;
    const k = url.split(/[?#]/)[0].toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ label: socialPresenceLabel(url), url, source });
  };

  for (const u of primaryUrls) {
    if (u) add(u, 'URL publique associée au contact.');
  }

  return consolidatePresencesOnePerPlatform(
    out,
    `${prof} ${fullName ?? ''} ${companyTrim}`,
  );
}

function mergeOnlinePresences(a: OnlinePresence[], b: OnlinePresence[]): OnlinePresence[] {
  const seen = new Set<string>();
  const out: OnlinePresence[] = [];
  for (const x of [...a, ...b]) {
    const k = x.url.split(/[?#]/)[0].toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(x);
  }
  return out;
}

function normalizeProfileUrlKey(url: string | null | undefined): string | null {
  if (!url?.trim()) return null;
  try {
    const u = new URL(url.trim());
    return `${u.hostname.replace(/^www\./, '')}${u.pathname}`.replace(/\/$/, '').toLowerCase();
  } catch {
    return null;
  }
}

function firstLinkedInFromPresences(presences: OnlinePresence[]): string | null {
  const p = presences.find((x) => /linkedin\.com\/in\//i.test(x.url));
  return p?.url ?? null;
}

function headlineJobLabel(job: SourcedField<string>): string {
  if (job.value === 'Inconnu' || !job.value) return 'Poste inconnu';
  return job.value;
}

function hunterApiIssueForUi(
  outcome: HunterDomainSearchOutcome,
): string | null {
  if (outcome.ok) return null;
  if (outcome.reason === 'missing_key' || outcome.reason === 'missing_query') {
    return null;
  }
  if (outcome.reason === 'network') {
    return 'Impossible de contacter le service de recherche (réseau ou délai dépassé). Réessayez dans quelques instants.';
  }
  if (outcome.reason === 'http') {
    const st = outcome.status;
    if (st === 401 || st === 403) {
      return 'Accès au service de recherche refusé. Vérifiez la configuration serveur, puis redémarrez l’API.';
    }
    if (st === 429) {
      return 'Quota ou limite de débit atteinte. Réessayez plus tard ou vérifiez votre forfait.';
    }
    if (st === 400) {
      const low = outcome.detail?.toLowerCase() ?? '';
      if (low.includes('limited to') && low.includes('email')) {
        return 'Votre forfait n’autorise pas autant de contacts par recherche. Réduisez la limite demandée ou vérifiez votre forfait.';
      }
    }
    const d = outcome.detail?.trim();
    return d
      ? `Erreur du service de recherche (HTTP ${st ?? '?'}). ${d}`
      : `Erreur du service de recherche (HTTP ${st ?? '?'})`;
  }
  return outcome.detail;
}

/** Mots-vides ignorés lors du scoring de correspondance entreprise. */
const COMPANY_NAME_STOP_WORDS = new Set<string>([
  'of', 'the', 'and', 'for', 'in', 'on', 'a', 'an',
  'de', 'du', 'des', 'la', 'le', 'les', 'l', 'd', 'et', 'au', 'aux',
  'inc', 'llc', 'ltd', 'co', 'corp', 'corporation', 'company', 'sa', 'sas', 'sarl', 'gmbh', 'plc',
]);

function significantTokens(raw: string): string[] {
  return normalizeForMatch(raw)
    .split(' ')
    .filter((t) => t.length > 1 && !COMPANY_NAME_STOP_WORDS.has(t));
}

/** Niveau de confiance dans la résolution du domaine via Hunter Discover. */
export type DiscoverConfidence = 'exact' | 'partial' | 'guessed' | 'none';

export interface DiscoverPick {
  domain: string | null;
  organization: string | null;
  confidence: DiscoverConfidence;
}

/**
 * Choisit un domaine parmi les candidats Discover en fonction du nom saisi.
 * - `exact` : nom normalisé identique
 * - `partial` : ≥ 60 % des tokens significatifs de la requête sont présents dans le candidat
 *               (ou inversement, mais en exigeant un minimum de chevauchement)
 * - `guessed` : aucun candidat ne couvre suffisamment la requête → on n'invente rien
 * - `none` : pas de candidat exploitable
 */
function pickDiscoverDomain(
  companies: HunterDiscoverCompanyRow[],
  companyTrim: string,
): DiscoverPick {
  if (!companies.length) {
    return { domain: null, organization: null, confidence: 'none' };
  }
  const cNorm = normalizeForMatch(companyTrim);
  if (!cNorm) {
    const r = companies[0]!;
    return {
      domain: r.domain,
      organization: r.organization || null,
      confidence: 'guessed',
    };
  }

  for (const row of companies) {
    const oNorm = normalizeForMatch(row.organization || '');
    if (oNorm && oNorm === cNorm) {
      return {
        domain: row.domain,
        organization: row.organization || null,
        confidence: 'exact',
      };
    }
  }

  const queryTokens = significantTokens(companyTrim);
  if (queryTokens.length === 0) {
    return { domain: null, organization: null, confidence: 'guessed' };
  }

  let best: { row: HunterDiscoverCompanyRow; ratio: number } | null = null;
  for (const row of companies) {
    const orgTokens = new Set(significantTokens(row.organization || ''));
    if (orgTokens.size === 0) continue;
    const matched = queryTokens.filter((t) => orgTokens.has(t)).length;
    const ratio = matched / queryTokens.length;
    if (!best || ratio > best.ratio) best = { row, ratio };
  }

  if (best && best.ratio >= 0.6) {
    return {
      domain: best.row.domain,
      organization: best.row.organization || null,
      confidence: best.ratio === 1 ? 'exact' : 'partial',
    };
  }

  return { domain: null, organization: null, confidence: 'guessed' };
}

function normalizePhoneDisplay(phone: string | null | undefined): string | null {
  if (!phone?.trim()) return null;
  let p = phone.replace(/^[\s,;:()]+|[\s,;:()]+$/g, '').trim();
  const unbalanced = p.match(/^(\d{3})\)\s*(.+)$/);
  if (unbalanced) {
    p = `(${unbalanced[1]}) ${unbalanced[2].trim()}`;
  }
  return p;
}

type Ctx = {
  companyTrim: string;
  titleTrim: string;
  roleTrim: string;
  hunterPayload: HunterDomainPayload | null;
  resolvedDomain: string | null;
  companyWebsiteUrl: string;
  /** Enrichissement GET /combined/find par email (téléphone, lieu, siège). */
  combinedByEmail?: Map<string, HunterCombinedSnippet>;
};

@Injectable()
export class SearchService {
  constructor(
    private readonly scoring: ScoringService,
    private readonly hunter: HunterService,
  ) {}

  async search(
    company: string,
    title?: string,
    role?: string,
    domainHint?: string,
    limitRequested?: number,
    personFirstName?: string,
    personLastName?: string,
    personFullName?: string,
  ): Promise<ProspectSearchResponse> {
    const companyTrim = company.trim();
    const titleTrim = title?.trim() ?? '';
    const roleTrim = role?.trim() ?? '';
    const domainNorm = normalizeDomainInput(domainHint);
    const pFn = personFirstName?.trim();
    const pLn = personLastName?.trim();
    const pFull = personFullName?.trim();
    const personFilterActive = !!(pFn || pLn || pFull);
    const resultLimit = Math.min(
      RESULT_CAP,
      Math.max(1, limitRequested ?? RESULT_DEFAULT),
    );
    /** Si omis, on ne passe pas `limit` à Hunter (défaut = forfait Hunter). Sinon 1…RESULT_CAP. */
    const hunterDomainLimitArg =
      limitRequested != null
        ? Math.min(RESULT_CAP, Math.max(1, limitRequested))
        : undefined;

    const slug = slugDomain(companyTrim);
    const fallbackWebsite = `https://www.${slug}.com`;

    let discoverCount = 0;
    let discoverResolved: string | null = null;
    let discoverResolvedOrg: string | null = null;
    let discoverConfidence: DiscoverConfidence = 'none';
    let discoverNote: string | null = null;
    if (this.hunter.isConfigured() && this.hunter.isDiscoverEnabled()) {
      const dOut = await this.hunter.discoverCompanies({
        companyName: companyTrim,
        domain: domainNorm,
      });
      if (dOut.ok) {
        discoverCount = dOut.companies.length;
        if (!domainNorm) {
          const pick = pickDiscoverDomain(dOut.companies, companyTrim);
          discoverConfidence = pick.confidence;
          if (pick.confidence === 'exact' || pick.confidence === 'partial') {
            discoverResolved = pick.domain;
            discoverResolvedOrg = pick.organization;
          } else if (pick.confidence === 'guessed' && dOut.companies.length > 0) {
            discoverNote =
              `Aucune entreprise Discover ne correspond clairement à « ${companyTrim} ». Domain Search utilisera le nom saisi — précisez le domaine corporate pour un résultat fiable.`;
          }
        }
        if (dOut.companies.length === 0) {
          discoverConfidence = 'none';
          discoverNote =
            'Discover (base B2B Hunter) : aucune entreprise pour ce filtre nom/domaine — Domain Search utilisera le nom saisi.';
        }
      } else if (
        dOut.reason !== 'missing_key' &&
        dOut.reason !== 'missing_query'
      ) {
        if (dOut.reason === 'http' && dOut.status === 403) {
          discoverNote =
            'Discover (base B2B) refusé par Hunter pour ce compte (forfait ou droits API). Poursuite avec Domain Search seul.';
        } else if (dOut.reason === 'http') {
          discoverNote = `Discover indisponible (HTTP ${dOut.status ?? '?'}) — Domain Search seul.`;
        } else {
          discoverNote =
            'Discover : réseau ou délai dépassé — Domain Search seul.';
        }
      }
    }

    const effectiveDomain = domainNorm ?? discoverResolved;

    const companyInsightPromise: Promise<HunterCompanyInsight | null> =
      this.hunter.isConfigured() &&
      this.hunter.isCompanyEnrichEnabled() &&
      effectiveDomain
        ? this.hunter.companyFind(effectiveDomain)
        : Promise.resolve(null);

    const [hunterOutcome, companyInsight] = await Promise.all([
      this.hunter.domainSearch({
        ...(effectiveDomain
          ? { domain: effectiveDomain }
          : { company: companyTrim }),
        limit: hunterDomainLimitArg,
        jobTitlesHint: titleTrim || undefined,
        departmentHint: roleTrim || undefined,
      }),
      companyInsightPromise,
    ]);
    const hunterApiIssue = hunterApiIssueForUi(hunterOutcome);

    const dsData = hunterOutcome.ok ? hunterOutcome.data : null;
    let rawEmails: HunterEmailRow[] = dsData?.emails?.length
      ? [...dsData.emails]
      : [];
    const domainSearchOnlyCount = rawEmails.length;

    let finderCalled = false;
    let finderRow: HunterEmailRow | null = null;
    if (
      this.hunter.isConfigured() &&
      this.hunter.isEmailFinderEnabled() &&
      ((pFn && pLn) || pFull)
    ) {
      finderCalled = true;
      finderRow = await this.hunter.emailFinderRow({
        domain: effectiveDomain || undefined,
        company: effectiveDomain ? undefined : companyTrim,
        firstName: pFn && pLn ? pFn : undefined,
        lastName: pFn && pLn ? pLn : undefined,
        fullName: pFn && pLn ? undefined : pFull,
      });
      if (finderRow?.value) {
        const low = finderRow.value.toLowerCase();
        if (!rawEmails.some((e) => e.value.toLowerCase() === low)) {
          rawEmails.unshift(finderRow);
        }
      }
    }
    if (personFilterActive) {
      rawEmails = rawEmails.filter((row) =>
        matchesTargetPerson(row, pFn, pLn, pFull),
      );
    }
    const finderFound = !!finderRow?.value;

    let hunterVerifierCalls = 0;
    let hunterPayload: HunterDomainPayload | null = null;
    if (rawEmails.length) {
      const enriched = await this.hunter.enrichEmailsWithVerifier(
        rawEmails,
        resultLimit,
      );
      hunterVerifierCalls = enriched.verifierCalls;
      const baseDomain =
        dsData?.domain?.trim() ||
        effectiveDomain ||
        companyInsight?.domain ||
        '';
      const baseOrg =
        dsData?.organization?.trim() ||
        companyInsight?.name ||
        companyTrim;
      hunterPayload = {
        domain: baseDomain,
        organization: baseOrg || null,
        emails: enriched.emails,
      };
    } else if (dsData) {
      hunterPayload = {
        ...dsData,
        emails: [],
        domain:
          dsData.domain?.trim() ||
          effectiveDomain ||
          companyInsight?.domain ||
          '',
        organization:
          dsData.organization?.trim() ||
          companyInsight?.name ||
          companyTrim,
      };
    } else if (
      this.hunter.isConfigured() &&
      (companyInsight || finderRow || effectiveDomain)
    ) {
      hunterPayload = {
        domain: effectiveDomain || companyInsight?.domain || '',
        organization: companyInsight?.name || companyTrim,
        emails: [],
      };
    } else {
      hunterPayload = null;
    }

    const resolvedDomain =
      hunterPayload?.domain?.trim() || effectiveDomain || null;
    const companyWebsiteUrl = resolvedDomain
      ? `https://${resolvedDomain.replace(/^www\./, '')}`
      : fallbackWebsite;

    const ctx: Ctx = {
      companyTrim,
      titleTrim,
      roleTrim,
      hunterPayload,
      resolvedDomain,
      companyWebsiteUrl,
    };

    const emails = hunterPayload?.emails?.length
      ? sortHunterEmailsByRelevance(
          hunterPayload.emails,
          titleTrim,
          roleTrim,
        ).slice(0, resultLimit)
      : [];

    let combinedCalls = 0;
    const combinedByEmail = new Map<string, HunterCombinedSnippet>();
    if (
      this.hunter.isConfigured() &&
      this.hunter.isCombinedEnrichEnabled() &&
      this.hunter.combinedEnrichMax() > 0
    ) {
      const cap = this.hunter.combinedEnrichMax();
      for (const row of emails.slice(0, cap)) {
        const ev = row.value?.trim();
        if (!ev?.includes('@')) continue;
        combinedCalls += 1;
        const sn = await this.hunter.combinedFindByEmail(ev);
        if (sn) combinedByEmail.set(ev.toLowerCase(), sn);
      }
    }

    const ctxWithCombined: Ctx = { ...ctx, combinedByEmail };

    const discoverUnresolvedNoDomain =
      !domainNorm &&
      (discoverConfidence === 'guessed' || discoverConfidence === 'none');
    const suppressFallbackCandidate =
      personFilterActive || discoverUnresolvedNoDomain;
    const candidates: ProspectCandidate[] =
      emails.length > 0
        ? emails.map((m, i) => this.buildCandidate(m, i, ctxWithCombined, false))
        : suppressFallbackCandidate
          ? []
          : [this.buildCandidate(null, 0, ctxWithCombined, true)];

    const hasLive = candidates.some(
      (c) =>
        !!c.prospect.email.value ||
        (!!c.prospect.linkedIn.value &&
          !c.prospect.linkedIn.value.includes('/search/results/')),
    );

    const dataSources: ProspectSearchDataSources = {
      hunterConfigured: this.hunter.isConfigured(),
      hunterDiscoverEnabled:
        this.hunter.isConfigured() && this.hunter.isDiscoverEnabled(),
      hunterDiscoverCompanies: discoverCount,
      hunterDiscoverResolvedDomain: domainNorm
        ? null
        : discoverResolved ?? null,
      hunterDiscoverResolvedConfidence: domainNorm ? 'none' : discoverConfidence,
      hunterDiscoverResolvedOrganization: domainNorm ? null : discoverResolvedOrg,
      hunterDiscoverNote: discoverNote ?? null,
      hunterEmailsFromDomainSearch: domainSearchOnlyCount,
      hunterResolvedDomainOrOrg: !!(
        hunterPayload?.domain?.trim() || hunterPayload?.organization?.trim()
      ),
      hunterEmailVerifierCalls: hunterVerifierCalls,
      hunterEmailFinderCalled: finderCalled,
      hunterEmailFinderFound: finderFound,
      hunterCompanyEnrichmentHit: companyInsight != null,
      hunterCombinedEnrichmentCalls: combinedCalls,
      hunterApiIssue: hunterApiIssue ?? null,
    };

    const searchNotice = hunterApiIssue
      ? null
      : (() => {
          if (!this.hunter.isConfigured()) {
            return 'Service de recherche non configuré. Contactez l’administrateur.';
          }
          if (!domainNorm && discoverConfidence === 'guessed') {
            return `Aucune entreprise ne correspond clairement à « ${companyTrim} » dans la base B2B. Renseignez le domaine corporate (ex. ${slug}.com) pour un résultat fiable.`;
          }
          if (emails.length === 0) {
            if (personFilterActive) {
              const personLabel =
                pFull || [pFn, pLn].filter(Boolean).join(' ') || 'cette personne';
              return `Aucun contact ne correspond au nom ciblé « ${personLabel} » dans les résultats trouvés. Ajoutez le nom complet ou retirez le filtre personne pour voir tous les contacts de l’entreprise.`;
            }
            return 'Aucun email ne correspond à cette requête. Précisez le domaine corporate (ex. airbus.com), vérifiez l’orthographe légale, ou assouplissez le poste / département.';
          }
          return null;
        })();

    return {
      candidates,
      generatedAt: new Date().toISOString(),
      mode: hasLive ? 'live' : 'demo',
      searchNotice,
      dataSources,
      companyInsight: companyInsight ?? null,
    };
  }

  private buildCandidate(
    match: HunterEmailRow | null,
    index: number,
    ctx: Ctx,
    isFallback: boolean,
  ): ProspectCandidate {
    const {
      companyTrim,
      titleTrim,
      roleTrim,
      hunterPayload,
      resolvedDomain,
      companyWebsiteUrl,
      combinedByEmail,
    } = ctx;

    const combined =
      match?.value && combinedByEmail
        ? combinedByEmail.get(match.value.toLowerCase())
        : undefined;

    const fullNameRaw =
      match?.first_name || match?.last_name
        ? [match.first_name, match.last_name].filter(Boolean).join(' ').trim()
        : null;
    const fullName = cleanPersonDisplayName(fullNameRaw) ?? fullNameRaw;

    const jobTitleField = buildJobTitleFromHunter(
      companyTrim,
      titleTrim,
      match?.position,
      match?.position_raw,
    );

    const hunterDeptLabel = formatHunterDepartment(match?.department);
    const seniorLine = match?.seniority?.trim();

    const linkedInFromCombined =
      !match?.linkedin?.trim() && combined?.personLinkedInUrl?.trim()
        ? combined.personLinkedInUrl.trim()
        : null;

    let onlinePresences = collectHunterPresences({
      fullName,
      companyTrim,
      primaryUrls: [match?.linkedin, linkedInFromCombined],
      professionalHint: `${match?.position ?? ''} ${jobTitleField.value ?? ''} ${titleTrim}`,
    });
    const twRaw = match?.twitter ?? combined?.personTwitterHandle ?? null;
    const twUrl = hunterSocialTwitterUrl(twRaw);
    if (twUrl) {
      onlinePresences = mergeOnlinePresences(onlinePresences, [
        {
          label: 'X (Twitter)',
          url: twUrl,
          source: match?.twitter
            ? 'Profil X (Twitter) associé à l’email professionnel.'
            : 'Profil X (Twitter) lié au contact d’après les données publiques.',
        },
      ]);
      onlinePresences = consolidatePresencesOnePerPlatform(
        onlinePresences,
        `${match?.position ?? ''} ${jobTitleField.value ?? ''} ${titleTrim} ${fullName ?? ''} ${companyTrim}`,
      );
    }

    const linkedInValue = firstLinkedInFromPresences(onlinePresences);
    const normalizeLi = (u: string) => {
      try {
        const x = new URL(u.trim());
        return `${x.hostname.replace(/^www\./, '')}${x.pathname}`.replace(/\/$/, '').toLowerCase();
      } catch {
        return u.split(/[?#]/)[0].replace(/\/$/, '').toLowerCase();
      }
    };
    const linkedInFromHunter =
      (!!match?.linkedin?.trim() &&
        !!linkedInValue &&
        normalizeLi(linkedInValue) === normalizeLi(match!.linkedin!)) ||
      (!!linkedInFromCombined &&
        !!linkedInValue &&
        normalizeLi(linkedInValue) === normalizeLi(linkedInFromCombined));

    const linkedInSource = linkedInValue
      ? linkedInFromHunter
        ? match?.linkedin?.trim()
          ? 'URL LinkedIn associée à ce contact.'
          : 'URL LinkedIn dérivée du profil public.'
        : 'Lien LinkedIn issu des métadonnées publiques — à confirmer.'
      : 'Aucun lien LinkedIn trouvé pour cette entrée.';

    const linkedInType: SourcedField<string>['sourceType'] = linkedInValue
      ? linkedInFromHunter
        ? 'directory'
        : 'social'
      : 'inferred';

    const emailVal = match?.value ?? null;
    const rowPh = match?.phone_number?.trim();
    const compPh = combined?.companyPhone?.trim();
    const persPh = combined?.personPhone?.trim();
    const phoneForPro = rowPh || compPh || persPh || null;
    const phoneVal = normalizePhoneDisplay(phoneForPro);
    const mainPhoneNorm = phoneVal?.replace(/\D/g, '') ?? '';
    const persPhoneNorm = persPh
      ? (normalizePhoneDisplay(persPh)?.replace(/\D/g, '') ?? '')
      : '';
    const personalPhoneVal =
      persPh && persPhoneNorm && persPhoneNorm !== mainPhoneNorm
        ? normalizePhoneDisplay(persPh)
        : null;
    const hunterSourceUri =
      match?.sources?.find((s) => s.uri)?.uri ?? 'https://hunter.io';

    const sources: SourceAttribution[] = [
      {
        id: `s-web-${index}`,
        title: resolvedDomain
          ? `Site (domaine ${resolvedDomain})`
          : 'Site web (domaine supposé)',
        url: companyWebsiteUrl,
        type: hunterPayload ? 'directory' : 'inferred',
        fieldHint: 'companyWebsite',
      },
    ];
    if (linkedInValue) {
      sources.push({
        id: `s-li-${index}`,
        title: 'LinkedIn',
        url: linkedInValue,
        type: 'social',
        fieldHint: 'linkedIn',
      });
    }
    if (match) {
      sources.push({
        id: `s-hunter-${index}`,
        title: 'Source professionnelle',
        url: hunterSourceUri,
        type: 'directory',
        fieldHint: 'email',
      });
    }

    const orgLabel = hunterPayload?.organization?.trim() || companyTrim;

    const prospect: ProspectCard = {
      fullName: sourced(
        fullName,
        fullName
          ? `Prénom / nom associés à l’adresse professionnelle (confiance ${match?.confidence ?? '—'}%).`
          : match
            ? 'Identité incomplète pour cette entrée (prénom/nom absents des données disponibles).'
            : isFallback
              ? 'Aucun contact trouvé pour cette requête — vérifiez le domaine ou affinez la recherche.'
              : '—',
        match ? 'directory' : 'inferred',
      ),
      jobTitle: jobTitleField,
      company: sourced(
        orgLabel,
        hunterPayload?.organization
          ? `Organisation associée au domaine ${resolvedDomain ?? ''}.`
          : 'Saisie utilisateur — entreprise cible.',
        hunterPayload?.organization ? 'directory' : 'aggregated',
      ),
      department: sourced(
        roleTrim || hunterDeptLabel || null,
        (() => {
          if (roleTrim) {
            return hunterDeptLabel
              ? `Saisie utilisateur — rôle cible. Les données indiquent aussi : ${hunterDeptLabel}${seniorLine ? ` (niveau : ${seniorLine})` : ''}.`
              : 'Saisie utilisateur — rôle / département cible.';
          }
          if (hunterDeptLabel) {
            return `Département ou fonction trouvé${seniorLine ? ` ; niveau d’expérience : ${seniorLine}` : ''}.`;
          }
          return 'Non renseigné par les données disponibles ni par la recherche.';
        })(),
        roleTrim ? 'aggregated' : hunterDeptLabel ? 'directory' : 'inferred',
      ),
      linkedIn: sourced(linkedInValue, linkedInSource, linkedInType),
      twitter: (() => {
        const twHandleRaw = match?.twitter ?? combined?.personTwitterHandle ?? null;
        const xUrl = hunterSocialTwitterUrl(twHandleRaw);
        return sourced(
          xUrl,
          xUrl
            ? match?.twitter
              ? 'Profil X (Twitter) associé à l’email professionnel.'
              : 'Profil X (Twitter) lié au contact d’après les données publiques.'
            : 'Aucun profil X (Twitter) public trouvé pour ce contact.',
          xUrl ? (match?.twitter ? 'directory' : 'social') : 'inferred',
        );
      })(),
      onlinePresences,
      companyWebsite: sourced(
        companyWebsiteUrl,
        hunterPayload
          ? `Domaine corporate identifié (${resolvedDomain}).`
          : 'Domaine déduit du nom de l’entreprise (à confirmer sur le site officiel).',
        hunterPayload ? 'directory' : 'inferred',
      ),
      email: sourced(
        emailVal,
        emailVal
          ? (() => {
              const ver = match?.verification;
              const verBit =
                ver?.status || ver?.date || ver?.score != null
                  ? ` Vérification : ${ver.status ?? '—'}${ver.score != null ? ` — score ${ver.score}` : ''}${ver.date ? ` — ${ver.date}` : ''}.`
                  : '';
              return `Email professionnel trouvé (confiance ${match?.confidence}%, type ${match?.type}).${verBit} À valider avant envoi.`;
            })()
          : 'Aucun email professionnel trouvé pour cette entrée.',
        'directory',
      ),
      phone: sourced(
        phoneVal,
        phoneVal
          ? rowPh && normalizePhoneDisplay(rowPh) === phoneVal
            ? 'Téléphone issu des sources associées à l’email.'
            : compPh && normalizePhoneDisplay(compPh) === phoneVal
              ? 'Standard ou ligne corporate associée à l’entreprise.'
              : 'Téléphone lié au profil public associé à l’email.'
          : 'Aucun numéro trouvé pour cette fiche.',
        'directory',
      ),
      officeAddress: (() => {
        const v = combined?.companyAddressLine?.trim() || null;
        const hasPostal = !!v && /\b\d{4,6}\b/.test(v);
        return sourced(
          v,
          v
            ? hasPostal
              ? 'Adresse / siège social indiqué pour l’entreprise (code postal inclus lorsqu’il est disponible).'
              : 'Lieu ou siège social indiqué pour l’entreprise.'
            : 'Non fourni pour ce domaine — vérifier le site « Contact » ou un registre officiel.',
          v ? 'official' : 'inferred',
        );
      })(),
      officePostalCode: (() => {
        const cp = combined?.companyPostalCode?.trim() || null;
        return sourced(
          cp,
          cp
            ? 'Code postal du siège tel qu’exposé par les sources publiques.'
            : 'Aucun code postal exposé pour ce siège — à confirmer sur le site officiel.',
          cp ? 'official' : 'inferred',
        );
      })(),
      personalEmail: sourced(
        null,
        'Aucun email personnel distinct n’est exposé sur cette fiche.',
        'inferred',
      ),
      personalPhone: sourced(
        personalPhoneVal,
        personalPhoneVal
          ? 'Ligne associée au profil personne, distincte du standard entreprise. Usage et conformité à vérifier.'
          : persPh && phoneVal && normalizePhoneDisplay(persPh) === phoneVal
            ? 'Le numéro public est le même que le téléphone professionnel ci-dessus.'
            : 'Aucun numéro personnel distinct trouvé.',
        personalPhoneVal ? 'directory' : 'inferred',
      ),
      personalAddress: (() => {
        const loc = combined?.personLocation?.trim() || null;
        const geo = combined?.personGeoLine?.trim() || null;
        const value =
          geo && (!loc || geo.length > loc.length) ? geo : loc || geo || null;
        const hasPostal = !!value && /\b\d{4,6}\b/.test(value);
        return sourced(
          value,
          value
            ? hasPostal
              ? 'Localisation publique liée au profil (incluant code postal lorsque disponible) — à confirmer avant tout envoi postal.'
              : 'Localisation publique liée au profil (ville / région ; pas une adresse postale nominative complète).'
            : 'Aucun lieu public trouvé pour cette personne.',
          value ? 'directory' : 'inferred',
        );
      })(),
      personalPostalCode: (() => {
        const pc = combined?.personPostalCode?.trim() || null;
        return sourced(
          pc,
          pc
            ? 'Code postal personnel exposé publiquement — à confirmer avant tout envoi postal.'
            : 'Aucun code postal personnel exposé publiquement.',
          pc ? 'directory' : 'inferred',
        );
      })(),
      summary: this.buildSummary({
        company: companyTrim,
        title: titleTrim,
        role: roleTrim,
        website: companyWebsiteUrl,
        hasHunterRow: !!match,
        hunterConfidence: match?.confidence ?? null,
        hunterVerificationStatus: match?.verification?.status ?? null,
        hasLinkedInProfile: !!linkedInValue,
        onlinePresenceCount: onlinePresences.length,
      }),
      sources,
    };

    const { score, label } = this.scoring.scoreCard(
      prospect,
      match && emailVal
        ? {
            hunterEmailConfidence: match.confidence,
            hunterVerificationStatus: match.verification?.status ?? null,
          }
        : null,
    );

    const headline = `${headlineJobLabel(jobTitleField)} · ${orgLabel}`;

    const preview: ProfileListPreview = {
      id: match ? candidateId(index, match.value) : 'p-explore-0',
      fullName,
      headline,
      location: null,
      companyLabel: orgLabel,
      linkedInUrl: linkedInValue,
    };

    return {
      id: preview.id,
      preview,
      prospect,
      reliabilityScore: score,
      reliabilityLabel: label,
    };
  }

  private buildSummary(opts: {
    company: string;
    title: string;
    role: string;
    website: string;
    hasHunterRow: boolean;
    hunterConfidence?: number | null;
    hunterVerificationStatus?: string | null;
    hasLinkedInProfile: boolean;
    onlinePresenceCount?: number;
  }): string {
    const parts = [
      opts.title && opts.role
        ? `Recherche : ${opts.title} — ${opts.role} chez ${opts.company}.`
        : opts.title
          ? `Recherche : ${opts.title} chez ${opts.company}.`
          : `Recherche : contacts chez ${opts.company}.`,
    ];
    if (opts.hasHunterRow) {
      parts.push(
        'Données issues de sources professionnelles et publiques indexées. Vérifiez la délivrabilité et l’interlocuteur avant contact.',
      );
      if (opts.hunterVerificationStatus?.toLowerCase() === 'valid') {
        parts.push(
          'La vérification d’email indique « valid » — utile pour la délivrabilité, à confirmer avant campagne.',
        );
      } else if (
        opts.hunterConfidence != null &&
        opts.hunterConfidence >= 85
      ) {
        parts.push(
          `Confiance élevée (${opts.hunterConfidence} %) sur l’adresse.`,
        );
      }
    } else {
      parts.push(
        'Aucun contact trouvé pour cette requête — affinez le domaine ou le nom légal.',
      );
    }
    const nPresence = opts.onlinePresenceCount ?? 0;
    if (nPresence > 1) {
      parts.push(
        'Plusieurs liens publics ont été trouvés : un lien principal par type de réseau est affiché.',
      );
    } else if (nPresence === 1) {
      parts.push(
        'Un lien public a été retenu ; confirmez qu’il s’agit de la bonne personne.',
      );
    }
    if (opts.hasLinkedInProfile) {
      parts.push(
        'Un lien LinkedIn est associé à cette fiche.',
      );
    }
    parts.push(`Site corporate à confirmer : ${opts.website}.`);
    return parts.join(' ');
  }
}
