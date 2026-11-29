import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApplicantsController } from './applicants/applicants.controller';
import { AuthModule } from './auth/auth.module';
import { ApplicationsModule } from './applications/applications.module';
import { BookingModule } from './booking/booking.module';
import { CaseTransactionsModule } from './common/case-transactions';
import { ClockModule } from './common/clock';
import { validateEnv } from './config/env';
import { dataSourceOptions } from './database/data-source';
import { Applicant, LoanProduct } from './database/entities';
import { HealthController } from './health/health.controller';
import { ProductsController } from './products/products.controller';
import { ReviewModule } from './review/review.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => dataSourceOptions(config.getOrThrow<string>('DATABASE_URL')),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [{ name: 'login', ttl: 60_000, limit: config.getOrThrow<number>('LOGIN_RATE_LIMIT') }],
        errorMessage: 'Too many sign-in attempts. Wait a minute and try again.',
      }),
    }),
    TypeOrmModule.forFeature([LoanProduct, Applicant]),
    AuthModule,
    ClockModule,
    CaseTransactionsModule,
    ApplicationsModule,
    ReviewModule,
    BookingModule,
  ],
  controllers: [HealthController, ProductsController, ApplicantsController],
})
export class AppModule {}
