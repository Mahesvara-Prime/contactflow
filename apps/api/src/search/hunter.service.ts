import type { HunterCompanyInsight } from '@contactflow/types';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fetchWithTimeout } from '../common/fetch-with-timeout';

export interface HunterEmailRow {
  value: string;
  type: string;
  confidence: number;
  first_name: string | null;
  last_name: string | null;
  position: string | null;
  /** Libellé brut côté Hunter (si `position` est vide, on peut s’en servir). */
  position_raw?: string | null;
  department: string | null;
  seniority?: string | null;
  linkedin: string | null;
  /** Handle sans @ ; Hunter renvoie parfois l’URL complète. */
  twitter?: string | null;
  phone_number: string | null;
  verification?: { date?: string; status?: string; score?: number } | null;
  sources?: { uri?: string; domain?: string }[];
}

export interface HunterDomainPayload {
  domain: string;
  organization: string | null;
  emails: HunterEmailRow[];
}

/** Résultat Domain Search : succès (y compris liste vide) vs échec réseau / HTTP. */
export type HunterDomainSearchOutcome =
  | { ok: true; data: HunterDomainPayload }
  | {
      ok: false;
      reason: 'missing_key' | 'missing_query' | 'http' | 'network';
      status?: number;
      detail: string;
    };

/** Ligne renvoyée par POST /v2/discover (base B2B Hunter). */
export interface HunterDiscoverCompanyRow {
  domain: string;
  organization: string;
  emails_count?: { personal?: number; generic?: number; total?: number };
}

export type HunterDiscoverOutcome =
  | { ok: true; companies: HunterDiscoverCompanyRow[] }
  | {
      ok: false;
      reason: 'missing_key' | 'missing_query' | 'http' | 'network';
      status?: number;
      detail: string;
      errorId?: string;
    };

/** Extrait utile de GET /v2/combined/find (personne + entreprise). */
export interface HunterCombinedSnippet {
  personPhone: string | null;
  personLocation: string | null;
  personGeoLine: string | null;
  /** Code postal personnel s’il est exposé séparément par Hunter. */
  personPostalCode: string | null;
  personLinkedInUrl: string | null;
  /** Handle ou URL Twitter/X de la personne (si exposé par Hunter). */
  personTwitterHandle: string | null;
  companyPhone: string | null;
  companyAddressLine: string | null;
  /** Code postal de l’entreprise / siège s’il est exposé séparément. */
  companyPostalCode: string | null;
}

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function strOrNull(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

/** Construit une ligne d’adresse incluant le code postal si Hunter le fournit. */
function formatGeoLine(geo: unknown): string | null {
  if (!isRecord(geo)) return null;
  const composedStreet =
    [strOrNull(geo.streetNumber), strOrNull(geo.streetName)]
      .filter(Boolean)
      .join(' ')
      .trim() || null;
  const street = strOrNull(geo.streetAddress) ?? composedStreet;
  const city = strOrNull(geo.city);
  const postal = strOrNull(geo.postalCode);
  const state = strOrNull(geo.state) ?? strOrNull(geo.stateCode);
  const country = strOrNull(geo.country);
  const cityLine = [city, postal].filter(Boolean).join(', ');
  const parts = [street, cityLine || null, state, country].filter(
    (v): v is string => typeof v === 'string' && v.length > 0,
  );
  return parts.length ? parts.join(', ') : null;
}

@Injectable()
export class HunterService {
  private readonly logger = new Logger(HunterService.name);

  constructor(private readonly config: ConfigService) {}

  private get apiKey(): string | undefined {
    return this.config.get<string>('HUNTER_API_KEY')?.trim() || undefined;
  }

  /** Indique si `HUNTER_API_KEY` est présente (sans valider le quota côté Hunter). */
  isConfigured(): boolean {
    return !!this.apiKey;
  }

  /**
   * Discover (base B2B). Désactiver avec `HUNTER_USE_DISCOVER=false`.
   */
  isDiscoverEnabled(): boolean {
    const v = this.config.get<string>('HUNTER_USE_DISCOVER')?.trim().toLowerCase();
    return v !== 'false' && v !== '0' && v !== 'off';
  }

  /** Company Enrichment — désactiver : `HUNTER_COMPANY_ENRICH=false` */
  isCompanyEnrichEnabled(): boolean {
    const v = this.config
      .get<string>('HUNTER_COMPANY_ENRICH')
      ?.trim()
      .toLowerCase();
    return v !== 'false' && v !== '0' && v !== 'off';
  }

  /** Email Finder — désactiver : `HUNTER_EMAIL_FINDER=false` */
  isEmailFinderEnabled(): boolean {
    const v = this.config
      .get<string>('HUNTER_EMAIL_FINDER')
      ?.trim()
      .toLowerCase();
    return v !== 'false' && v !== '0' && v !== 'off';
  }

  /** Combined Enrichment — désactiver : `HUNTER_COMBINED_ENRICH=false` */
  isCombinedEnrichEnabled(): boolean {
    const v = this.config
      .get<string>('HUNTER_COMBINED_ENRICH')
      ?.trim()
      .toLowerCase();
    return v !== 'false' && v !== '0' && v !== 'off';
  }

  /** Nombre max d’emails pour lesquels on appelle `/combined/find` (défaut 8). */
  combinedEnrichMax(): number {
    const raw = this.config.get<string>('HUNTER_COMBINED_MAX')?.trim();
    const n = raw ? parseInt(raw, 10) : 8;
    if (!Number.isFinite(n)) return 8;
    return Math.min(50, Math.max(0, n));
  }

  /**
   * GET /v2/combined/find — téléphone, localisation publique, siège entreprise, etc.
   * @see https://hunter.io/api-documentation/v2#combined-enrichment
   */
  async combinedFindByEmail(email: string): Promise<HunterCombinedSnippet | null> {
    const key = this.apiKey;
    const em = email.trim();
    if (!key || !em.includes('@')) return null;
    const url = new URL('https://api.hunter.io/v2/combined/find');
    url.searchParams.set('api_key', key);
    url.searchParams.set('email', em);
    try {
      const res = await fetchWithTimeout(url.toString(), {
        method: 'GET',
        timeoutMs: 28_000,
      });
      if (res.status === 404) return null;
      const json = (await res.json()) as {
        data?: {
          person?: Record<string, unknown>;
          company?: Record<string, unknown>;
        };
        errors?: { details?: string }[];
      };
      if (!res.ok) {
        const msg = json.errors?.[0]?.details ?? res.statusText;
        this.logger.debug(`Hunter combined/find ${res.status}: ${msg}`);
        return null;
      }
      const p = json.data?.person;
      const c = json.data?.company;
      if (!p && !c) return null;

      const personPhone =
        typeof p?.phone === 'string' && p.phone.trim() ? p.phone.trim() : null;
      const personLocation =
        typeof p?.location === 'string' && p.location.trim()
          ? p.location.trim()
          : null;
      const personGeoLine = formatGeoLine(p?.geo) ?? null;
      const personPostalCode =
        isRecord(p?.geo) && strOrNull((p.geo as Record<string, unknown>).postalCode)
          ? strOrNull((p.geo as Record<string, unknown>).postalCode)
          : null;

      let personLinkedInUrl: string | null = null;
      const liRaw = p?.linkedin;
      const liHandle =
        isRecord(liRaw) && typeof liRaw.handle === 'string'
          ? liRaw.handle.trim()
          : null;
      if (liHandle) {
        if (/^https?:\/\//i.test(liHandle)) personLinkedInUrl = liHandle;
        else if (/linkedin\.com/i.test(liHandle))
          personLinkedInUrl = liHandle.startsWith('www.')
            ? `https://${liHandle}`
            : `https://www.${liHandle.replace(/^\/+/, '')}`;
        else if (liHandle.includes('/'))
          personLinkedInUrl = `https://www.linkedin.com/${liHandle.replace(/^\/+/, '')}`;
        else personLinkedInUrl = `https://www.linkedin.com/in/${liHandle}`;
      }

      let personTwitterHandle: string | null = null;
      const twRaw = p?.twitter;
      if (typeof twRaw === 'string' && twRaw.trim()) {
        personTwitterHandle = twRaw.trim();
      } else if (isRecord(twRaw)) {
        const h =
          (typeof twRaw.handle === 'string' && twRaw.handle.trim()) ||
          (typeof twRaw.username === 'string' && twRaw.username.trim()) ||
          null;
        if (h) personTwitterHandle = h;
      }

      const site = isRecord(c?.site) ? c.site : undefined;
      const sitePhones = site?.phoneNumbers;
      let companyPhone: string | null = null;
      if (typeof c?.phone === 'string' && c.phone.trim()) {
        companyPhone = c.phone.trim();
      } else if (Array.isArray(sitePhones) && sitePhones.length > 0) {
        const first = sitePhones[0];
        if (typeof first === 'string' && first.trim()) companyPhone = first.trim();
      }

      const compLocation =
        typeof c?.location === 'string' && c.location.trim()
          ? c.location.trim()
          : null;
      const compGeo = formatGeoLine(c?.geo);
      const companyAddressLine =
        compGeo && (!compLocation || compGeo.length > compLocation.length)
          ? compGeo
          : compLocation || compGeo || null;
      const companyPostalCode =
        isRecord(c?.geo) && strOrNull((c.geo as Record<string, unknown>).postalCode)
          ? strOrNull((c.geo as Record<string, unknown>).postalCode)
          : null;

      return {
        personPhone,
        personLocation,
        personGeoLine,
        personPostalCode,
        personLinkedInUrl,
        personTwitterHandle,
        companyPhone,
        companyAddressLine,
        companyPostalCode,
      };
    } catch (e) {
      const err = e as Error;
      const msg =
        err.name === 'AbortError' ? 'délai dépassé (timeout)' : err.message;
      this.logger.warn(`Hunter combined/find failed: ${msg}`);
      return null;
    }
  }

  /**
   * GET /v2/companies/find — secteur, effectifs, description, etc. (404 si inconnu).
   */
  async companyFind(domain: string): Promise<HunterCompanyInsight | null> {
    const key = this.apiKey;
    const dom = domain?.trim();
    if (!key || !dom) return null;
    const url = new URL('https://api.hunter.io/v2/companies/find');
    url.searchParams.set('api_key', key);
    url.searchParams.set('domain', dom);
    try {
      const res = await fetchWithTimeout(url.toString(), {
        method: 'GET',
        timeoutMs: 25_000,
      });
      if (res.status === 404) return null;
      const json = (await res.json()) as {
        data?: Record<string, unknown>;
        errors?: { details?: string }[];
      };
      if (!res.ok) {
        const msg = json.errors?.[0]?.details ?? res.statusText;
        this.logger.warn(`Hunter companies/find ${res.status}: ${msg}`);
        return null;
      }
      const d = json.data;
      if (!d || typeof d !== 'object') return null;
      const category = d.category as Record<string, string> | undefined;
      const metrics = d.metrics as Record<string, string> | undefined;
      const linkedin = d.linkedin as { handle?: string } | undefined;
      const site = d.site as
        | { emailAddresses?: string[]; phoneNumbers?: string[] }
        | undefined;
      let liUrl: string | null = null;
      const h = linkedin?.handle?.trim();
      if (h) {
        liUrl = /^https?:\/\//i.test(h)
          ? h
          : `https://www.linkedin.com/${h.replace(/^\//, '')}`;
      }
      const fy = d.foundedYear;
      return {
        name: typeof d.name === 'string' ? d.name : null,
        legalName: typeof d.legalName === 'string' ? d.legalName : null,
        domain: typeof d.domain === 'string' ? d.domain : null,
        description: typeof d.description === 'string' ? d.description : null,
        industry: category?.industry ?? category?.sector ?? null,
        employeesRange: metrics?.employees ?? null,
        foundedYear: typeof fy === 'number' ? fy : null,
        location: typeof d.location === 'string' ? d.location : null,
        phone:
          typeof d.phone === 'string'
            ? d.phone
            : site?.phoneNumbers?.[0] ?? null,
        logoUrl: typeof d.logo === 'string' ? d.logo : null,
        siteEmails: Array.isArray(site?.emailAddresses)
          ? site.emailAddresses.filter((x) => typeof x === 'string').slice(0, 12)
          : [],
      };
    } catch (e) {
      const err = e as Error;
      const msg =
        err.name === 'AbortError' ? 'délai dépassé (timeout)' : err.message;
      this.logger.warn(`Hunter companies/find failed: ${msg}`);
      return null;
    }
  }

  /**
   * GET /v2/email-finder — une adresse probable pour une personne (crédits si trouvé).
   */
  async emailFinderRow(params: {
    domain?: string;
    company?: string;
    firstName?: string;
    lastName?: string;
    fullName?: string;
  }): Promise<HunterEmailRow | null> {
    const key = this.apiKey;
    if (!key) return null;
    const domain = params.domain?.trim();
    const company = params.company?.trim();
    if (!domain && !company) return null;
    const fn = params.firstName?.trim();
    const ln = params.lastName?.trim();
    const full = params.fullName?.trim();
    if (!full && !(fn && ln)) return null;
    const url = new URL('https://api.hunter.io/v2/email-finder');
    url.searchParams.set('api_key', key);
    if (domain) url.searchParams.set('domain', domain);
    if (company && !domain) url.searchParams.set('company', company);
    if (fn && ln) {
      url.searchParams.set('first_name', fn);
      url.searchParams.set('last_name', ln);
    } else if (full) {
      url.searchParams.set('full_name', full);
    }
    try {
      const res = await fetchWithTimeout(url.toString(), {
        method: 'GET',
        timeoutMs: 25_000,
      });
      const json = (await res.json()) as {
        data?: {
          email?: string;
          score?: number;
          first_name?: string;
          last_name?: string;
          position?: string;
          twitter?: string | null;
          linkedin_url?: string | null;
          phone_number?: string | null;
          company?: string;
          sources?: HunterEmailRow['sources'];
          verification?: HunterEmailRow['verification'];
        };
        errors?: { id?: string; details?: string }[];
      };
      if (res.status === 451) {
        this.logger.warn(`Hunter Email Finder 451: données retirées à la demande`);
        return null;
      }
      if (!res.ok) {
        const msg = json.errors?.[0]?.details ?? res.statusText;
        this.logger.debug(`Hunter Email Finder ${res.status}: ${msg}`);
        return null;
      }
      const d = json.data;
      const email = d?.email?.trim();
      if (!email || !d) return null;
      return {
        value: email,
        type: 'personal',
        confidence: typeof d.score === 'number' ? d.score : 0,
        first_name: d.first_name ?? fn ?? null,
        last_name: d.last_name ?? ln ?? null,
        position: d.position ?? null,
        department: null,
        seniority: null,
        linkedin: d.linkedin_url ?? null,
        twitter: d.twitter ?? null,
        phone_number: d.phone_number ?? null,
        verification: d.verification ?? null,
        sources: d.sources,
      };
    } catch (e) {
      const err = e as Error;
      const msg =
        err.name === 'AbortError' ? 'délai dépassé (timeout)' : err.message;
      this.logger.warn(`Hunter Email Finder failed: ${msg}`);
      return null;
    }
  }

  /**
   * POST /v2/discover — entreprises correspondant au nom et/ou domaine (jeu de données B2B Hunter).
   * @see https://hunter.io/api-documentation/v2#discover
   */
  async discoverCompanies(params: {
    companyName?: string;
    domain?: string;
  }): Promise<HunterDiscoverOutcome> {
    const key = this.apiKey;
    if (!key) {
      return { ok: false, reason: 'missing_key', detail: 'HUNTER_API_KEY absente' };
    }
    const name = params.companyName?.trim();
    const dom = params.domain?.trim();
    if (!name && !dom) {
      return {
        ok: false,
        reason: 'missing_query',
        detail: 'company ou domain requis pour Discover',
      };
    }
    const organization: { domain?: string[]; name?: string[] } = {};
    if (dom) organization.domain = [dom];
    if (name) organization.name = [name];
    const url = new URL('https://api.hunter.io/v2/discover');
    url.searchParams.set('api_key', key);
    try {
      const res = await fetchWithTimeout(url.toString(), {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ organization }),
        timeoutMs: 45_000,
      });
      const json = (await res.json()) as {
        data?: Array<{
          domain?: string;
          organization?: string;
          emails_count?: HunterDiscoverCompanyRow['emails_count'];
        }>;
        errors?: { id?: string; details?: string }[];
      };
      if (!res.ok) {
        const err0 = json.errors?.[0];
        const msg = err0?.details ?? res.statusText;
        const hint =
          res.status === 403
            ? ' — Discover parfois restreint selon le type de forfait Hunter.'
            : '';
        this.logger.warn(`Hunter Discover ${res.status}: ${msg}${hint}`);
        return {
          ok: false,
          reason: 'http',
          status: res.status,
          detail: msg,
          errorId: err0?.id,
        };
      }
      const raw = json.data ?? [];
      const companies: HunterDiscoverCompanyRow[] = [];
      for (const r of raw) {
        const d = r.domain?.trim();
        if (!d) continue;
        companies.push({
          domain: d,
          organization: (r.organization ?? '').trim(),
          emails_count: r.emails_count,
        });
      }
      return { ok: true, companies };
    } catch (e) {
      const err = e as Error;
      const msg =
        err.name === 'AbortError' ? 'délai dépassé (timeout)' : err.message;
      this.logger.warn(`Hunter Discover failed: ${msg}`);
      return { ok: false, reason: 'network', detail: msg };
    }
  }

  /**
   * Plafond documenté de l’API Hunter Domain Search pour le paramètre `limit` (évite des requêtes invalides).
   * @see https://hunter.io/api-documentation/v2#domain-search
   */
  private static readonly DOMAIN_SEARCH_LIMIT_API_MAX = 100;

  /**
   * Valeur du query param `limit` pour Domain Search.
   * - Si `requested` est omis : ne pas envoyer `limit` → Hunter applique le défaut **du compte** (forfait).
   * - Sinon : transmet `requested` borné à l’API max (100), puis éventuellement à `HUNTER_DOMAIN_SEARCH_LIMIT` si défini dans `.env` (plafond optionnel côté app, ex. économie de crédits).
   */
  private domainSearchLimitQueryValue(requested?: number): number | undefined {
    if (requested == null) return undefined;
    let n = Math.min(
      HunterService.DOMAIN_SEARCH_LIMIT_API_MAX,
      Math.max(1, Math.floor(requested)),
    );
    const raw = this.config.get<string>('HUNTER_DOMAIN_SEARCH_LIMIT')?.trim();
    if (raw) {
      const cap = parseInt(raw, 10);
      if (Number.isFinite(cap)) {
        n = Math.min(n, Math.min(HunterService.DOMAIN_SEARCH_LIMIT_API_MAX, Math.max(1, cap)));
      }
    }
    return n;
  }

  /**
   * Appelle Hunter Domain Search avec soit `domain`, soit `company` (recommandé si le domaine est inconnu).
   */
  async domainSearch(params: {
    domain?: string;
    company?: string;
    limit?: number;
    /** Filtre API Hunter `job_titles` (ex. intitulé saisi par l’utilisateur). */
    jobTitlesHint?: string;
    /** Filtre API Hunter `department` (ex. rôle / département saisi). */
    departmentHint?: string;
  }): Promise<HunterDomainSearchOutcome> {
    const key = this.apiKey;
    if (!key) {
      return { ok: false, reason: 'missing_key', detail: 'HUNTER_API_KEY absente' };
    }

    const domain = params.domain?.trim();
    const company = params.company?.trim();
    if (!domain && !company) {
      return {
        ok: false,
        reason: 'missing_query',
        detail: 'domain ou company requis',
      };
    }

    const url = new URL('https://api.hunter.io/v2/domain-search');
    url.searchParams.set('api_key', key);
    if (domain) url.searchParams.set('domain', domain);
    if (company) url.searchParams.set('company', company);
    const limitQ = this.domainSearchLimitQueryValue(params.limit);
    if (limitQ !== undefined) url.searchParams.set('limit', String(limitQ));
    const jt = params.jobTitlesHint?.trim();
    if (jt) url.searchParams.set('job_titles', jt);
    const dept = params.departmentHint?.trim();
    if (dept) url.searchParams.set('department', dept);

    try {
      const res = await fetchWithTimeout(url.toString(), {
        method: 'GET',
        timeoutMs: 30_000,
      });
      const json = (await res.json()) as {
        data?: HunterDomainPayload;
        errors?: { id?: string; details?: string }[];
      };

      if (!res.ok) {
        const msg = json.errors?.[0]?.details ?? res.statusText;
        const hint =
          res.status === 401 || res.status === 403
            ? ' — vérifiez HUNTER_API_KEY (hunter.io → API).'
            : res.status === 429
              ? ' — quota ou limite de débit Hunter.'
              : '';
        this.logger.warn(`Hunter API ${res.status}: ${msg}${hint}`);
        return {
          ok: false,
          reason: 'http',
          status: res.status,
          detail: msg,
        };
      }

      if (!json.data) {
        return {
          ok: true,
          data: { domain: domain ?? '', organization: null, emails: [] },
        };
      }

      if (!json.data.emails?.length) {
        return { ok: true, data: { ...json.data, emails: [] } };
      }

      return { ok: true, data: json.data };
    } catch (e) {
      const err = e as Error;
      const msg =
        err.name === 'AbortError' ? 'délai dépassé (timeout)' : err.message;
      this.logger.warn(`Hunter request failed: ${msg}`);
      return { ok: false, reason: 'network', detail: msg };
    }
  }

  /**
   * Email Verifier (appel distinct, crédits Hunter).
   * @see https://hunter.io/api-documentation/v2#email-verifier
   */
  async verifyEmailAddress(
    email: string,
  ): Promise<{ status: string; score?: number } | null> {
    const key = this.apiKey;
    if (!key || !email.trim()) return null;
    const url = new URL('https://api.hunter.io/v2/email-verifier');
    url.searchParams.set('api_key', key);
    url.searchParams.set('email', email.trim());
    try {
      const res = await fetchWithTimeout(url.toString(), {
        method: 'GET',
        timeoutMs: 25_000,
      });
      const json = (await res.json()) as {
        data?: { status?: string; score?: number };
        errors?: { details?: string }[];
      };
      if (res.status === 202) {
        this.logger.debug(`Hunter Email Verifier 202 (en cours) pour ${email}`);
        return null;
      }
      if (!res.ok) {
        const msg = json.errors?.[0]?.details ?? res.statusText;
        this.logger.warn(`Hunter Email Verifier ${res.status}: ${msg}`);
        return null;
      }
      const status = json.data?.status?.trim();
      if (!status) return null;
      return { status, score: json.data?.score };
    } catch (e) {
      const err = e as Error;
      const msg =
        err.name === 'AbortError' ? 'délai dépassé (timeout)' : err.message;
      this.logger.warn(`Hunter Email Verifier failed: ${msg}`);
      return null;
    }
  }

  /**
   * Complète `verification` sur les lignes qui n’en ont pas (Domain Search ne la renvoie pas toujours).
   * `HUNTER_VERIFY_EMAIL` : `first` (défaut, 1 appel), `all` (jusqu’à resultCap), `off`.
   */
  async enrichEmailsWithVerifier(
    emails: HunterEmailRow[],
    resultCap: number,
  ): Promise<{ emails: HunterEmailRow[]; verifierCalls: number }> {
    const mode =
      this.config.get<string>('HUNTER_VERIFY_EMAIL')?.trim().toLowerCase() ??
      'first';
    if (mode === 'off' || !this.apiKey || !emails.length) {
      return { emails, verifierCalls: 0 };
    }
    const maxCalls = mode === 'all' ? Math.min(resultCap, emails.length) : 1;
    const out = emails.map((e) => ({ ...e }));
    let verifierCalls = 0;
    for (let i = 0; i < out.length && verifierCalls < maxCalls; i++) {
      const e = out[i];
      if (!e?.value?.includes('@')) continue;
      if (e.verification?.status) continue;
      const v = await this.verifyEmailAddress(e.value);
      verifierCalls += 1;
      if (v) {
        out[i] = {
          ...e,
          verification: {
            status: v.status,
            date: e.verification?.date,
            score: v.score,
          },
        };
      }
    }
    return { emails: out, verifierCalls };
  }
}
