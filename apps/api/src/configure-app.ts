import { INestApplication } from '@nestjs/common';
import { createValidationPipe, ProblemDetailsFilter } from './common/problem-details';

/** Shared app wiring used by main.ts and e2e tests, so tests exercise the real pipeline. */
export function configureApp(app: INestApplication): INestApplication {
  app.enableCors({ origin: process.env.CORS_ORIGIN?.split(',') ?? true });
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new ProblemDetailsFilter());
  return app;
}
