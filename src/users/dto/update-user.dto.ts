import { OmitType, PartialType } from '@nestjs/mapped-types';
import { CreateUserDto } from './create-user.dto';

export class UpdateUserDTO extends PartialType(
  OmitType(CreateUserDto, ['accept_terms_privacy'] as const),
) {}
