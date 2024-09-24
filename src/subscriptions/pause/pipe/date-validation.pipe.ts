import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { isBefore } from 'date-fns';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';

@Injectable()
export class DateValidationPipe implements PipeTransform {
  transform(value: PauseSubscriptionDto) {
    const pauseDate: Date = value.pause_date
      ? new Date(value.pause_date)
      : new Date();
    const resumeDate: Date = new Date(value.resume_date);

    if (isBefore(resumeDate, pauseDate)) {
      throw new BadRequestException('Resume date must be after start date');
    }
    return value;
  }
}
