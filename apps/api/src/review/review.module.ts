import { Module } from '@nestjs/common';
import { SimulatorsModule } from '../simulators/simulators.module';
import { ReviewController } from './review.controller';
import { ReviewService } from './review.service';

@Module({
  imports: [SimulatorsModule],
  controllers: [ReviewController],
  providers: [ReviewService],
})
export class ReviewModule {}
