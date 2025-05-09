import { Injectable, UnprocessableEntityException } from '@nestjs/common';

import {
  registerDecorator,
  ValidationOptions,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

import { DnsService } from 'src/dns/dns.service';

export function isEmailDomainValid(validationOptions?: ValidationOptions) {
  return function (object: any, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: EmailDomainValidator,
    });
  };
}

@ValidatorConstraint({ name: 'email', async: true })
@Injectable()
export class EmailDomainValidator implements ValidatorConstraintInterface {
  constructor(private readonly dns: DnsService) {}

  async validate(value: string): Promise<boolean> {
    const [, domain] = value.split('@');

    try {
      const mxRecords = await this.dns.checkMx(domain);
      if (mxRecords) return true;

      const txtRecords = await this.dns.checkTXT(domain);
      if (txtRecords) return true;

      const hostname = await this.dns.checkHostname(domain);
      if (hostname) return true;

      // If all checks fail, return false
      throw new UnprocessableEntityException(
        'Email domain provided is invalid.',
      );
    } catch (error) {
      throw new UnprocessableEntityException(
        'Email domain provided is invalid.',
      );
    }
  }
}
