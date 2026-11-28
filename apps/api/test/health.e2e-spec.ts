import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './app-factory';

describe('GET /health', () => {
  let app: INestApplication;
  beforeAll(async () => (app = await createTestApp()));
  afterAll(async () => app.close());

  it('is public: returns 200 without a token (scenario "Public endpoint")', async () => {
    await request(app.getHttpServer()).get('/health').expect(200, { status: 'ok' });
  });
});
