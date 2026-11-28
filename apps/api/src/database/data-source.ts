import { DataSource, DataSourceOptions } from 'typeorm';
import { ENTITIES } from './entities';
import { MIGRATIONS } from './migrations';

export function dataSourceOptions(url: string): DataSourceOptions {
  return {
    type: 'postgres',
    url,
    entities: ENTITIES,
    migrations: MIGRATIONS,
    synchronize: false,
    migrationsRun: false,
  };
}

export function createDataSource(url = process.env.DATABASE_URL ?? ''): DataSource {
  if (!url) throw new Error('DATABASE_URL is required');
  return new DataSource(dataSourceOptions(url));
}
