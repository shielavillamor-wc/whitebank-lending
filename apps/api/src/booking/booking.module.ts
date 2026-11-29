import { Module } from '@nestjs/common';
import { SimulatorsModule } from '../simulators/simulators.module';
import { BookingController } from './booking.controller';
import { BookingService } from './booking.service';

@Module({
  imports: [SimulatorsModule],
  controllers: [BookingController],
  providers: [BookingService],
})
export class BookingModule {}
