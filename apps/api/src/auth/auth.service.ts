import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';
import { StaffUser } from '../database/entities';
import { toUserView } from './dto';

export const TOKEN_TTL_SECONDS = 8 * 60 * 60;
const INVALID = 'Invalid username or password';
// Compared against when the user doesn't exist, so response time doesn't reveal valid usernames.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

@Injectable()
export class AuthService {
  constructor(
    private readonly jwt: JwtService,
    @InjectRepository(StaffUser) private readonly users: Repository<StaffUser>,
  ) {}

  async login(username: string, password: string) {
    const user = await this.users
      .createQueryBuilder('u').addSelect('u.passwordHash').where('u.username = :username', { username }).getOne();
    const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok || !user.isActive) throw new UnauthorizedException(INVALID);
    const accessToken = await this.jwt.signAsync({ sub: user.id }, { expiresIn: TOKEN_TTL_SECONDS });
    const expiresAt = new Date(Date.now() + TOKEN_TTL_SECONDS * 1000).toISOString();
    const { id, displayName, role } = toUserView(user);
    return { accessToken, expiresAt, user: { id, username: user.username, displayName, role } };
  }
}
