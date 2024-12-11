import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChargebeeService } from 'src/chargebee/chargebee.service';

@Injectable()
export class HelperService {
  private isTimeMachineEnabled: boolean = false;
  private isProd: boolean = true;

  constructor(
    private readonly chargebeeService: ChargebeeService,
    private readonly configService: ConfigService,
  ) {
    this.init();
  }

  private async init() {
    this.isProd =
      (await this.configService.get('CURRENT_ENV', 'production')) ===
      'production';

    const timeMachine = await this.chargebeeService.getCurrentTimeMachine();

    if (timeMachine.time_travel_status !== 'not_enabled') {
      this.isTimeMachineEnabled = true;
    }
  }

  public async getCurrentDate() {
    if (this.isProd || !this.isTimeMachineEnabled) return new Date();

    const { time_machine: timeMachine } =
      await this.chargebeeService.getCurrentTimeMachine();

    if (timeMachine.time_travel_status === 'succeeded') {
      const timeMachineTime = timeMachine.destination_time * 1000;

      return new Date(timeMachineTime);
    }

    return new Date();
  }
}
