import { HomeStudio } from '@prisma/client';

export function getAddressString(
  studio: HomeStudio & { state: { name: string } },
) {
  let address = '';

  if (studio.address_1) {
    address += `${studio.address_1}, `;
  }
  if (studio.address_2) {
    address += `${studio.address_2}, `;
  }
  address += `${studio.state.name}`;
  if (studio.postal_code) {
    address += `, ${studio.postal_code}`;
  }

  return address;
}
