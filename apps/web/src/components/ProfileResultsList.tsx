import type { ProspectCandidate } from '@contactflow/types'

function initials(name: string | null): string {
  if (!name?.trim()) return '?'
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return (
      (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
    )
  }
  return name.trim().slice(0, 2).toUpperCase()
}

export function ProfileResultsList({
  candidates,
  onSelectProfile,
  querySummary,
}: {
  candidates: ProspectCandidate[]
  onSelectProfile: (id: string) => void
  querySummary: string
}) {
  return (
    <section className="mt-8 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 px-5 py-4">
        <h2 className="text-lg font-semibold text-slate-900">Personnes</h2>
        <p className="mt-0.5 text-sm text-slate-500">{querySummary}</p>
        <p className="mt-1 text-xs text-slate-400">
          {candidates.length} résultat{candidates.length > 1 ? 's' : ''}
        </p>
      </div>
      <ul className="divide-y divide-slate-200">
        {candidates.map((c) => {
          const { preview, prospect } = c
          const name =
            preview.fullName?.trim() || 'Profil à identifier'
          const jobRaw = prospect.jobTitle.value
          const jobTitle =
            jobRaw === null || jobRaw === '' ? '—' : jobRaw

          return (
            <li key={c.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-stretch sm:gap-4">
              <div
                role="button"
                tabIndex={0}
                onClick={() => onSelectProfile(c.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    onSelectProfile(c.id)
                  }
                }}
                className="flex min-w-0 flex-1 cursor-pointer gap-4 rounded-lg outline-none ring-blue-500/30 focus-visible:ring-2"
              >
                <div
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-slate-200 to-slate-300 text-sm font-semibold text-slate-700"
                  aria-hidden
                >
                  {initials(preview.fullName)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0">
                    <span className="font-semibold text-slate-900">{name}</span>
                    <span className="text-sm text-slate-500">
                      · {c.reliabilityLabel}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[15px] leading-snug text-slate-800">
                    {preview.headline}
                  </p>
                  {preview.location ? (
                    <p className="mt-1 text-sm text-slate-600">
                      {preview.location}
                    </p>
                  ) : null}
                  <p className="mt-1.5 text-sm text-slate-600">
                    Poste actuel :{' '}
                    <span className="font-semibold text-slate-900">
                      {jobTitle}
                    </span>
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-row items-center gap-2 sm:flex-col sm:items-end sm:justify-center">
                <button
                  type="button"
                  onClick={() => onSelectProfile(c.id)}
                  className="inline-flex flex-1 items-center justify-center rounded-full border border-[#0a66c2] bg-white px-3 py-1.5 text-sm font-semibold text-[#0a66c2] hover:bg-[#f3f9ff] sm:flex-initial"
                >
                  Voir la fiche
                </button>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
