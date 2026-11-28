import { ArgumentsHost, ForbiddenException, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ValidationError } from 'class-validator';
import { flattenValidationErrors, ProblemDetailsFilter, ValidationFailedException } from './problem-details';

function run(exception: unknown) {
  const res: any = { statusCode: 0, contentType: '', body: '' };
  res.status = (s: number) => ((res.statusCode = s), res);
  res.type = (t: string) => ((res.contentType = t), res);
  res.send = (b: string) => ((res.body = JSON.parse(b)), res);
  const host = {
    switchToHttp: () => ({ getRequest: () => ({ originalUrl: '/x' }), getResponse: () => res }),
  } as unknown as ArgumentsHost;
  new ProblemDetailsFilter().catch(exception, host);
  return res;
}

describe('ProblemDetailsFilter', () => {
  beforeAll(() => jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined));

  it('maps validation failures to 400 with errors[]', () => {
    const r = run(new ValidationFailedException([{ field: 'password', message: 'password should not be empty' }]));
    expect(r.statusCode).toBe(400);
    expect(r.contentType).toBe('application/problem+json');
    expect(r.body).toMatchObject({ status: 400, instance: '/x', errors: [{ field: 'password' }] });
    expect(r.body.type).toMatch(/validation-error$/);
  });

  it.each([
    [new UnauthorizedException('Invalid username or password'), 401, 'Invalid username or password'],
    [new ForbiddenException('nope'), 403, 'nope'],
    [new NotFoundException('Loan product XX not found'), 404, 'Loan product XX not found'],
  ])('maps %p to its status and detail', (e, status, detail) => {
    const r = run(e);
    expect(r.statusCode).toBe(status);
    expect(r.body).toMatchObject({ status, detail, title: expect.any(String), type: expect.any(String) });
  });

  it('maps body-parser client errors to their own 4xx status', () => {
    const tooLarge = Object.assign(new Error('request entity too large'), { status: 413, expose: true, type: 'entity.too.large' });
    const res = run(tooLarge);
    expect(res.statusCode).toBe(413);
    expect(res.body).toMatchObject({ status: 413, title: 'Payload too large', detail: 'Request body is too large.' });
  });

  it('uses the standard reason phrase as title for unmapped statuses', () => {
    const { HttpException } = jest.requireActual('@nestjs/common');
    expect(run(new HttpException('Method not allowed here', 405)).body).toMatchObject({ status: 405, title: 'Method Not Allowed' });
  });

  it('hides internals of unexpected errors', () => {
    const r = run(new Error('relation "secret_table" does not exist at SELECT * FROM secret_table'));
    expect(r.statusCode).toBe(500);
    expect(JSON.stringify(r.body)).not.toMatch(/secret_table|SELECT|at /);
  });

  it('flattens nested validation errors with dotted paths', () => {
    const child = Object.assign(new ValidationError(), { property: 'city', constraints: { isString: 'city must be a string' } });
    const parent = Object.assign(new ValidationError(), { property: 'address', children: [child] });
    expect(flattenValidationErrors([parent])).toEqual([{ field: 'address.city', message: 'city must be a string' }]);
  });

  it('reports a repeated field message once', () => {
    const e = Object.assign(new ValidationError(), { property: 'rationale', constraints: { isString: 'Write more.', minLength: 'Write more.', maxLength: 'Too long.' } });
    expect(flattenValidationErrors([e])).toEqual([
      { field: 'rationale', message: 'Write more.' },
      { field: 'rationale', message: 'Too long.' },
    ]);
  });
});
