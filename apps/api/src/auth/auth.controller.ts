import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { ALL_ROLES } from '@whitebank/core';
import { Public } from '../common/public.decorator';
import { Roles } from '../common/roles.decorator';
import { StaffUser } from '../database/entities';
import { AuthService } from './auth.service';
import { CurrentUser } from './current-user';
import { LoginDto, toUserView } from './dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @UseGuards(ThrottlerGuard) // per-IP sign-in limit (LOGIN_RATE_LIMIT per minute)
  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto.username, dto.password);
  }

  @Roles(...ALL_ROLES)
  @Get('me')
  me(@CurrentUser() user: StaffUser) {
    return toUserView(user);
  }
}
