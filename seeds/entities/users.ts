import * as argon2 from 'argon2';
import { ChargeBee } from 'chargebee-typescript';

const chargebee = new ChargeBee();
chargebee.configure({
  site: process.env.CHARGEBEE_SITE,
  api_key: process.env.CHARGEBEE_API_KEY,
});

export default async function makeUser(
  countryId: string,
  customer: any,
  card: any,
): Promise<any> {
  return {
    first_name: 'John',
    last_name: 'Smith',
    email: 'johnsmith@gmail.com',
    kisi_id: 123,
    chargebee_id: customer.id,
    phone: '+61123123123',
    password: await argon2.hash('Testing123!'),
    status: 'active',
    birth_date: new Date('1995-01-01'),
    marketing_email: false,
    marketing_sms: false,
    card_type: card.card_type,
    masked_card_number: card.masked_number,
    card_exp_month: 10,
    card_exp_year: 29,
    regular_credits: 5,
    country_id: countryId,
    billing_address: '123, Test Street, Test City, Testopia',
  };
}
