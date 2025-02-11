import { SubscriptionDetails } from './subscription';
import { PauseContext } from '../pause/handler/context/pause-context';

export enum PauseType {
  INSTANT = 'INSTANT',
  SCHEDULED = 'SCHEDULED',
}

export interface PauseActionStrategy {
  activate(context: PauseContext): Promise<SubscriptionDetails>;

  manualEndPause(context: PauseContext): Promise<SubscriptionDetails>;
}
