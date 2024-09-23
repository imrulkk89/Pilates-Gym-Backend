import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';

@Injectable()
export class DateValidationPipe implements PipeTransform {
  transform(value: PauseSubscriptionDto) {
    if (new Date(value.resume_date) < new Date(value.pause_date)) {
      throw new BadRequestException('Resume date must be after start date');
    }
    return value;
  }
}
