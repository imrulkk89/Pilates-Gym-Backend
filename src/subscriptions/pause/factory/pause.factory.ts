import { Injectable } from '@nestjs/common';
import { PauseType } from 'src/subscriptions/types/pauseType';
import { PauseManager } from '../interfaces';

@Injectable()
export default class PauseFactory {
  private managers: Map<string, PauseManager> = new Map();
  constructor() {}

  //Method to register manager dynamically
  setManager(pauseType: PauseType, manager: PauseManager) {
    this.managers.set(pauseType, manager);
  }

  // Method to select manager dynamically
  getManager(pauseType: PauseType): PauseManager {
    const manager = this.managers.get(pauseType);
    if (!manager) {
      throw new Error(`No handler found for pause type: ${pauseType}`);
    }
    return manager;
  }
}
