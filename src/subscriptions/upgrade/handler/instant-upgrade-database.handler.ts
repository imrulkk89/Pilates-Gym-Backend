import { Injectable } from '@nestjs/common';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { UpgradeContext } from './context/upgrade-context';

@Injectable()
export class InstantUpgradeDatabaseHandler extends BaseChainHandler<UpgradeContext> {
  constructor() {
    super();
  }
  async execute(context: UpgradeContext): Promise<UpgradeContext> {
    // Database logic here
    return context;
  }
}
