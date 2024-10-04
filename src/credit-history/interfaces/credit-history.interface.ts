import {
  CreditHistory,
  CreditStatus,
  NonExpiryCreditStatus,
} from '../types/index';

export interface CreditRepository {
  creditStatus(
    userId: string,
    period: 'current' | 'next',
  ): Promise<CreditStatus>;

  creditHistory(
    userId: string,
    period: 'current' | 'next',
    endDate: string,
    startDate?: string,
  ): Promise<CreditHistory[]>;

  nonExpiringCreditStatus(userId: string): Promise<NonExpiryCreditStatus>;

  nonExpiringCreditHistory(userId: string): Promise<CreditHistory[]>;
}
