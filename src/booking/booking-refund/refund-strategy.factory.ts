import { Injectable, Inject, forwardRef } from '@nestjs/common';
import { RefundStrategy } from './refund-strategy.interface';
import { RegularClass } from './regular-class';
import { PurchasedClass } from './purchased-class';

@Injectable()
export class RefundStrategyFactory {
    constructor(
        @Inject(forwardRef(() => RegularClass)) private readonly regularClass: RegularClass,
        @Inject(forwardRef(() => PurchasedClass)) private readonly purchasedClass: PurchasedClass,        
    ) {}

    createStrategy(creditType: string): RefundStrategy {
        switch (creditType) {
            case 'REGULAR':
                return this.regularClass;
            case 'PURCHASED':
                return this.purchasedClass;
            default:
                throw new Error('Unknown credit type');
        }
    }
}