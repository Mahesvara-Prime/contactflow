import type { ProspectSearchRequest, ProspectSearchResponse } from '@contactflow/types'

function apiBase(): string {
  const fromEnv = import.meta.env.VITE_API_URL

  if (typeof fromEnv === 'string' && fromEnv.trim() !== '') {
    return fromEnv.replace(/\/$/, '')
  }

  if (import.meta.env.DEV) {
    return '/api'
  }

  throw new Error(
    'VITE_API_URL est manquante. Configurez l’URL de l’API dans Vercel.',
  )
}

const withCreds: RequestInit = { credentials: 'include' }

export type AuthStatus = { required: boolean; authenticated: boolean }

export async function fetchAuthStatus(): Promise<AuthStatus> {
  const res = await fetch(`${apiBase()}/auth/status`, withCreds)
  if (!res.ok) throw new Error('Impossible de vérifier l’accès.')
  return res.json() as Promise<AuthStatus>
}

export async function loginWithPassword(password: string): Promise<void> {
  const res = await fetch(`${apiBase()}/auth/login`, {
    ...withCreds,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  })
  if (!res.ok) throw new Error('login failed')
}

export async function logoutSession(): Promise<void> {
  await fetch(`${apiBase()}/auth/logout`, { ...withCreds, method: 'POST' })
}

/** Erreur levée quand la session a expiré ou est absente. */
export class AuthRequiredError extends Error {
  constructor() {
    super('AUTH_REQUIRED')
    this.name = 'AuthRequiredError'
  }
}

export async function searchProspect(
  body: ProspectSearchRequest,
): Promise<ProspectSearchResponse> {
  const res = await fetch(`${apiBase()}/search`, {
    ...withCreds,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (res.status === 401) {
    throw new AuthRequiredError()
  }
  if (!res.ok) {
    const text = await res.text()
    if (res.status === 502 || res.status === 504) {
      throw new Error(
        'Erreur 502 / délai : le serveur Nest (port 3000) est arrêté, injoignable, ou la requête a expiré. En développement, l’interface (Vite) et l’API sont deux processus distincts : à la racine du projet, lancez « npm run dev » (API + web) ou dans un terminal « npm run dev:api », attendez « Nest application successfully started », gardez ce terminal ouvert, puis réessayez la recherche.',
      )
    }
    const snippet =
      text.length > 400 ? `${text.slice(0, 400)}…` : text || `Erreur ${res.status}`
    throw new Error(snippet)
  }
  return res.json() as Promise<ProspectSearchResponse>
}
