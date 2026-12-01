import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';

const COOKIE_NAME = 'cf_session';
/** Durée de session glissante (à partir du login) avant déconnexion automatique. */
const SESSION_HOURS = 12;
const SESSION_MS = SESSION_HOURS * 60 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(private readonly config: ConfigService) {}

  /** Mot de passe d’accès défini dans l’environnement. */
  isPasswordConfigured(): boolean {
    const p = this.config.get<string>('APP_ACCESS_PASSWORD');
    return typeof p === 'string' && p.length > 0;
  }

  private accessPassword(): string {
    return this.config.get<string>('APP_ACCESS_PASSWORD')?.trim() ?? '';
  }

  /** Secret HMAC : APP_SESSION_SECRET ou dérivé du mot de passe (évite une 2e variable si besoin). */
  private hmacSecret(): string {
    const explicit = this.config.get<string>('APP_SESSION_SECRET')?.trim();
    if (explicit) return explicit;
    const pw = this.accessPassword();
    if (pw)
      return createHash('sha256').update(`contactflow:session:${pw}`, 'utf8').digest('hex');
    return 'contactflow-dev-only-insecure';
  }

  verifyPassword(plain: string): boolean {
    if (!this.isPasswordConfigured()) return true;
    const expected = this.accessPassword();
    try {
      const a = Buffer.from(plain, 'utf8');
      const b = Buffer.from(expected, 'utf8');
      if (a.length !== b.length) return false;
      return timingSafeEqual(a, b);
    } catch {
      return false;
    }
  }

  signSessionToken(): string {
    const exp = Date.now() + SESSION_MS;
    const payload = Buffer.from(
      JSON.stringify({ v: 1, exp, n: randomBytes(8).toString('hex') }),
      'utf8',
    ).toString('base64url');
    const sig = createHmac('sha256', this.hmacSecret())
      .update(payload)
      .digest('base64url');
    return `${payload}.${sig}`;
  }

  verifySessionToken(token: string | undefined): boolean {
    if (!token || !this.isPasswordConfigured()) return !this.isPasswordConfigured();
    const parts = token.split('.');
    if (parts.length !== 2) return false;
    const [payload, sig] = parts;
    if (!payload || !sig) return false;
    const expectedSig = createHmac('sha256', this.hmacSecret())
      .update(payload)
      .digest('base64url');
    try {
      const a = Buffer.from(sig, 'utf8');
      const b = Buffer.from(expectedSig, 'utf8');
      if (a.length !== b.length) return false;
      if (!timingSafeEqual(a, b)) return false;
    } catch {
      return false;
    }
    try {
      const json = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf8'),
      ) as { v?: number; exp?: number };
      if (json.v !== 1 || typeof json.exp !== 'number') return false;
      if (json.exp < Date.now()) return false;
      return true;
    } catch {
      return false;
    }
  }

  static cookieName(): string {
    return COOKIE_NAME;
  }

  static sessionCookieOptions(): {
    httpOnly: boolean;
    sameSite: 'lax';
    path: string;
    maxAge: number;
    secure: boolean;
  } {
    return {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_MS,
      secure: process.env.NODE_ENV === 'production',
    };
  }
}
