import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { TimeMachineStatus } from 'src/common/types';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class HelperService {
  private static isTimeMachineEnabled: boolean = false;
  private isProd: boolean = true;

  constructor(
    private readonly chargebeeService: ChargebeeService,
    private readonly configService: ConfigService,
    private readonly prismaService: PrismaService,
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

  public async getSingeChargePriceId(
    userId: string,
    itemStr: string,
  ): Promise<string | null> {
    const result = await this.prismaService.user.findFirst({
      where: { id: userId },
      include: {
        subscription: {
          include: {
            studio: {
              include: {
                plan_set: {
                  include: {
                    plan_set_prices: {
                      where: {
                        price: { item: itemStr },
                      },
                      include: { price: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    return (
      result?.subscription?.studio?.plan_set?.plan_set_prices?.[0]?.price
        ?.price_id || null
    );
  }
}
