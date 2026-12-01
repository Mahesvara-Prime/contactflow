import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Get('status')
  status(@Req() req: Request) {
    const required = this.auth.isPasswordConfigured();
    const token = req.cookies?.[AuthService.cookieName()] as string | undefined;
    const authenticated = !required || this.auth.verifySessionToken(token);
    return { required, authenticated };
  }

  @Post('login')
  login(
    @Body() body: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ): { ok: boolean; message?: string } {
    if (!this.auth.isPasswordConfigured()) {
      return { ok: true, message: 'Accès libre : APP_ACCESS_PASSWORD non défini.' };
    }
    if (!this.auth.verifyPassword(body.password)) {
      throw new UnauthorizedException('Code ou mot de passe incorrect.');
    }
    const token = this.auth.signSessionToken();
    res.cookie(AuthService.cookieName(), token, AuthService.sessionCookieOptions());
    return { ok: true };
  }

  @Post('logout')
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(AuthService.cookieName(), {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    });
    return { ok: true };
  }
}
