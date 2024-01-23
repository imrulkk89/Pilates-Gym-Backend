import { Injectable } from '@nestjs/common';

@Injectable()
export class AppService {
  getHello(): string {
    return 'Hello form Pronto Pilates Staging. How is the day?';
  }
}
