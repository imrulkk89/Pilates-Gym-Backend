import { PartialType } from '@nestjs/mapped-types';
import { CreateCreditHistoryDto } from './create-credit-history.dto';

export class UpdateCreditHistoryDto extends PartialType(
  CreateCreditHistoryDto,
) {}
