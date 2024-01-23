import { PartialType } from '@nestjs/mapped-types';
import { CreateSurveryDto } from './create-survery.dto';

export class UpdateSurveryDto extends PartialType(CreateSurveryDto) {}
