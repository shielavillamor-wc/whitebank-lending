import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApplicantsController } from './applicants/applicants.controller';
import { AuthModule } from './auth/auth.module';
import { CLOCK, SystemClock } from './common/clock';
import { validateEnv } from './config/env';
import { dataSourceOptions } from './database/data-source';
import { Applicant, LoanProduct } from './database/entities';
import { HealthController } from './health/health.controller';
import { ProductsController } from './products/products.controller';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => dataSourceOptions(config.getOrThrow<string>('DATABASE_URL')),
    }),
    TypeOrmModule.forFeature([LoanProduct, Applicant]),
    AuthModule,
  ],
  controllers: [HealthController, ProductsController, ApplicantsController],
  providers: [{ provide: CLOCK, useClass: SystemClock }],
})
export class AppModule {}
