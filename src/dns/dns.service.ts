import { Injectable } from '@nestjs/common';
import * as dns from 'dns';

@Injectable()
export class DnsService {
  checkHostname(domain: string): Promise<boolean> {
    return new Promise((resolve) =>
      dns.resolve4(domain, this.handleDnsError.bind(this, resolve)),
    );
  }

  checkMx(domain: string): Promise<boolean> {
    return new Promise((resolve) =>
      dns.resolveMx(domain, this.handleDnsError.bind(this, resolve)),
    );
  }

  checkTXT(domain: string): Promise<boolean> {
    return new Promise((resolve) =>
      dns.resolveTxt(domain, this.handleDnsError.bind(this, resolve)),
    );
  }

  private handleDnsError(
    promiseResolve: any,
    err: NodeJS.ErrnoException | null,
  ) {
    if (err) return promiseResolve(false);
    return promiseResolve(true);
  }
}
