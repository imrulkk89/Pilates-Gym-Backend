import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from 'src/prisma/prisma.module';
import { VerkadaModule } from 'src/verkada/verkada.module';
import { DoorAccessProviderFactory } from './factory/door-access-provider.factory';
import { DoorAccessService } from './door-access.service';
import { DoorAccessController } from './door-access.controller';
import { VerkadaProvider } from './providers/verkada.provider';
// Future providers can be imported here:
// import { KisiProvider } from './providers/kisi.provider';

@Module({
  imports: [HttpModule, ConfigModule, PrismaModule, VerkadaModule],
  controllers: [DoorAccessController],
  providers: [
    // Provider implementations
    VerkadaProvider,
    // Future providers:
    // KisiProvider,

    // Factory and service
    DoorAccessProviderFactory,
    DoorAccessService,
  ],
  exports: [
    DoorAccessService,
    DoorAccessProviderFactory, // Export factory for advanced use cases
  ],
})
export class DoorAccessModule {}
