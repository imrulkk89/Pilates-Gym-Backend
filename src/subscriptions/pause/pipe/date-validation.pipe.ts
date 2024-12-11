import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { format, isBefore } from 'date-fns';
import { HelperService } from 'src/helpers/helper.service';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { PauseType } from 'src/subscriptions/types/pauseType';

@Injectable()
export class DateValidationPipe implements PipeTransform {
  constructor(private readonly helperService: HelperService) {}

  async transform(value: PauseSubscriptionDto) {
    // Copy value to avoid mutating the function param
    let transformedValue = { ...value };

    if (transformedValue.pause_type === PauseType.INSTANT) {
      const newPauseDate = await this.helperService.getCurrentDate();

      transformedValue = {
        ...transformedValue,
        pause_date: format(newPauseDate, 'yyyy-MM-dd'),
      };
    }

    // Check pause date against resume date after transforming it for time machine
    // Otherwise, this will throw, since pauseDate is new Date()
    const pauseDate: Date = new Date(transformedValue.pause_date);
    const resumeDate: Date = new Date(transformedValue.resume_date);

    if (isBefore(resumeDate, pauseDate)) {
      throw new BadRequestException('Resume date must be after start date');
    }

    return transformedValue;
  }
}
