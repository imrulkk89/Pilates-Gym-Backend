import { Address } from 'src/chargebee/types';

type StudioLocation = {
  address_1?: string | null;
  city?: string | null;
  postal_code?: string | null;
  country?: {
    country_code?: string | null;
    require_billing_address?: boolean;
  } | null;
  state?: { name?: string | null } | null;
};

type SelectShippingAddressInput = {
  dtoShippingAddress?: Address;
  studio?: StudioLocation | null;
};

type SelectShippingAddressResult = {
  shippingAddress?: Address;
  hasValidShippingAddress: boolean;
};

function isValidTaxExclusiveAddress(address: Address): boolean {
  return !!(address.zip && address.country && address.state);
}

function isValidTaxInclusiveAddress(address: Address): boolean {
  return !!address.country;
}

function isValidDtoShipping(
  dtoShipping: Address,
  requireBillingAddress: boolean,
): boolean {
  return requireBillingAddress
    ? isValidTaxExclusiveAddress(dtoShipping)
    : isValidTaxInclusiveAddress(dtoShipping);
}

function isValidStudioShipping(
  studio: StudioLocation,
  requireBillingAddress: boolean,
): boolean {
  return requireBillingAddress
    ? !!(
        studio.postal_code &&
        studio.country?.country_code &&
        studio.state?.name
      )
    : !!studio.country?.country_code;
}

export function formatStudioShippingAddressForChargebee(
  studio: StudioLocation,
): Address {
  return {
    line1: studio.address_1 ?? undefined,
    city: studio.city ?? undefined,
    state: studio.state?.name ?? undefined,
    zip: studio.postal_code ?? undefined,
    country: studio.country?.country_code ?? undefined,
  };
}

export function selectShippingAddress({
  dtoShippingAddress: dtoShipping,
  studio,
}: SelectShippingAddressInput): SelectShippingAddressResult {
  const requireBillingAddress =
    studio?.country?.require_billing_address ?? false;
  if (dtoShipping) {
    const isValid = isValidDtoShipping(dtoShipping, requireBillingAddress);

    if (isValid) {
      return { shippingAddress: dtoShipping, hasValidShippingAddress: true };
    }
  }

  if (!studio) {
    return { shippingAddress: null, hasValidShippingAddress: false };
  }

  const studioHasValidShipping = isValidStudioShipping(
    studio,
    requireBillingAddress,
  );

  if (!studioHasValidShipping) {
    return { shippingAddress: null, hasValidShippingAddress: false };
  }

  const shippingAddress = formatStudioShippingAddressForChargebee(studio);

  return { shippingAddress, hasValidShippingAddress: true };
}
