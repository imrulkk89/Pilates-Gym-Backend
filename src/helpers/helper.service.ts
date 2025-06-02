import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { TimeMachineStatus } from 'src/common/types';

@Injectable()
export class HelperService {
  private static isTimeMachineEnabled: boolean = false;
  private isProd: boolean = true;

  constructor(
    private readonly chargebeeService: ChargebeeService,
    private readonly configService: ConfigService,
  ) {
    this.init();
  }

  private async init(): Promise<void> {
    this.isProd =
      (await this.configService.get('CURRENT_ENV', 'production')) ===
      'production';

    this.checkTimeMachine();
  }

  async checkTimeMachine(): Promise<void> {
    const { time_machine: timeMachine } =
      await this.chargebeeService.getCurrentTimeMachine();

    if (timeMachine.time_travel_status !== TimeMachineStatus.NOT_ENABLED) {
      HelperService.isTimeMachineEnabled = true;
    }
  }

  public async getCurrentDate() {
    if (this.isProd || !HelperService.isTimeMachineEnabled) return new Date();

    const { time_machine: timeMachine } =
      await this.chargebeeService.getCurrentTimeMachine();

    if (timeMachine.time_travel_status === TimeMachineStatus.SUCCEEDED) {
      const timeMachineTime = timeMachine.destination_time * 1000;

      return new Date(timeMachineTime);
    }

    return new Date();
  }

  public toTitleCase = (word: string) => {
    return word.charAt(0).toUpperCase() + word.substring(1).toLowerCase();
  };
}
