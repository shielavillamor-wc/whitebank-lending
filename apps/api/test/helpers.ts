import { INestApplication } from '@nestjs/common';
import request from 'supertest';

export const DEMO_PASSWORD = 'whitebank-demo';

export async function tokenFor(app: INestApplication, username: string): Promise<string> {
  const res = await request(app.getHttpServer()).post('/auth/login').send({ username, password: DEMO_PASSWORD }).expect(200);
  return res.body.accessToken as string;
}

export function expectProblem(res: request.Response, status: number) {
  expect(res.status).toBe(status);
  expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  expect(res.body.status).toBe(status);
}
