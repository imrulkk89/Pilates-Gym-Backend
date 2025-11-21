import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { DoorAccessProvider } from '../interfaces/door-access-provider.interface';
import { VerkadaProvider } from '../providers/verkada.provider';
import { DoorAccessProviderType } from '@prisma/client';

/**
 * Simple factory that returns the correct provider instance based on country code or provider type.
 */
@Injectable()
export class DoorAccessProviderFactory {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly verkadaProvider: VerkadaProvider,
    // Future providers can be injected here:
    // private readonly kisiProvider: KisiProvider,
  ) {}

  /**
   * Gets a provider instance by country code.
   * Looks up the provider type from the database for the given country.
   *
   * @param countryCode - ISO country code (e.g., 'SG', 'US', 'AU')
   * @returns The provider instance for the country
   * @throws Error if no provider is configured for the country
   */
  async getProviderByCountry(countryCode: string): Promise<DoorAccessProvider> {
    const doorAccessProvider =
      await this.prismaService.doorAccessProvider.findFirst({
        where: {
          country: {
            country_code: countryCode.toUpperCase(),
          },
        },
      });

    if (!doorAccessProvider) {
      throw new Error(
        `No door access provider configured for country: ${countryCode}`,
      );
    }

    return this.getProviderByType(doorAccessProvider.name);
  }

  /**
   * Gets a provider instance by provider type.
   *
   * @param providerType - The type of provider (e.g., DoorAccessProviderType.VERKADA)
   * @returns The provider instance
   * @throws Error if the provider type is not registered
   */
  getProviderByType(providerType: DoorAccessProviderType): DoorAccessProvider {
    if (providerType === DoorAccessProviderType.VERKADA) {
      return this.verkadaProvider;
    }

    // Future providers:
    // if (providerType === DoorAccessProviderType.KISI) {
    //   return this.kisiProvider;
    // }

    throw new Error(
      `Door access provider type '${providerType}' is not registered`,
    );
  }
}
