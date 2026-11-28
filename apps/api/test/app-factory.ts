import { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { CLOCK } from '../src/common/clock';
import { configureApp } from '../src/configure-app';

/** e2e "today" is pinned so age assertions are stable (design D8). */
export const TEST_TODAY = '2026-11-28';

/**
 * Builds the real app. extraControllers adds test-only routes (throwing, no roles); overrides
 * replaces providers by token (for example a decision engine that throws).
 */
export async function createTestApp(
  extraControllers: Type<unknown>[] = [],
  overrides: Array<{ token: unknown; value: unknown }> = [],
): Promise<INestApplication> {
  let builder = Test.createTestingModule({ imports: [AppModule], controllers: extraControllers })
    .overrideProvider(CLOCK)
    .useValue({ today: () => TEST_TODAY });
  for (const o of overrides) builder = builder.overrideProvider(o.token).useValue(o.value);
  const moduleRef = await builder.compile();
  const app = configureApp(moduleRef.createNestApplication({ logger: ['fatal'] }));
  await app.init();
  return app;
}
