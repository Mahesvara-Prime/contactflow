export type SourceType =
  | 'official'
  | 'social'
  | 'directory'
  | 'aggregated'
  | 'inferred';

export interface SourcedField<T> {
  value: T | null;
  source: string | null;
  sourceType?: SourceType;
}

export interface SourceAttribution {
  id: string;
  title: string;
  url: string;
  type: SourceType;
  fieldHint?: string;
}

export interface ProspectSearchRequest {
  company: string;
  title?: string;
  role?: string;
  /** Domaine corporate optionnel (ex. shopify.com) — améliore Hunter si le nom ≠ domaine. */
  domain?: string;
  /** Prénom + nom (ou nom complet seul) pour l’API Hunter Email Finder — consomme des crédits si une adresse est trouvée. */
  personFirstName?: string;
  personLastName?: string;
  /** Alternative au couple prénom / nom (ex. « Jean Dupont »). */
  personFullName?: string;
  /** Nombre max de fiches (1–100), optionnel — défaut côté serveur si omis. */
  limit?: number;
}

/** Données issues de Hunter Company Enrichment (`/companies/find`) — pour juger la richesse des données avant abonnement. */
export interface HunterCompanyInsight {
  name: string | null;
  legalName: string | null;
  domain: string | null;
  description: string | null;
  industry: string | null;
  employeesRange: string | null;
  foundedYear: number | null;
  location: string | null;
  phone: string | null;
  logoUrl: string | null;
  /** Quelques emails génériques listés sur le site (Hunter). */
  siteEmails: string[];
}

/** Présence en ligne réellement trouvée (pas d’URL de recherche ou de fallback). */
export interface OnlinePresence {
  label: string;
  url: string;
  source: string | null;
}

export interface ProspectCard {
  fullName: SourcedField<string>;
  jobTitle: SourcedField<string>;
  company: SourcedField<string>;
  department: SourcedField<string>;
  /** Lien LinkedIn si fourni par Hunter pour ce contact. */
  linkedIn: SourcedField<string>;
  /** Profil X (Twitter) si exposé par les sources publiques. */
  twitter: SourcedField<string>;
  /** Réseaux et pages fournis par Hunter (LinkedIn, X, etc.). */
  onlinePresences: OnlinePresence[];
  companyWebsite: SourcedField<string>;
  email: SourcedField<string>;
  phone: SourcedField<string>;
  officeAddress: SourcedField<string>;
  /** Code postal du siège / bureau s’il est exposé séparément. */
  officePostalCode: SourcedField<string>;
  personalEmail: SourcedField<string>;
  personalPhone: SourcedField<string>;
  personalAddress: SourcedField<string>;
  /** Code postal personnel s’il est exposé. */
  personalPostalCode: SourcedField<string>;
  summary: string;
  sources: SourceAttribution[];
}

/** Aperçu type fil de résultats (liste). */
export interface ProfileListPreview {
  id: string;
  fullName: string | null;
  headline: string;
  location: string | null;
  companyLabel: string;
  linkedInUrl: string | null;
}

export interface ProspectCandidate {
  id: string;
  preview: ProfileListPreview;
  prospect: ProspectCard;
  reliabilityScore: number;
  reliabilityLabel: string;
}

/** Transparence : pipeline Hunter uniquement. */
export interface ProspectSearchDataSources {
  hunterConfigured: boolean;
  /** False si `HUNTER_USE_DISCOVER=false` ou clé absente. */
  hunterDiscoverEnabled: boolean;
  /** Entreprises renvoyées par Discover (base B2B Hunter), après filtre organisation. */
  hunterDiscoverCompanies: number;
  /**
   * Domaine retenu après Discover quand le formulaire n’en avait pas (sinon null).
   */
  hunterDiscoverResolvedDomain?: string | null;
  /**
   * Niveau de confiance dans le rapprochement entre le nom saisi et l’organisation
   * Hunter associée au domaine retenu :
   *  - `exact` : nom strictement identique après normalisation
   *  - `partial` : la majorité des mots significatifs du nom saisi se retrouvent dans le candidat
   *  - `guessed` : aucun candidat ne couvre suffisamment la requête (résolution non fiable)
   *  - `none` : Discover n’a pas tenté ou n’a renvoyé aucun candidat exploitable
   */
  hunterDiscoverResolvedConfidence?: 'exact' | 'partial' | 'guessed' | 'none';
  /** Nom d’organisation retourné par Discover pour le domaine retenu (utile pour l’UI d’avertissement). */
  hunterDiscoverResolvedOrganization?: string | null;
  /** Avertissement non bloquant (Discover refusé, timeout, etc.). */
  hunterDiscoverNote?: string | null;
  /** Lignes email renvoyées par Domain Search seul (sans compter l’Email Finder). */
  hunterEmailsFromDomainSearch: number;
  hunterResolvedDomainOrOrg: boolean;
  hunterEmailVerifierCalls: number;
  /** Appel Email Finder effectué (prénom/nom ou nom complet + domaine ou entreprise). */
  hunterEmailFinderCalled: boolean;
  /** Email Finder a renvoyé une adresse (éventuellement déjà présente dans Domain Search). */
  hunterEmailFinderFound: boolean;
  /** Company Enrichment a renvoyé une fiche entreprise (HTTP 200). */
  hunterCompanyEnrichmentHit: boolean;
  /** Appels Combined Enrichment (personne + entreprise par email) — consomme des crédits. */
  hunterCombinedEnrichmentCalls: number;
  /**
   * Si défini, l’appel Domain Search a échoué (clé refusée, quota, réseau).
   * À ne pas confondre avec « 0 email » alors que l’API a répondu OK.
   */
  hunterApiIssue?: string | null;
}

export interface ProspectSearchResponse {
  candidates: ProspectCandidate[];
  generatedAt: string;
  mode: 'demo' | 'live';
  searchNotice?: string | null;
  dataSources?: ProspectSearchDataSources;
  /** Fiche entreprise Hunter (si domaine connu et enrichissement activé). */
  companyInsight?: HunterCompanyInsight | null;
}
