import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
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
