import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigModule } from '@nestjs/config';
import { SurveryModule } from './survery/survery.module';
import { StudioModule } from './studio/studio.module';
import { ChargebeeModule } from './chargebee/chargebee.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [ 
    ConfigModule.forRoot({ isGlobal: true}), 
    SurveryModule, 
    StudioModule, 
    ChargebeeModule, 
    AuthModule, 
    UsersModule 
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
