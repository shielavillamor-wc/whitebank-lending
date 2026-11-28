import { Controller, Get, INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createTestApp } from './app-factory';
import { DEMO_PASSWORD, expectProblem, tokenFor } from './helpers';

@Controller('__test__/undeclared')
class UndeclaredController {
  @Get()
  get() {
    return { reached: true };
  }
}

describe('staff-access (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<INestApplication['getHttpServer']>;
  let ds: DataSource;

  beforeAll(async () => {
    app = await createTestApp([UndeclaredController]);
    http = app.getHttpServer();
    ds = app.get(DataSource);
  });
  afterAll(async () => {
    await ds.query(`DELETE FROM staff_user WHERE username LIKE 'test.%'`);
    await app.close();
  });

  async function createTestUser(username: string, role: string) {
    const hash = await bcrypt.hash(DEMO_PASSWORD, 4);
    await ds.query(
      `INSERT INTO staff_user (username, display_name, role, password_hash) VALUES ($1, $1, $2, $3)
       ON CONFLICT (username) DO UPDATE SET role = EXCLUDED.role, is_active = true`,
      [username, role, hash],
    );
  }

  describe('POST /auth/login', () => {
    it('signs in with valid credentials (scenario "Successful sign-in")', async () => {
      const res = await request(http).post('/auth/login').send({ username: 'paolo.tan', password: DEMO_PASSWORD }).expect(200);
      expect(res.body.accessToken).toEqual(expect.any(String));
      expect(new Date(res.body.expiresAt).getTime()).toBeGreaterThan(Date.now());
      expect(res.body.user).toEqual({ id: expect.any(String), username: 'paolo.tan', displayName: 'Paolo Tan', role: 'LOAN_OFFICER' });
    });

    it('rejects a wrong password (scenario "Wrong password")', async () => {
      const res = await request(http).post('/auth/login').send({ username: 'paolo.tan', password: 'wrong' });
      expectProblem(res, 401);
      expect(res.body.detail).toBe('Invalid username or password');
    });

    it('rejects an unknown username with the same detail (scenario "Unknown username")', async () => {
      const res = await request(http).post('/auth/login').send({ username: 'no.such.user', password: DEMO_PASSWORD });
      expectProblem(res, 401);
      expect(res.body.detail).toBe('Invalid username or password');
    });

    it('rejects an incomplete request with field errors (scenario "Incomplete sign-in request")', async () => {
      const res = await request(http).post('/auth/login').send({ username: 'paolo.tan' });
      expectProblem(res, 400);
      expect(res.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field: 'password' })]));
    });
  });

  describe('guards', () => {
    it('rejects requests without a token (scenario "Missing token")', async () => {
      expectProblem(await request(http).get('/auth/me'), 401);
    });

    it('rejects expired and tampered tokens (scenario "Expired or tampered token")', async () => {
      const [{ id }] = await ds.query(`SELECT id FROM staff_user WHERE username = 'paolo.tan'`);
      const expired = await app.get(JwtService).signAsync({ sub: id, exp: Math.floor(Date.now() / 1000) - 60 });
      expectProblem(await request(http).get('/auth/me').set('Authorization', `Bearer ${expired}`), 401);

      const valid = await tokenFor(app, 'paolo.tan');
      const tampered = valid.slice(0, -2) + (valid.endsWith('A') ? 'BB' : 'AA');
      expectProblem(await request(http).get('/auth/me').set('Authorization', `Bearer ${tampered}`), 401);

      const forged = await new JwtService({ secret: 'some-other-secret-value' }).signAsync({ sub: id });
      expectProblem(await request(http).get('/auth/me').set('Authorization', `Bearer ${forged}`), 401);
    });

    it('rejects validly signed tokens whose sub is missing or not a user id', async () => {
      const signer = new JwtService({ secret: process.env.JWT_SECRET });
      for (const payload of [{}, { sub: null }, { sub: 'not-a-uuid' }, { sub: 42 }]) {
        const token = await signer.signAsync(payload as object);
        const res = await request(http).get('/auth/me').set('Authorization', `Bearer ${token}`);
        expectProblem(res, 401);
      }
    });

    it('returns 401, not 403, for an unauthenticated call to a route with no declared roles', async () => {
      expectProblem(await request(http).get('/__test__/undeclared'), 401);
    });

    it('denies every role on routes with no declared roles (scenario "Endpoint with no declared roles")', async () => {
      for (const u of ['paolo.tan', 'rina.aquino', 'marco.bautista', 'ella.reyes', 'diane.yu']) {
        const res = await request(http).get('/__test__/undeclared').set('Authorization', `Bearer ${await tokenFor(app, u)}`);
        expectProblem(res, 403);
      }
    });

    it('serves public routes without a token (scenario "Public endpoint")', async () => {
      await request(http).get('/health').expect(200);
      await request(http).post('/auth/login').send({ username: 'diane.yu', password: DEMO_PASSWORD }).expect(200);
    });

    it('applies a role change to an existing token (scenario "Role change applies to an existing token")', async () => {
      await createTestUser('test.rolechange', 'COMPLIANCE');
      const token = await tokenFor(app, 'test.rolechange');
      await request(http).get('/applicants').set('Authorization', `Bearer ${token}`).expect(200);
      await ds.query(`UPDATE staff_user SET role = 'LOAN_OPERATIONS' WHERE username = 'test.rolechange'`);
      const res = await request(http).get('/applicants').set('Authorization', `Bearer ${token}`);
      expectProblem(res, 403);
      expect(res.body.detail).toBe('Your role (LOAN_OPERATIONS) is not permitted to perform this action.');
    });

    it('locks out a deactivated user (scenario "Deactivated user locked out")', async () => {
      await createTestUser('test.deactivated', 'LOAN_OFFICER');
      const token = await tokenFor(app, 'test.deactivated');
      await request(http).get('/auth/me').set('Authorization', `Bearer ${token}`).expect(200);
      await ds.query(`UPDATE staff_user SET is_active = false WHERE username = 'test.deactivated'`);
      expectProblem(await request(http).get('/auth/me').set('Authorization', `Bearer ${token}`), 401);
      const relogin = await request(http).post('/auth/login').send({ username: 'test.deactivated', password: DEMO_PASSWORD });
      expectProblem(relogin, 401);
      expect(relogin.body.detail).toBe('Invalid username or password');
    });
  });

  describe('GET /auth/me', () => {
    it('returns identity for a valid token (scenario "Identity returned for a valid token")', async () => {
      const res = await request(http).get('/auth/me').set('Authorization', `Bearer ${await tokenFor(app, 'marco.bautista')}`).expect(200);
      expect(res.body).toMatchObject({ username: 'marco.bautista', role: 'LOAN_OPERATIONS' });
    });

    it.each([
      ['paolo.tan', 'LOAN_OFFICER'],
      ['rina.aquino', 'APPROVER'],
      ['marco.bautista', 'LOAN_OPERATIONS'],
      ['ella.reyes', 'LOAN_OPS_SUPERVISOR'],
      ['diane.yu', 'COMPLIANCE'],
    ])('seeded %s has role %s (scenario "Seeded accounts exist with their roles")', async (username, role) => {
      const res = await request(http).get('/auth/me').set('Authorization', `Bearer ${await tokenFor(app, username)}`).expect(200);
      expect(res.body.role).toBe(role);
    });

    it('exposes approver authority as integer strings (scenario "Approver authority is exposed")', async () => {
      const res = await request(http).get('/auth/me').set('Authorization', `Bearer ${await tokenFor(app, 'rina.aquino')}`).expect(200);
      expect(res.body.authorityLimitCentavos).toBe('100000000');
      expect(res.body.approvableGrades).toEqual(['A', 'B', 'C']);
    });
  });
});
