import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';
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

  @CatchWithSentry(
    'HelperService.getPriceIdFromUserPlanSet',
    {
      rethrowError: false,
      httpExceptionMessage: 'Failed to get price id for the item',
      httpStatusCode: HttpStatus.BAD_REQUEST,
    },
  )
  public async getPriceIdFromUserPlanSet(
    userId: string,
    itemStr: string,
    periodUnit?: string,
  ): Promise<string | null> {
    // Optimized query: Fetch only the user's subscription with studio's plan_set_id
    // Then query PlanSetPrice directly with the plan_set_id
    const subscription = await this.prismaService.subscription.findUnique({
      where: { user_id: userId },
      select: {
        studio: {
          select: {
            plan_set_id: true,
          },
        },
      },
    });

    if (!subscription?.studio?.plan_set_id) {
      throw new Error(`No plan set found for user '${userId}'.`);
    }

    const planSetPrices = await this.prismaService.planSetPrice.findMany({
      where: {
        plan_set_id: subscription.studio.plan_set_id,
        price: {
          item: itemStr,
          ...(periodUnit && { period_unit: periodUnit }),
        },
      },
      select: {
        price: {
          select: {
            price_id: true,
          },
        },
      },
    });

    if (!planSetPrices || planSetPrices.length === 0) {
      throw new Error(`No price ID found for item '${itemStr}' for this user.`);
    }

    return planSetPrices[0].price.price_id;
  }
}
