import { type FormEvent, useState } from 'react'
import { loginWithPassword } from '../lib/api'

export function LoginGate({ onSuccess }: { onSuccess: () => void }) {
  const [password, setPassword] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setErr(null)
    setLoading(true)
    try {
      await loginWithPassword(password)
      onSuccess()
    } catch {
      setErr('Code ou mot de passe incorrect.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-widest text-blue-600">
          ContactFlow
        </p>
        <h1 className="mt-2 text-xl font-semibold text-slate-900">Accès protégé</h1>
        <p className="mt-2 text-sm text-slate-600">
          Saisissez votre code ou mot de passe pour accéder à l’application.
        </p>
        <form onSubmit={onSubmit} className="mt-6 grid gap-4">
          <label className="grid gap-1.5 text-sm font-medium text-slate-800">
            Mot de passe ou code
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-[15px] text-slate-900 outline-none ring-blue-500/40 transition focus:border-blue-500 focus:ring-2"
              placeholder="••••••••"
              required
            />
          </label>
          {err ? (
            <p className="text-sm text-rose-700" role="alert">
              {err}
            </p>
          ) : null}
          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
          >
            {loading ? 'Vérification…' : 'Connexion'}
          </button>
        </form>
      </div>
    </div>
  )
}
