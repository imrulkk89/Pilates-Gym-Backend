import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { TermsPrivacyDto } from './dto/update-terms-privacy.dto';

@Injectable()
export class TermsPrivacyService {

  constructor(private readonly prismaService: PrismaService){}

  async findOne(country_id: string): Promise<TermsPrivacyDto> {
    const countryDetails = await this.prismaService.country.findUnique({
      where: {
        id: country_id,
      },
    });

    if (!countryDetails) {
      throw new NotFoundException('Country not found');
    }

    return {
      terms_url: countryDetails.terms_url ?? '',
      privacy_url: countryDetails.privacy_url ?? '',
    };
  }
}
