import { WeekDay } from '@prisma/client';
import {
  IsArray,
  IsDefined,
  IsEnum,
  IsObject,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export enum TimeOfDay {
  MORNING = 'MORNING',
  MID_DAY = 'MID_DAY',
  EVENING = 'EVENING',
}

export enum BookingDensity {
  HIGH = 'HIGH',
  LOW = 'LOW',
}

class PreferencesDto {
  @IsEnum(TimeOfDay, {
    message: 'Time of day must be one of: MORNING, MID_DAY, or EVENING',
  })
  time_of_day: TimeOfDay;

  @IsEnum(BookingDensity, {
    message: 'Booking density must be either HIGH or LOW',
  })
  booking_density: BookingDensity;
}

export class UpsertUserPreferencesDto {
  @IsArray({ message: 'Preferred days must be an array' })
  @IsEnum(WeekDay, {
    each: true,
    message: 'Each preferred day must be a valid day of the week',
  })
  preferred_days: WeekDay[];

  @IsDefined({ message: 'Preferences field is required' })
  @IsObject({ message: 'Preferences must be an object' })
  @ValidateNested({ message: 'Preferences must be a valid object' })
  @Type(() => PreferencesDto)
  preferences: PreferencesDto;
}
