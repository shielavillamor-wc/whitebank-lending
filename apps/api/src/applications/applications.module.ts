import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DecisionRecord } from '../database/entities';
import { SimulatorsModule } from '../simulators/simulators.module';
import { ApplicationsController } from './applications.controller';
import { ApplicationsService } from './applications.service';
import { DecisionRecordsController } from './decision-records.controller';
import { decisionEngineProvider, DecisionService } from './decision.service';

@Module({
  imports: [TypeOrmModule.forFeature([DecisionRecord]), SimulatorsModule],
  controllers: [ApplicationsController, DecisionRecordsController],
  providers: [ApplicationsService, DecisionService, decisionEngineProvider],
})
export class ApplicationsModule {}
