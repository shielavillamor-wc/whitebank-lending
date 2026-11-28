import { Body, Controller, Get, INestApplication, Post } from '@nestjs/common';
import { IsNotEmpty, IsString } from 'class-validator';
import request from 'supertest';
import { Public } from '../src/common/public.decorator';
import { createTestApp } from './app-factory';

class EchoDto {
  @IsString() @IsNotEmpty() name!: string;
}

@Controller('__test__/errors')
class ErrorTestController {
  @Public() @Get('boom')
  boom(): never {
    throw new Error('duplicate key value violates unique constraint "staff_user_username_key" SELECT * FROM staff_user');
  }
  @Public() @Post('echo')
  echo(@Body() dto: EchoDto) {
    return dto;
  }
}

describe('problem+json error contract (e2e)', () => {
  let app: INestApplication;
  beforeAll(async () => (app = await createTestApp([ErrorTestController])));
  afterAll(async () => app.close());

  it('validation errors return 400 problem+json with errors[] (scenario "Validation error body")', async () => {
    const res = await request(app.getHttpServer()).post('/__test__/errors/echo').send({ extra: 1 }).expect(400);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.body).toMatchObject({ status: 400, type: expect.any(String), title: expect.any(String), instance: '/__test__/errors/echo' });
    const fields = res.body.errors.map((e: { field: string }) => e.field);
    expect(fields).toEqual(expect.arrayContaining(['name', 'extra']));
  });

  it('malformed JSON returns 400 problem+json', async () => {
    const res = await request(app.getHttpServer())
      .post('/__test__/errors/echo').set('Content-Type', 'application/json').send('{"name":').expect(400);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  });

  it('unexpected errors return a generic 500 without internals (scenario "Errors never leak internals")', async () => {
    const res = await request(app.getHttpServer()).get('/__test__/errors/boom').expect(500);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.body.detail).toBe('An unexpected error occurred. Please try again.');
    expect(res.text).not.toMatch(/SELECT|staff_user|constraint|\.ts:\d+/);
  });

  it('unknown routes return 404 problem+json', async () => {
    const res = await request(app.getHttpServer()).get('/__test__/nope').expect(404);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  });
});
