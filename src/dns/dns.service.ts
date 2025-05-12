import { Injectable } from '@nestjs/common';
import * as dns from 'dns';

@Injectable()
export class DnsService {
  checkHostname(domain: string): Promise<boolean> {
    return new Promise((resolve) => {
      dns.resolve4(domain, (err: NodeJS.ErrnoException | null) => {
        if (err) return resolve(false);
        return resolve(true);
      });
    });
  }

  checkMx(domain: string): Promise<boolean> {
    return new Promise((resolve) => {
      dns.resolveMx(domain, (err: NodeJS.ErrnoException | null) => {
        if (err) return resolve(false);
        return resolve(true);
      });
    });
  }

  checkTXT(domain: string): Promise<boolean> {
    return new Promise((resolve) => {
      dns.resolveTxt(domain, (err: NodeJS.ErrnoException | null) => {
        if (err) return resolve(false);
        return resolve(true);
      });
    });
  }
}
