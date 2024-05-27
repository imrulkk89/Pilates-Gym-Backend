import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { catchError, firstValueFrom } from 'rxjs';
import { AxiosError } from 'axios';

@Injectable()
export class KisiService {
  private kisiEndpoint: string;
  private apiKey: string;
  constructor(
    configService: ConfigService,
    private readonly httpService: HttpService,
  ) {
    this.kisiEndpoint = configService.get<string>('KISI_API_ENDPOINT');
    this.apiKey = configService.get<string>('KISI_API_KEY');
  }

  async request(
    endpoint: string = '',
    { method = 'GET', body = null }: { method?: string; body?: any } = {},
  ): Promise<any> {
    const options: any = {
      method,
      url: `${this.kisiEndpoint}/${endpoint}`,
      headers: {
        Authorization: `KISI-LOGIN ${this.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
    };

    if (body) options.data = body;

    const { data } = await firstValueFrom(
      this.httpService.request(options).pipe(
        catchError((error: AxiosError) => {
          const fullError: any = new Error('Request to Kisi Failed.');

          fullError.original = error;
          fullError.data = error.response.data;
          throw fullError;
        }),
      ),
    );
    return data;
  }

  async createMember(email: string, name: string): Promise<any> {
    const kisiMember = await this.request('members', {
      method: 'POST',
      body: {
        member: { email, name },
      },
    });

    return kisiMember;
  }
}
