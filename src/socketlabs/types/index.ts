import { User } from '@prisma/client';
import { UserWithCountry } from 'src/users/types';

export interface SocketlabsEmailTemplate {
  subject?: string;
  templateId: {
    AU: number;
    US: number;
    NZ: number;
  };
  fromEmail?: string;
  fromName?: string;
  bcc?: string;
}

export type SocketLabsMethod = (
  user: User | UserWithCountry,
  args?: Record<string, any>,
) => Promise<any>;

export interface CountrySpecificFields {
  commonMergeFields?: Record<string, any>;
  replyTo?: string;
  templateId?: number;
}
