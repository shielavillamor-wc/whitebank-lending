import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createValidationPipe, ProblemDetailsFilter } from './common/problem-details';

/** Shared app wiring used by main.ts and e2e tests, so tests exercise the real pipeline. */
export function configureApp(app: INestApplication): INestApplication {
  const trustProxy = app.get(ConfigService).get<string | number>('TRUST_PROXY');
  if (trustProxy !== undefined) app.getHttpAdapter().getInstance().set('trust proxy', trustProxy);
  app.enableCors({ origin: app.get(ConfigService).getOrThrow<string[]>('CORS_ORIGINS') });
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new ProblemDetailsFilter());
  return app;
}
