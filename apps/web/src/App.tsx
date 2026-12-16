import type {
  HunterCompanyInsight,
  OnlinePresence,
  ProspectSearchResponse,
  SourcedField,
} from '@contactflow/types'
import { type FormEvent, useEffect, useState } from 'react'
import { ComboboxField } from './components/ComboboxField'
import { LoginGate } from './components/LoginGate'
import { ProfileResultsList } from './components/ProfileResultsList'
import {
  COMPANY_SUGGESTIONS,
  JOB_TITLE_SUGGESTIONS,
  ROLE_DEPARTMENT_SUGGESTIONS,
} from './data/prospect-suggestions'
import {
  AuthRequiredError,
  fetchAuthStatus,
  logoutSession,
  searchProspect,
} from './lib/api'

function hasFieldValue(field?: SourcedField<string>): boolean {
  const v = field?.value
  return typeof v === 'string' && v.trim().length > 0
}

function SectionEmptyNotice() {
  return (
    <p className="border-b border-slate-200 py-3 text-sm text-slate-500 last:border-0">
      Non renseigné pour cette fiche.
    </p>
  )
}

function OnlinePresenceBlock({ presences }: { presences: OnlinePresence[] }) {
  if (!presences.length) return null
  return (
    <div className="border-b border-slate-200 py-3">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
        Profils et pages trouvés
      </p>
      <ul className="mt-2 space-y-2">
        {presences.map((pr) => (
          <li key={pr.url} className="text-sm">
            <span className="font-medium text-slate-800">{pr.label}</span>
            {pr.source ? (
              <span className="mt-0.5 block text-xs text-slate-500">
                {pr.source}
              </span>
            ) : null}
            <a
              href={pr.url}
              target="_blank"
              rel="noreferrer"
              className="mt-0.5 block break-all text-blue-600 underline decoration-blue-200 underline-offset-2 hover:decoration-blue-600"
            >
              {pr.url}
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}

function FieldRow({
  label,
  field,
  showAttribution,
}: {
  label: string
  field?: SourcedField<string>
  /** Affiche la provenance / la vérif Hunter sous la valeur (ex. email). */
  showAttribution?: boolean
}) {
  const value = field?.value ?? null
  const hasValue = value !== null && value !== ''
  const src = field?.source?.trim()
  return (
    <div className="border-b border-slate-200 py-3 last:border-0">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-1 text-sm font-medium text-slate-900">
        {hasValue ? (
          value.startsWith('http') ? (
            <a
              href={value}
              target="_blank"
              rel="noreferrer"
              className="text-blue-600 underline decoration-blue-200 underline-offset-2 hover:decoration-blue-600"
            >
              {value}
            </a>
          ) : (
            value
          )
        ) : (
          <span className="font-normal text-slate-400">Non renseigné</span>
        )}
      </p>
      {showAttribution && src ? (
        <p className="mt-2 border-l-2 border-blue-200 pl-2 text-xs leading-relaxed text-slate-600">
          {src}
        </p>
      ) : null}
    </div>
  )
}

function CompanyInsightBlock({
  insight,
  searchedCompany,
  resolvedConfidence,
}: {
  insight: HunterCompanyInsight
  searchedCompany: string
  resolvedConfidence?: 'exact' | 'partial' | 'guessed' | 'none'
}) {
  const enrichedName = (insight.name ?? insight.legalName ?? '').trim()
  const queryTrim = searchedCompany.trim()
  const namesDiverge =
    queryTrim.length > 0 &&
    enrichedName.length > 0 &&
    enrichedName.toLowerCase() !== queryTrim.toLowerCase() &&
    !enrichedName.toLowerCase().includes(queryTrim.toLowerCase()) &&
    !queryTrim.toLowerCase().includes(enrichedName.toLowerCase())
  const showApproxNotice =
    resolvedConfidence === 'partial' || (resolvedConfidence === 'exact' && namesDiverge)
  return (
    <div
      className="mt-6 rounded-xl border border-blue-100 bg-gradient-to-b from-blue-50/60 to-white px-4 py-3 text-sm text-slate-800 shadow-sm"
      role="region"
      aria-label="Informations entreprise"
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
        Informations entreprise
      </p>
      {showApproxNotice ? (
        <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
          Correspondance approximative : aucun domaine ne correspond exactement à
          «&nbsp;{queryTrim}&nbsp;». Le profil ci-dessous est l’entreprise la plus
          proche trouvée par les sources publiques. Pour une fiche fiable,
          renseignez le domaine corporate exact dans le formulaire.
        </p>
      ) : null}
      <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-start">
        {insight.logoUrl ? (
          <img
            src={insight.logoUrl}
            alt=""
            className="h-12 w-12 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-1"
          />
        ) : null}
        <div className="min-w-0 flex-1 space-y-1 text-xs leading-relaxed">
          <p className="text-base font-semibold text-slate-900">
            {insight.name ?? insight.legalName ?? '—'}
            {insight.domain ? (
              <span className="ml-2 font-normal text-slate-500">({insight.domain})</span>
            ) : null}
          </p>
          {insight.description ? (
            <p className="text-slate-700">{insight.description}</p>
          ) : null}
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-slate-600">
            {insight.industry ? <li>Secteur : {insight.industry}</li> : null}
            {insight.employeesRange ? <li>Effectifs : {insight.employeesRange}</li> : null}
            {insight.foundedYear != null ? (
              <li>Création : {insight.foundedYear}</li>
            ) : null}
            {insight.location ? <li>{insight.location}</li> : null}
            {insight.phone ? <li>Tél. {insight.phone}</li> : null}
          </ul>
          {insight.siteEmails.length > 0 ? (
            <p className="mt-2 text-[11px] text-slate-500">
              Emails publics (site) : {insight.siteEmails.join(', ')}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  )
}

export default function App() {
  const [authChecking, setAuthChecking] = useState(true)
  const [authRequired, setAuthRequired] = useState(false)
  const [authenticated, setAuthenticated] = useState(false)

  const [company, setCompany] = useState('')
  const [domain, setDomain] = useState('')
  const [title, setTitle] = useState('')
  const [role, setRole] = useState('')
  const [personFirstName, setPersonFirstName] = useState('')
  const [personLastName, setPersonLastName] = useState('')
  const [personFullName, setPersonFullName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ProspectSearchResponse | null>(null)
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(
    null,
  )

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const s = await fetchAuthStatus()
        if (cancelled) return
        setAuthRequired(s.required)
        setAuthenticated(s.authenticated)
      } catch {
        if (!cancelled) {
          setAuthRequired(false)
          setAuthenticated(true)
        }
      } finally {
        if (!cancelled) setAuthChecking(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  async function handleLogout() {
    await logoutSession()
    setAuthenticated(false)
    setResult(null)
    setSelectedProfileId(null)
    setError(null)
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    setResult(null)
    setSelectedProfileId(null)
    try {
      const data = await searchProspect({
        company: company.trim(),
        title: title.trim() || undefined,
        role: role.trim() || undefined,
        domain: domain.trim() || undefined,
        personFirstName: personFirstName.trim() || undefined,
        personLastName: personLastName.trim() || undefined,
        personFullName: personFullName.trim() || undefined,
      })
      setResult(data)
    } catch (err) {
      if (err instanceof AuthRequiredError) {
        setAuthenticated(false)
        setError('Session expirée ou accès refusé — reconnectez-vous.')
        return
      }
      const msg = err instanceof Error ? err.message : 'Erreur inconnue'
      setError(
        msg === 'Failed to fetch'
          ? `${msg} — L’API ne répond pas. Dans un terminal à la racine du projet, lancez « npm run dev:api » (Nest sur le port 3000), puis réessayez.`
          : msg,
      )
    } finally {
      setLoading(false)
    }
  }

  const selected = result?.candidates.find((c) => c.id === selectedProfileId)
  const p = selected?.prospect
  const querySummary =
    result != null
      ? [title.trim(), role.trim(), company.trim()].filter(Boolean).join(' · ')
      : ''

  if (authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Vérification de l’accès…
      </div>
    )
  }

  if (authRequired && !authenticated) {
    return <LoginGate onSuccess={() => setAuthenticated(true)} />
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl flex-col gap-1 px-4 py-8 sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-blue-600">
                Intelligence commerciale
              </p>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
                ContactFlow
              </h1>
            </div>
            {authRequired ? (
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
              >
                Déconnexion
              </button>
            ) : null}
          </div>
          <p className="max-w-xl text-sm leading-relaxed text-slate-600">
            ContactFlow aide à identifier des contacts professionnels, enrichir les
            fiches avec des informations publiques et qualifier les coordonnées avant
            une prise de contact.
          </p>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <form
          onSubmit={onSubmit}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <h2 className="text-lg font-semibold text-slate-900">Nouvelle fiche</h2>
          <p className="mt-1 text-sm text-slate-600">
            Indiquez au minimum l’entreprise. Le domaine corporate améliore la
            précision des résultats. Le poste et le rôle sont optionnels pour affiner la
            liste des contacts.
          </p>
          <div className="mt-6 grid gap-4 sm:grid-cols-1">
            <ComboboxField
              label="Entreprise"
              value={company}
              onChange={setCompany}
              options={COMPANY_SUGGESTIONS}
              placeholder="ex. Shopify"
              required
            />
            <ComboboxField
              label="Titre / poste recherché"
              value={title}
              onChange={setTitle}
              options={JOB_TITLE_SUGGESTIONS}
              placeholder="ex. Marketing Manager"
            />
            <ComboboxField
              label="Rôle / département"
              value={role}
              onChange={setRole}
              options={ROLE_DEPARTMENT_SUGGESTIONS}
              placeholder="ex. Marketing"
            />
            <label className="grid gap-1.5 text-sm font-medium text-slate-800">
              Domaine corporate
              <input
                type="text"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder="ex. shopify.com"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-[15px] text-slate-900 outline-none ring-blue-500/40 transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2"
              />
            </label>
            <fieldset className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
              <legend className="px-1 text-sm font-medium text-slate-800">
                Personne ciblée (optionnel)
              </legend>
              <p className="mb-3 text-xs text-slate-600">
                Renseignez soit le prénom et le nom, soit uniquement le nom complet si
                vous cherchez une personne précise.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-xs font-medium text-slate-700">
                  Prénom
                  <input
                    type="text"
                    value={personFirstName}
                    onChange={(e) => setPersonFirstName(e.target.value)}
                    placeholder="ex. Marie"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-[15px] text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30"
                  />
                </label>
                <label className="grid gap-1 text-xs font-medium text-slate-700">
                  Nom
                  <input
                    type="text"
                    value={personLastName}
                    onChange={(e) => setPersonLastName(e.target.value)}
                    placeholder="ex. Tremblay"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-[15px] text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30"
                  />
                </label>
              </div>
              <label className="mt-3 grid gap-1 text-xs font-medium text-slate-700">
                Ou nom complet
                <input
                  type="text"
                  value={personFullName}
                  onChange={(e) => setPersonFullName(e.target.value)}
                  placeholder="ex. si vous ne séparez pas prénom / nom"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-[15px] text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30"
                />
              </label>
            </fieldset>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? 'Recherche…' : 'Lancer la recherche'}
            </button>
          </div>
        </form>

        {error ? (
          <div
            className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
            role="alert"
          >
            {error}
          </div>
        ) : null}

        {result?.dataSources?.hunterApiIssue ? (
          <div
            className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-950"
            role="alert"
          >
            {result.dataSources.hunterApiIssue}
          </div>
        ) : null}

        {result?.searchNotice ? (
          <div
            className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
            role="status"
          >
            {result.searchNotice}
          </div>
        ) : null}

        {result?.companyInsight ? (
          <CompanyInsightBlock
            insight={result.companyInsight}
            searchedCompany={company}
            resolvedConfidence={
              result.dataSources?.hunterDiscoverResolvedConfidence ?? 'none'
            }
          />
        ) : null}

        {result && !selectedProfileId ? (
          <ProfileResultsList
            candidates={result.candidates}
            onSelectProfile={setSelectedProfileId}
            querySummary={querySummary}
          />
        ) : null}

        {p && selected && result ? (
          <article className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 bg-slate-50/80 px-6 py-4">
              <button
                type="button"
                onClick={() => setSelectedProfileId(null)}
                className="mb-3 text-sm font-medium text-[#0a66c2] hover:underline"
              >
                ← Retour aux personnes
              </button>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    Fiche prospect
                  </h2>
                  <p className="text-xs text-slate-500">
                    {selected.preview.fullName?.trim() ||
                      'Profil sélectionné'}{' '}
                    · Fiabilité {selected.reliabilityScore}/100 —{' '}
                    {selected.reliabilityLabel}
                  </p>
                  <p className="text-xs text-slate-500">
                    Généré le{' '}
                    {new Date(result.generatedAt).toLocaleString('fr-FR', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </p>
                </div>
              </div>
            </div>

            <div className="px-6 py-2">
              <h3 className="pt-4 text-xs font-bold uppercase tracking-wider text-slate-500">
                Identité
              </h3>
              <FieldRow label="Nom complet" field={p.fullName} />
              <FieldRow label="Poste exact" field={p.jobTitle} />
              <FieldRow label="Entreprise" field={p.company} />
              <FieldRow label="Département / rôle" field={p.department} />
            </div>

            <div className="px-6 py-2">
              <h3 className="pt-4 text-xs font-bold uppercase tracking-wider text-slate-500">
                Contact professionnel
              </h3>
              <FieldRow
                label="Email professionnel (public)"
                field={p.email}
                showAttribution
              />
              <FieldRow label="Téléphone professionnel (public)" field={p.phone} />
              <FieldRow label="Adresse bureau / siège" field={p.officeAddress} />
              <FieldRow label="Code postal du siège" field={p.officePostalCode} />
            </div>

            <div className="px-6 py-2">
              <h3 className="pt-4 text-xs font-bold uppercase tracking-wider text-slate-500">
                Contact privé
              </h3>
              {(() => {
                const rows: { key: string; node: React.JSX.Element }[] = []
                if (hasFieldValue(p.personalEmail))
                  rows.push({
                    key: 'pe',
                    node: <FieldRow label="Email personnel" field={p.personalEmail} />,
                  })
                if (hasFieldValue(p.personalPhone))
                  rows.push({
                    key: 'pp',
                    node: <FieldRow label="Téléphone personnel" field={p.personalPhone} />,
                  })
                if (hasFieldValue(p.personalAddress))
                  rows.push({
                    key: 'pa',
                    node: <FieldRow label="Adresse personnelle" field={p.personalAddress} />,
                  })
                if (hasFieldValue(p.personalPostalCode))
                  rows.push({
                    key: 'pcp',
                    node: <FieldRow label="Code postal personnel" field={p.personalPostalCode} />,
                  })
                if (rows.length === 0) return <SectionEmptyNotice />
                return rows.map((r) => <div key={r.key}>{r.node}</div>)
              })()}
            </div>

            <div className="px-6 py-2">
              <h3 className="pt-4 text-xs font-bold uppercase tracking-wider text-slate-500">
                Présence en ligne
              </h3>
              {(() => {
                const filteredPresences = (p.onlinePresences ?? []).filter(
                  (pr) =>
                    !/linkedin\.com/i.test(pr.url) &&
                    !/(twitter|x)\.com/i.test(pr.url),
                )
                const rows: { key: string; node: React.JSX.Element }[] = []
                if (hasFieldValue(p.linkedIn))
                  rows.push({
                    key: 'li',
                    node: <FieldRow label="LinkedIn" field={p.linkedIn} />,
                  })
                if (hasFieldValue(p.twitter))
                  rows.push({
                    key: 'tw',
                    node: <FieldRow label="X (Twitter)" field={p.twitter} />,
                  })
                if (filteredPresences.length > 0)
                  rows.push({
                    key: 'op',
                    node: <OnlinePresenceBlock presences={filteredPresences} />,
                  })
                if (hasFieldValue(p.companyWebsite))
                  rows.push({
                    key: 'cw',
                    node: <FieldRow label="Site web entreprise" field={p.companyWebsite} />,
                  })
                if (rows.length === 0) return <SectionEmptyNotice />
                return rows.map((r) => <div key={r.key}>{r.node}</div>)
              })()}
            </div>

            <div className="border-t border-slate-200 bg-slate-50/50 px-6 py-5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Résumé
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-700">
                {p.summary}
              </p>
              <p className="mt-4 text-xs leading-relaxed text-slate-500">
                Vérifiez les coordonnées et le contexte avant tout contact
                professionnel.
              </p>
            </div>
          </article>
        ) : null}
      </main>
    </div>
  )
}
