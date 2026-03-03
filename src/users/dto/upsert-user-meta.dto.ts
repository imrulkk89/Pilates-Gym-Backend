import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDate,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';

export class UpsertUserMetaDto {
  @IsOptional()
  @IsBoolean({
    message: 'has_reformer_pilates_experience must be a boolean value',
  })
  has_reformer_pilates_experience?: boolean;

  @IsOptional()
  @IsInt({ message: 'fitness_level must be an integer' })
  @Min(1, { message: 'fitness_level must be between 1 and 5' })
  @Max(5, { message: 'fitness_level must be between 1 and 5' })
  fitness_level?: number;

  @IsOptional()
  @Type(() => Date)
  @IsDate({ message: 'onboarding_completed_at must be a valid date' })
  onboarding_completed_at?: Date;
}
