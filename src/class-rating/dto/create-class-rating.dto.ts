import { Transform } from 'class-transformer';
import {
  IsUUID,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  IsNotEmpty,
} from 'class-validator';

export enum RatingValue {
  ONE = 1,
  TWO,
  THREE,
  FOUR,
  FIVE,
}

export class CreateClassRatingDto {
  @IsEnum(RatingValue, { message: 'Rating must be a number from 1 to 5' })
  class_content_rating: RatingValue;

  @IsEnum(RatingValue, { message: 'Rating must be a number from 1 to 5' })
  studio_experience_rating: RatingValue;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Comment must be a string' })
  @IsNotEmpty({ message: 'Comment cannot be empty' }) 
  @MaxLength(1000, { message: 'Maximum 1000 characters are allowed for comment' })
  comment?: string;

  @IsUUID('4', { message: 'Invalid booking ID format' })
  booking_id: string;
}
