import { IsOptional, IsString, ValidateIf } from 'class-validator';

export class UpdateCalendarEventDto {
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  calendar_event_id?: string | null;
}
