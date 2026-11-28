import { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { CLOCK } from '../src/common/clock';
import { configureApp } from '../src/configure-app';

/** e2e "today" is pinned so age assertions are stable (design D8). */
export const TEST_TODAY = '2026-11-28';

/** Builds the real app; extraControllers lets tests add test-only routes (throwing, no roles). */
export async function createTestApp(extraControllers: Type<unknown>[] = []): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule], controllers: extraControllers })
    .overrideProvider(CLOCK)
    .useValue({ today: () => TEST_TODAY })
    .compile();
  const app = configureApp(moduleRef.createNestApplication({ logger: ['fatal'] }));
  await app.init();
  return app;
}
