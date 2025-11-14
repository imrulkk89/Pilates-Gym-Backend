import { Module } from '@nestjs/common';
import { TermsPrivacyService } from './terms-privacy.service';
import { TermsPrivacyController } from './terms-privacy.controller';
import { PrismaModule } from 'src/prisma/prisma.module';

@Module({
  controllers: [TermsPrivacyController],
  providers: [TermsPrivacyService],
  imports: [PrismaModule]
})
export class TermsPrivacyModule {}
