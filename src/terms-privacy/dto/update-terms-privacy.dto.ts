import { IsUrl } from 'class-validator';

export class TermsPrivacyDto {
  @IsUrl()
  terms_url: string;

  @IsUrl()
  privacy_url: string;
}
