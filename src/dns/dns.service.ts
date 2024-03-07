import { Injectable } from '@nestjs/common';
import * as dns from 'dns';

@Injectable()
export class DnsService {
  checkDnsRecord(
    domain: string,
  ): Promise<boolean> {
    return new Promise((resolve) => {
      dns.resolve4(domain, (err: NodeJS.ErrnoException | null, addresses: string[]) => {
        if (err) {
          // DNS resolution failed or record not found
          resolve(false);
        } else {
          // DNS resolution successful, record found
          resolve(true);
        }
      });
    });
  }
}
