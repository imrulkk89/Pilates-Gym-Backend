import { Controller, Get, Param } from '@nestjs/common';
import { TermsPrivacyDto } from './dto/update-terms-privacy.dto';
import { TermsPrivacyService } from './terms-privacy.service';

@Controller('terms-privacy')
export class TermsPrivacyController {
  constructor(private readonly termsPrivacyService: TermsPrivacyService) {}

  @Get(':country_id')
  async findOne(@Param('country_id') country_id: string): Promise<TermsPrivacyDto> {
    return this.termsPrivacyService.findOne(country_id);
  }

}
