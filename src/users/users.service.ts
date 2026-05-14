import {
  BadGatewayException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DoorAccessProviderType,
  InviteFlowType,
  LegalDocumentType,
  ScheduledJobType,
  Subscription,
  User,
  UserClassPreferences,
  UserMeta,
} from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import * as argon2 from 'argon2';
import * as batchPromises from 'batch-promises';
import * as bcrypt from 'bcryptjs';
import {
  addDays,
  addMinutes,
  addMonths,
  endOfDay,
  isBefore,
  startOfDay,
  subDays,
} from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import * as fs from 'fs';
import { BookingService } from 'src/booking/booking.service';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';
import { RegionalUrls } from 'src/country/types';
import { DoorAccessService } from 'src/door-access/door-access.service';
import delay from 'src/helpers/delay';
import { HelperService } from 'src/helpers/helper.service';
import { InvoiceService } from 'src/invoice/invoice.service';
import { withRegionalKisiGuard } from 'src/kisi/helpers/kisi-guard.helper';
import { KisiService } from 'src/kisi/kisi.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { PushToken } from 'src/push/types/push-token';
import { SchedulerService } from 'src/scheduler/scheduler.service';
import { AnalyticsService } from 'src/segment/analytics.service';
import { SocketlabsService } from 'src/socketlabs/socketlabs.service';
import { HomeStudioWithCountry } from 'src/studio/types';
import { FREE_TRIAL_DAYS } from 'src/subscriptions/constants';
import { addPeriodToDate } from 'src/subscriptions/helpers';
import { PauseService } from 'src/subscriptions/pause/pause.service';
import { SubscriptionsService } from 'src/subscriptions/subscriptions.service';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { CreateUserDto } from './dto/create-user.dto';
import { UpsertUserMetaDto } from './dto/upsert-user-meta.dto';
import { UpdateUserDTO } from './dto/update-user.dto';
import { UserTokenDto } from './dto/user-token.dto';
import { UpsertUserPreferencesDto } from './dto/upsert-user-preferences.dto';
import {
  UserInfoResponsePayload,
  UserWithBookingAndClass,
  UserWithSubscriptionCountry,
} from './types';

@Injectable()
export class UsersService {
  constructor(
    private prismaService: PrismaService,
    private readonly chargebeeService: ChargebeeService,
    private readonly subscriptionService: SubscriptionsService,
    private readonly bookingService: BookingService,
    private readonly pauseService: PauseService,
    private readonly kisiService: KisiService,
    private readonly doorAccessService: DoorAccessService,
    private readonly invoiceService: InvoiceService,
    private readonly schedulerService: SchedulerService,
    private readonly configService: ConfigService,
    private readonly socketLabsService: SocketlabsService,
    private readonly analyticsService: AnalyticsService,
    private readonly helperService: HelperService,
  ) {}

  async create(
    createUserDto: CreateUserDto,
  ): Promise<UserWithSubscriptionCountry> {
    try {
      let subscriptionStartDate = await this.helperService.getCurrentDate();

      const studio = await this.prismaService.homeStudio.findUnique({
        where: { id: createUserDto.studio_id },
        include: { capacity_settings: true, country: true, state: true },
      });

      if (
        studio.capacity_settings.is_pre_launch &&
        isBefore(subscriptionStartDate, studio.capacity_settings.launch_date)
      ) {
        subscriptionStartDate = studio.capacity_settings.launch_date;
      }

      const { customer, card: customerCard } =
        await this.chargebeeService.findOrCreateCustomer(createUserDto, {
          homeStudio: studio,
        });

      if (!customer)
        throw new BadGatewayException(
          'Can not create Customer in ChargeBee Account',
        );

      const customerId = customer.id;

      const priceIds = createUserDto.price_ids;
      const prices = await this.chargebeeService.getPricesFromPlanSet(
        studio.plan_set_id,
        priceIds,
      );

      const subscriptionItems = prices.map((studioPrice) =>
        this.chargebeeService.getItemPriceIdFromPlanSet(studioPrice),
      );

      const couponIds =
        createUserDto.coupon.length > 0 ? [createUserDto.coupon] : [];

      // Set subscription start dates as start of signup date
      const timezone = studio.timezone;

      const currentDateStudioTimeZone = toZonedTime(
        subscriptionStartDate,
        timezone,
      );
      const subStartDate = fromZonedTime(
        startOfDay(currentDateStudioTimeZone),
        timezone,
      );

      let freeTrialEndDate = 0;

      // Set free trial end date if user is free trial user based on inviter id
      if (createUserDto.inviter_id) {
        freeTrialEndDate =
          addDays(subStartDate, FREE_TRIAL_DAYS).getTime() / 1000;
      }

      const { subscription, invoice } =
        await this.chargebeeService.findOrCreateSubscription(
          customerId,
          subscriptionItems,
          couponIds,
          subStartDate,
          freeTrialEndDate,
          { homeStudio: studio },
        );

      const chargebeeInfo = await this.chargebeeService.findAll();

      const selectedPlan = chargebeeInfo.find(
        (item) =>
          item.price_id ===
          createUserDto?.price_ids.find((price) => !price.includes('Roaming')),
      );

      const isRoaming =
        selectedPlan.entitlements.includes('roaming') ||
        createUserDto?.price_ids.find((price) => price.includes('Roaming'));

      let allAccessType = null;

      if (isRoaming) {
        if (selectedPlan.entitlements.includes('roaming')) {
          allAccessType = 'included';
        } else {
          allAccessType = 'purchased';
        }
      }

      // Create user and subscription after doing so on chargebee
      const user = await this.prismaService.user.create({
        data: {
          first_name: createUserDto.first_name,
          last_name: createUserDto.last_name,
          email: createUserDto.email.toLowerCase(),
          chargebee_id: customerId,
          phone: createUserDto.phone,
          password: createUserDto.password,
          status: createUserDto.status,
          birth_date: new Date(createUserDto.birth_date),
          marketing_email: createUserDto.marketing_email,
          marketing_sms: createUserDto.marketing_sms,
          card_type: customerCard.card_type,
          masked_card_number: customerCard.masked_number,
          card_exp_month: customerCard.expiry_month,
          card_exp_year: customerCard.expiry_year,
          regular_credits: selectedPlan.total_class,
          country_id: createUserDto.country_id,
          billing_address: createUserDto.billing_address,
          address_line_1: createUserDto.address_line_1,
          address_line_2: createUserDto.address_line_2,
          town_suburb: createUserDto.town_suburb,
          state: createUserDto.state,
          postcode: createUserDto.postcode,
        },
        include: {
          country: {
            include: {
              door_access_provider: true,
            },
          },
        },
      });

      const subscriptionId = subscription.id;
      const billingPeriod = createUserDto.billing_period;
      const startDate = new Date(
        (subscription.current_term_start ??
          subscription.start_date ??
          subscription.trial_start) * 1000,
      );

      let termEndDate = subscription.current_term_end;

      // if creating a future subscription, subscription.current_term_end is undefined
      if (subscription.status === SubscriptionStatus.FUTURE) {
        termEndDate =
          addPeriodToDate(
            startDate,
            subscription.billing_period,
            subscription.billing_period_unit,
          ).getTime() / 1000;
      }

      // if creating a free trial subscription, subscription end date is free trial end date
      if (subscription.status === SubscriptionStatus.IN_TRIAL) {
        termEndDate = freeTrialEndDate;
      }

      let nextBillingDate = new Date(subscription.next_billing_at * 1000);
      let endDate = new Date(termEndDate * 1000);

      // Chargebee does not allow changing NBD of future subs
      if (subscription.status !== SubscriptionStatus.FUTURE) {
        const { next_billing_date, end_date } =
          await this.chargebeeService.adjustNextBillingDate(
            subscriptionId,
            nextBillingDate,
            endDate,
            timezone,
          );

        nextBillingDate = next_billing_date;

        // Adjust end date only if the subscription is not trial
        if (subscription.status !== SubscriptionStatus.IN_TRIAL) {
          endDate = end_date;
        }
      }

      // Credit dates are start and end of day
      const startDateStudioTimeZone = toZonedTime(startDate, timezone);
      const creditStartDate = fromZonedTime(
        startOfDay(startDateStudioTimeZone),
        timezone,
      );
      const baseEndDate =
        subscription.status === SubscriptionStatus.IN_TRIAL
          ? addDays(startDateStudioTimeZone, FREE_TRIAL_DAYS)
          : addMonths(startDateStudioTimeZone, 1);
      const creditEndDate = fromZonedTime(
        endOfDay(subDays(baseEndDate, 1)),
        timezone,
      );

      const newSubscription: Subscription =
        await this.subscriptionService.create(
          subscriptionId,
          subscription,
          billingPeriod,
          startDate,
          endDate,
          nextBillingDate,
          allAccessType,
          creditStartDate,
          creditEndDate,
          { ...createUserDto, id: user.id },
          user.country,
        );

      // Create subscription items records
      await this.subscriptionService.createSubscriptionItems(
        newSubscription.id,
        prices,
      );

      if (newSubscription.billing_period === 'year') {
        let executeAt: Date = newSubscription.credit_end_date;

        if (user.email.includes('prontotest.com')) {
          executeAt = addMinutes(new Date(), 10);
        }

        this.schedulerService.createOrUpdateSchedule(
          executeAt,
          ScheduledJobType.ANNUAL_SUBS_CREDIT_RENEW,
          true,
          {
            subscription_id: newSubscription.id,
          },
        );
      }

      if (createUserDto.inviter_id) {
        await this.createInvite(
          createUserDto.inviter_id,
          user.id,
          createUserDto.invite_flow_type,
        );
      }

      // Create invoice
      // Future subscription have no invoice, but Chargebee returns an empty object
      if (invoice?.id) {
        await this.invoiceService.createOrUpdate(invoice);
        for (const transaction of invoice.linked_payments) {
          await this.invoiceService.createOrUpdateTransaction(
            invoice,
            transaction,
          );
        }
      }

      // Create Kisi Member account after user + subscription are created
      // Only create if Kisi is the door access provider for the user's country
      try {
        await withRegionalKisiGuard(user, async (countryCode: string) => {
          // Find or create Kisi member
          const kisiMember = await this.kisiService.findOrCreateMember(
            createUserDto.email.toLowerCase(),
            `${createUserDto.first_name} ${createUserDto.last_name}`,
          );

          // Update user with Kisi ID
          await this.prismaService.user.update({
            where: { id: user.id },
            data: {
              kisi_id: kisiMember.id,
            },
          });

          // Assign Kisi Roles after user + subscription are created
          if (isRoaming) {
            await this.kisiService.updateRoles(kisiMember.id, countryCode, {
              allAccess: true,
            });
          } else {
            const studio = await this.prismaService.homeStudio.findUnique({
              where: { id: createUserDto.studio_id },
            });

            await this.kisiService.updateRoles(kisiMember.id, countryCode, {
              allAccess: false,
              group_id: parseInt(studio.kisi_group_id),
            });
          }

          // Re-instate Kisi access, in case user is signing up again
          // Disable Kisi access if a future member (re-instated on membership start)
          await this.kisiService.updateUserAccess(
            kisiMember.id,
            newSubscription.status !== SubscriptionStatus.FUTURE,
          );
        });
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName('Signup - Kisi error')
          .captureException(error);
      }

      // Provision user in door access system after signup + subscription (fire-and-forget)
      // The DoorAccessService automatically resolves the correct provider based on the user's country
      // This is non-blocking to improve signup response time - errors are logged but don't fail signup
      this.doorAccessService
        .provisionUser(user)
        .then((isUserDoorAccessProvisioned) => {
          if (!isUserDoorAccessProvisioned) {
            // No provider configured for this country, or provider doesn't handle this user
            // This is not necessarily an error - some countries may not have door access providers
            console.log(
              `No door access provider configured for user id - ${user.id} - in country - ${user.country?.name}`,
            );
          }
        })
        .catch((error) => {
          Sentry.withScope((scope) => {
            scope.setTransactionName('Signup - Door Access error');
            Sentry.captureException(error);
          });
          // Log error but don't fail signup - door access is important but not critical for account creation
          console.error(
            `Failed to provision door access for user id - ${user.id}:`,
            error,
          );
        });

      return await this.findUserById(user.id);
    } catch (error) {
      console.log(error);
      Sentry.captureException(error);
      throw error;
    }
  }

  /**
   * @deprecated Pending removal. Keep only for backfill/migration scripts.
   * Prefer a dedicated one-off script or Prisma seeder instead.
   */
  async syncChargebee(): Promise<any> {
    const myConsole = new console.Console(fs.createWriteStream('./output.txt'));

    try {
      // Track created users
      const createdUsersList = [];

      // Get Survey for creating subscriptions
      const survey = await this.prismaService.survey.findFirst({
        where: { option: 'other' },
      });

      // Get Studio for creating subscriptions
      const studio = await this.prismaService.homeStudio.findFirst();

      const country = await this.prismaService.country.findFirst({
        where: { name: 'Australia' },
      });
      // Get all chargebee users
      const allChargebeeUsers =
        await this.chargebeeService.getAllUsers(myConsole);

      await batchPromises(3, allChargebeeUsers, async (chargebeeUser: any) => {
        const existingUser = await this.prismaService.user.findUnique({
          where: { chargebee_id: chargebeeUser.customer.id },
        });

        if (!existingUser) {
          // Get chargebee sub
          const subscription =
            await this.chargebeeService.getSubscriptionForCustomer(
              chargebeeUser.customer.id,
            );

          if (!subscription) {
            myConsole.log('Missing subscription. Skipping...');
            return;
          }

          const priceId = subscription.subscription_items.find(
            (item: any) => item.item_price_id !== 'Roaming',
          );
          const plan = await this.chargebeeService.findByPriceVersionId(
            priceId?.item_price_id,
            priceId?.unit_price,
          );

          // Figure out roaming status
          const isRoaming =
            plan.entitlements.includes('roaming') ||
            subscription.subscription_items.find((item: any) =>
              item.item_price_id.includes('Roaming'),
            );

          let allAccessType = null;

          if (isRoaming) {
            if (plan.entitlements.includes('roaming')) {
              allAccessType = 'included';
            } else {
              allAccessType = 'purchased';
            }
          }

          myConsole.log('CHARGEBEE ID: ', chargebeeUser.customer.id);
          myConsole.log('EMAIL: ', chargebeeUser.customer.email.toLowerCase());

          // Create user
          const createdUser = await this.prismaService.user.create({
            data: {
              first_name: chargebeeUser.customer.first_name,
              last_name: chargebeeUser.customer.last_name ?? null,
              email: chargebeeUser.customer.email.toLowerCase(),
              chargebee_id: chargebeeUser.customer.id,
              password: await argon2.hash(
                this.configService.get('TEMP_PASSWORD'),
              ),
              regular_credits: plan.chargebee.total_class,
              country_id: country.id,
              billing_address: { country: 'AU ' },
            },
          });

          // Create subscription
          await this.prismaService.subscription.create({
            data: {
              chargebee_id: subscription.id,
              survey_id: survey.id,
              studio_id: studio.id,
              user_id: createdUser.id,
              item: plan.item,
              price_ids: subscription.subscription_items.map(
                (item: any) => item.item_price_id,
              ),
              all_access: allAccessType,
              start_date: new Date(subscription.current_term_start * 1000),
              end_date: new Date(subscription.current_term_end * 1000),
              next_billing_date: new Date(subscription.next_billing_at * 1000),
              billing_period: subscription.billing_period_unit,
            },
          });

          // Create Kisi data
          let name = chargebeeUser.customer.first_name;

          if (chargebeeUser.customer.last_name) {
            name += ` ${chargebeeUser.customer.last_name}`;
          }

          // Fetch user with country info for Kisi guard
          const userWithCountry = await this.prismaService.user.findUnique({
            where: { id: createdUser.id },
            include: {
              country: {
                include: { door_access_provider: true },
              },
            },
          });

          try {
            await withRegionalKisiGuard(
              userWithCountry,
              async (countryCode: string) => {
                // Find or create Kisi member
                const kisiMember = await this.kisiService.findOrCreateMember(
                  chargebeeUser.customer.email.toLowerCase(),
                  name,
                );

                // Update user with Kisi ID
                await this.prismaService.user.update({
                  where: { id: createdUser.id },
                  data: {
                    kisi_id: kisiMember.id,
                  },
                });

                // Assign Kisi Roles after user + subscription are created
                const kisiOptions: any = {};

                if (isRoaming) {
                  kisiOptions.allAccess = true;
                } else {
                  kisiOptions.allAccess = false;
                  kisiOptions.group_id = parseInt(studio.kisi_group_id);
                }

                await this.kisiService.updateRoles(
                  kisiMember.id,
                  countryCode,
                  kisiOptions,
                );
              },
            );
          } catch (error) {
            Sentry.captureException(error);
          }

          createdUsersList.push(createdUser.email);

          myConsole.log('Created User. Waiting 1 second...');
          return await delay(1000);
        }

        return myConsole.log('Skipping. User already exists.');
      });

      return { message: 'Created missing users.', users: createdUsersList };
    } catch (error) {
      myConsole.log('ERROR: ', error);
      Sentry.captureException(error);
    }
  }

  async findUserById(id: string): Promise<UserWithSubscriptionCountry> {
    return this.prismaService.user.findUnique({
      where: {
        id: id,
        deleted_at: null,
      },
      include: {
        subscription: {
          include: { chargebee: true, studio: true },
        },
        country: { include: { door_access_provider: true } },
        inviter: { select: { invite_flow_type: true } },
      },
    });
  }

  async getUserInfoById(id: string): Promise<any> {
    return this.prismaService.user.findUnique({
      where: {
        id: id,
        deleted_at: null,
        subscription: {
          status: {
            not: {
              in: [SubscriptionStatus.CANCELED],
            },
          },
        },
      },
      select: {
        email: true,
        first_name: true,
        last_name: true,
        country: { include: { door_access_provider: true } },
      },
    });
  }

  async findUserByEmail(email: string): Promise<User | null> {
    return this.prismaService.user.findUnique({
      where: {
        email: email.toLowerCase(),
        deleted_at: null,
      },
      include: {
        subscription: true,
        inviter: { select: { invite_flow_type: true } },
      },
    });
  }

  async getUserAndBookingInfoByInviteCode(
    invite_code: string,
    bookingId?: string,
  ): Promise<UserInfoResponsePayload> {
    const user: UserWithBookingAndClass =
      await this.prismaService.user.findFirst({
        where: {
          invite_code,
          deleted_at: null,
          subscription: {
            status: {
              not: {
                in: [SubscriptionStatus.CANCELED],
              },
            },
          },
        },
        select: {
          id: true,
          first_name: true,
          last_name: true,
          email: true,
          invite_code: true,
          country_id: true,
          subscription: {
            select: {
              studio: {
                select: {
                  id: true,
                  name: true,
                  city: true,
                  timezone: true,
                  state: {
                    select: {
                      id: true,
                    },
                  },
                },
              },
            },
          },
          Booking: bookingId
            ? {
                where: { id: bookingId, deleted_at: null },
                select: {
                  class: {
                    select: {
                      id: true,
                      start_time: true,
                      end_time: true,
                      start_date: true,
                    },
                  },
                  studio: {
                    select: {
                      id: true,
                      name: true,
                      city: true,
                      timezone: true,
                      state: {
                        select: { id: true },
                      },
                    },
                  },
                },
              }
            : undefined,
        },
      });

    if (!user) {
      throw new NotFoundException('User not found or invalid invite code');
    }

    const studio = user.Booking?.[0]?.studio
      ? user.Booking?.[0]?.studio
      : user.subscription?.studio;

    return {
      id: user.id,
      first_name: user.first_name,
      last_name: user.last_name,
      email: user.email,
      invite_code: user.invite_code,
      class: user.Booking?.[0]?.class ?? undefined,
      studio: studio ?? undefined,
      country_id: user.country_id,
    } satisfies UserInfoResponsePayload;
  }

  async findUserByInviteCode(inviteCode: string): Promise<User | null> {
    return this.prismaService.user.findUnique({
      where: {
        invite_code: inviteCode,
        deleted_at: null,
        subscription: {
          status: {
            not: {
              in: [SubscriptionStatus.CANCELED],
            },
          },
        },
      },
    });
  }

  async findUserWithInviter(email: string): Promise<any> {
    return this.prismaService.user.findUnique({
      where: {
        email: email.toLowerCase(),
        deleted_at: null,
      },
      include: { subscription: true, inviter: true },
    });
  }

  async findUserByResetToken(token: string): Promise<User | null> {
    return this.prismaService.user.findFirst({
      where: {
        reset_token: token,
        deleted_at: null,
      },
    });
  }

  async validateUser(email: string, password: string): Promise<User | null> {
    const user = await this.findUserByEmail(email);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (isPasswordValid) {
      return user;
    }

    return null;
  }

  async update(
    userId: string,
    updateUserDto: UpdateUserDTO,
  ): Promise<UserWithSubscriptionCountry> {
    const originalUser = await this.findUserById(userId);

    const updatedUser = await this.prismaService.user.update({
      where: { id: userId },
      data: updateUserDto,
      include: {
        subscription: {
          include: { chargebee: true, studio: true },
        },
        country: { include: { door_access_provider: true } },
        inviter: { select: { invite_flow_type: true } },
      },
    });

    // If email has changed,
    // create new Kisi account with same access and update user (Kisi regions)
    // or update Verkada member email (Verkada regions)
    // Update chargebee email
    // Send user email about email update
    if (updateUserDto.email && originalUser.email !== updateUserDto.email) {
      try {
        await withRegionalKisiGuard(
          originalUser,
          async (countryCode: string) => {
            // Find or create new Kisi member
            const kisiMember = await this.kisiService.findOrCreateMember(
              updateUserDto.email,
              `${updateUserDto.first_name} ${updateUserDto.last_name}`,
            );

            if (kisiMember) {
              // Update user with new Kisi ID
              await this.prismaService.user.update({
                where: { id: userId },
                data: { kisi_id: kisiMember.id },
              });

              // Assign roles from old account to new account
              await this.kisiService.duplicateAccessRoles(
                originalUser.kisi_id,
                kisiMember.id,
                countryCode,
              );

              // Revoke access on old Kisi account
              await this.kisiService.updateUserAccess(
                originalUser.kisi_id,
                false,
              );
            }
          },
        );
      } catch (error) {
        Sentry.withScope((scope) => {
          scope.setTransactionName('Update user email - Kisi error');
          Sentry.captureException(error);
        });
      }

      // Update Verkada member email if country uses Verkada
      try {
        const doorAccessProvider = originalUser.country?.door_access_provider;
        if (doorAccessProvider?.name === DoorAccessProviderType.VERKADA) {
          await this.doorAccessService.updateMemberEmail(
            originalUser,
            updateUserDto.email,
          );
        }
      } catch (error) {
        Sentry.withScope((scope) => {
          scope.setTransactionName('Update user email - Verkada error');
          Sentry.captureException(error);
        });
      }

      // Update chargebee email
      try {
        await this.chargebeeService.updateCustomer(updatedUser.chargebee_id, {
          email: updatedUser.email,
          first_name: updatedUser.first_name,
          last_name: updatedUser.last_name,
        });
      } catch (error) {
        Sentry.withScope((scope) => {
          scope.setTransactionName('Update user email - Chargebee error');
          Sentry.captureException(error);
        });
      }

      // Send email about new Kisi account
      try {
        await this.socketLabsService.sendEmailUpdateKisiEmail(updatedUser, {
          new_email_address: updatedUser.email,
        });
      } catch (error) {
        Sentry.withScope((scope) => {
          scope.setTransactionName('Update user email - SocketLabs error');
          Sentry.captureException(error);
        });
      }
    }

    // Update Segment identify metrics
    try {
      await this.analyticsService.identify(userId, {
        first_name: updatedUser.first_name,
        last_name: updatedUser.last_name,
        email: updatedUser.email,
        mobile: `+${updatedUser.phone}`,
        email_consent: updatedUser.marketing_email,
        sms_consent: updatedUser.marketing_sms,
      });
    } catch (error) {
      Sentry.withScope((scope) => {
        scope.setTransactionName('Update user - Segment error');
        Sentry.captureException(error);
      });
    }

    return updatedUser;
  }

  async updateUserCard(userId: string, newCard: UpdateUserDTO): Promise<User> {
    try {
      const chargebeeCustomerId = newCard.chargebee_id;

      // Use Studio address to set Card Payment Gateway
      const user = await this.prismaService.user.findUnique({
        where: { id: userId },
        include: {
          subscription: { include: { studio: { include: { country: true } } } },
        },
      });

      const { customer, payment_source } =
        await this.chargebeeService.updateUserCard(
          chargebeeCustomerId,
          newCard,
          { homeStudio: user?.subscription?.studio as HomeStudioWithCountry },
        );

      const updatedCard = payment_source.card;

      if (customer && updatedCard) {
        const updatedUser = await this.prismaService.user.update({
          where: { id: userId },
          data: {
            card_type: updatedCard.brand,
            masked_card_number: updatedCard.masked_number,
            card_exp_month: updatedCard.expiry_month,
            card_exp_year: updatedCard.expiry_year,
          },
        });

        // Get pending invoice and update them
        const pendingInvoices =
          await this.invoiceService.findAllPendingTransactions(updatedUser.id);

        if (pendingInvoices.length > 0) {
          const chargebeeInvoice = await this.chargebeeService.getInvoice(
            pendingInvoices[0].chargebee_id,
          );

          await this.invoiceService.createOrUpdate(chargebeeInvoice);
          for (const transaction of chargebeeInvoice.linked_payments) {
            await this.invoiceService.createOrUpdateTransaction(
              chargebeeInvoice,
              transaction,
            );
          }
        }

        // Update Segment identify metrics
        try {
          await this.analyticsService.identify(userId, {
            card_expiry: `${updatedUser.card_exp_month}/${updatedUser.card_exp_year}`,
            card_last_4_digits: updatedUser.masked_card_number,
          });
        } catch (error) {
          Sentry.getCurrentScope()
            .setTransactionName('Update user - Segment error')
            .captureException(error);
        }

        return updatedUser;
      } else {
        return await this.prismaService.user.findUnique({
          where: { id: userId },
        });
      }
    } catch (error) {
      Sentry.captureException(error);
      throw new HttpException(error, HttpStatus.NOT_ACCEPTABLE);
    }
  }

  async updateTokens(
    userId: string,
    userTokenDto: UserTokenDto,
  ): Promise<User> {
    try {
      const member = await this.prismaService.user.findUniqueOrThrow({
        where: {
          id: userId,
        },
      });

      let tokens: PushToken = {};

      if (member.tokens) {
        tokens = JSON.parse(member.tokens as string);
      }

      tokens[userTokenDto.device_id] = {
        expo_push_token: userTokenDto.expo_push_token,
        device_native_token: userTokenDto.device_native_token,
      };

      const updatedUser = await this.prismaService.user.update({
        where: { id: userId },
        data: {
          tokens: JSON.stringify(tokens),
        },
      });

      return updatedUser;
    } catch (error) {
      Sentry.captureException(error);
      throw new HttpException(error, HttpStatus.NOT_ACCEPTABLE);
    }
  }

  async removePushToken(userId: string, device_id: string): Promise<User> {
    try {
      const member = await this.prismaService.user.findUniqueOrThrow({
        where: {
          id: userId,
        },
      });

      let tokens: PushToken = {};

      if (member.tokens) tokens = JSON.parse(member.tokens as string);

      if (tokens[device_id]) {
        delete tokens[device_id];

        const updatedUser = await this.prismaService.user.update({
          where: { id: userId },
          data: {
            tokens: JSON.stringify(tokens),
          },
        });

        return updatedUser;
      }

      // If nothing to update, return member
      return member;
    } catch (error) {
      Sentry.captureException(error);
      throw new HttpException(error, HttpStatus.NOT_ACCEPTABLE);
    }
  }

  async removeUser(userId: string): Promise<UserWithSubscriptionCountry> {
    const user = await this.prismaService.user.findUnique({
      where: { id: userId },
      include: {
        subscription: true,
        country: { include: { door_access_provider: true } },
      },
    });

    const deleteCount = await this.prismaService.user.count({
      where: {
        email: {
          contains: user.email,
        },
      },
    });

    const newUserEmail = `DELETED_${deleteCount}_${user.email}`;
    let newKisiId = null;

    if (user.subscription?.status !== SubscriptionStatus.CANCELED) {
      // Cancel subscription if not already canceled
      // End pause if applicable
      if (user.subscription.pause_type) {
        await this.pauseService.endPauseForDeleteOrCancel(user.id);
      }

      // Cancel chargebee sub
      await this.chargebeeService.instantCancelSubscription(
        user.subscription.chargebee_id,
      );
    }

    // Change chargebee email
    await this.chargebeeService.updateCustomer(user.chargebee_id, {
      email: newUserEmail,
    });

    // Change Kisi email + suspend kisi access (only if Kisi is the door access provider)
    try {
      await withRegionalKisiGuard(user, async () => {
        // Find or create new Kisi member
        const kisiMember = await this.kisiService.findOrCreateMember(
          newUserEmail,
          `${user.first_name} ${user.last_name}`,
        );

        if (kisiMember) {
          newKisiId = kisiMember.id;

          // Revoke access on both Kisi accounts
          await this.kisiService.updateUserAccess(user.kisi_id, false);
          await this.kisiService.updateUserAccess(newKisiId, false);
        }
      });
    } catch (error) {
      Sentry.withScope((scope) => {
        scope.setTransactionName('Soft-delete user - Kisi error');
        Sentry.captureException(error);
      });
    }

    // Revoke Verkada access group membership (fails gracefully)
    // Update Verkada member email to free up email for a re-signup
    try {
      await this.doorAccessService.revokeUser(user);
      await this.doorAccessService.updateMemberEmail(user, newUserEmail);
    } catch (error) {
      Sentry.withScope((scope) => {
        scope.setTransactionName('Soft-delete user - Verkada error');
        Sentry.captureException(error);
      });
    }

    const deletedAt = new Date();

    // Segment call for "User Deleted" event
    try {
      // Track user deletion for Customer IO to remove them
      await this.analyticsService.track(
        'User Deleted',
        { userId },
        {
          email: newUserEmail,
          deleted_at: deletedAt,
          region_code: user.country.country_code,
          region: user.country.name,
        },
      );

      // Add identify call to propagate to MixPanel for filtering
      await this.analyticsService.identify(userId, {
        deleted_at: deletedAt,
        region_code: user.country.country_code,
        region: user.country.name,
      });
    } catch (error) {
      Sentry.withScope((scope) => {
        scope.setTransactionName('Soft-delete user - Segment error');
        Sentry.captureException(error);
      });
    }

    const updatedUser = await this.prismaService.$transaction(async (tx) => {
      await tx.userSessions.deleteMany({ where: { user_id: userId } });
      return tx.user.update({
        where: { id: userId },
        data: {
          email: newUserEmail,
          kisi_id: newKisiId,
          deleted_at: deletedAt,
        },
        include: {
          subscription: {
            include: { chargebee: true, studio: true },
          },
          country: { include: { door_access_provider: true } },
          inviter: { select: { invite_flow_type: true } },
        },
      });
    });

    // Remove bookings made after account has been deleted
    await this.bookingService.removeBookingsAfterAccountDeletion(
      userId,
      deletedAt,
    );

    return updatedUser;
  }

  private async createInvite(
    inviterId: string,
    inviteeId: string,
    inviteFlowType: InviteFlowType,
  ): Promise<void> {
    try {
      await this.prismaService.invite.create({
        data: {
          inviter_id: inviterId,
          invitee_id: inviteeId,
          invite_flow_type: inviteFlowType,
        },
      });
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Create invite error')
        .captureException(error);
      throw new HttpException(error, HttpStatus.NOT_ACCEPTABLE);
    }
  }

  @CatchWithSentry('Accept legal document error', { rethrowError: false })
  async acceptLegalDocument(userId: string, type: LegalDocumentType) {
    const userDetails = await this.prismaService.user.findUniqueOrThrow({
      where: {
        id: userId,
      },
      include: {
        country: {
          select: { regional_urls: true },
        },
      },
    });

    if (!userDetails?.country) {
      throw new HttpException('Country not found', HttpStatus.NOT_FOUND);
    }

    const regionalUrls = userDetails.country.regional_urls as RegionalUrls;

    let details = '';
    if (type === LegalDocumentType.TERMS_CONDITIONS) {
      details = regionalUrls.terms_url ?? '';
    }

    await this.prismaService.documentAcceptance.create({
      data: {
        user_id: userId,
        type,
        accepted_at: new Date(),
        details,
      },
    });
  }

  async upsertPreferences(
    userId: string,
    data: UpsertUserPreferencesDto,
  ): Promise<UserClassPreferences> {
    try {
      const preferencesData = {
        ...data,
        preferred_days: data.preferred_days ?? [],
        preferences: {
          ...data.preferences,
        },
      };

      return await this.prismaService.userClassPreferences.upsert({
        where: { user_id: userId },
        update: preferencesData,
        create: {
          ...preferencesData,
          user_id: userId,
        },
      });
    } catch (error) {
      Sentry.withScope((scope) => {
        scope.setTransactionName('Upsert User Preferences Error');
        Sentry.captureException(error);
      });
      throw new HttpException(error, HttpStatus.NOT_ACCEPTABLE);
    }
  }

  async deletePreferences(userId: string): Promise<UserClassPreferences> {
    try {
      return await this.prismaService.userClassPreferences.delete({
        where: { user_id: userId },
      });
    } catch (error) {
      Sentry.withScope((scope) => {
        scope.setTransactionName('Delete User Preferences Error');
        Sentry.captureException(error);
      });
      throw new HttpException(error, HttpStatus.NOT_ACCEPTABLE);
    }
  }

  async getPreferences(userId: string): Promise<UserClassPreferences | null> {
    try {
      return await this.prismaService.userClassPreferences.findUnique({
        where: { user_id: userId },
      });
    } catch (error) {
      Sentry.withScope((scope) => {
        scope.setTransactionName('Get User Preferences Error');
        Sentry.captureException(error);
      });
      throw new HttpException(error, HttpStatus.NOT_ACCEPTABLE);
    }
  }

  async upsertUserMeta(
    userId: string,
    data: UpsertUserMetaDto,
  ): Promise<UserMeta> {
    try {
      return await this.prismaService.userMeta.upsert({
        where: { user_id: userId },
        update: data,
        create: {
          user_id: userId,
          ...data,
        },
      });
    } catch (error) {
      Sentry.withScope((scope) => {
        scope.setTransactionName('Upsert User Meta Error');
        Sentry.captureException(error);
      });
      throw new HttpException(error, HttpStatus.NOT_ACCEPTABLE);
    }
  }
}
