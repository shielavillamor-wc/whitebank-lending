import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getRepositoryToken, TypeOrmModule } from '@nestjs/typeorm';
import { AML_SCREENING, CREDIT_BUREAU, STATEMENT_ANALYSIS } from '@whitebank/contracts';
import { Repository } from 'typeorm';
import { Applicant } from '../database/entities';
import { SimAml } from './sim-aml';
import { SimBureau } from './sim-bureau';
import { SimStatements } from './sim-statements';
import { SimulatorControl } from './simulator-control.service';
import { SimulatorsController } from './simulators.controller';

/** Binds the provider ports to SIMULATED adapters. A real adapter would replace these bindings only. */
@Module({
  imports: [TypeOrmModule.forFeature([Applicant])],
  controllers: [SimulatorsController],
  providers: [
    SimulatorControl,
    {
      provide: CREDIT_BUREAU,
      inject: [getRepositoryToken(Applicant), SimulatorControl, ConfigService],
      useFactory: (repo: Repository<Applicant>, control: SimulatorControl, config: ConfigService) =>
        new SimBureau(repo, control, config.getOrThrow<number>('PROVIDER_TIMEOUT_MS')),
    },
    {
      provide: AML_SCREENING,
      inject: [getRepositoryToken(Applicant), SimulatorControl, ConfigService],
      useFactory: (repo: Repository<Applicant>, control: SimulatorControl, config: ConfigService) =>
        new SimAml(repo, control, config.getOrThrow<number>('PROVIDER_TIMEOUT_MS')),
    },
    {
      provide: STATEMENT_ANALYSIS,
      inject: [getRepositoryToken(Applicant), SimulatorControl, ConfigService],
      useFactory: (repo: Repository<Applicant>, control: SimulatorControl, config: ConfigService) =>
        new SimStatements(repo, control, config.getOrThrow<number>('PROVIDER_TIMEOUT_MS')),
    },
  ],
  exports: [CREDIT_BUREAU, AML_SCREENING, STATEMENT_ANALYSIS, SimulatorControl],
})
export class SimulatorsModule {}
