import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import { AuthService } from './auth.service';

@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  canActivate(context: ExecutionContext): boolean {
    if (!this.auth.isPasswordConfigured()) return true;
    const req = context.switchToHttp().getRequest<Request>();
    const token = req.cookies?.[AuthService.cookieName()] as string | undefined;
    if (!this.auth.verifySessionToken(token)) {
      throw new UnauthorizedException('Session invalide ou expirée.');
    }
    return true;
  }
}
