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

    return this.dns
      .checkDnsRecord(domain)
      .then((dnsResolved) => {
        if (!dnsResolved) {
          throw new UnprocessableEntityException('Email domain provided is invalid.');
        } else {
          return true;
        }      
      });
  }
}