import { Country } from '@prisma/client';
import { RegionalUrls } from 'src/country/types';

export const getCommonMergeFields = (country: Country) => {
  // Common fields are contact_link, faq_link, terms_link, cms_link
  // They are all in the users country.regional_urls
  const regionalUrls = country.regional_urls as RegionalUrls;

  return {
    contact_link: regionalUrls?.contact_url ?? '',
    faq_link: regionalUrls?.faq_url ?? '',
    terms_link: country.terms_url, // TODO: Change this to regional_urls when available
    cms_link: regionalUrls?.cms_url ?? '',
  };
};
