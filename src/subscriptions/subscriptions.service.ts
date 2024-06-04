import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Subscription } from '@prisma/client';
import { exclude } from 'src/helpers/sanitize';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { AnalyticsService } from 'src/segment/analytics.service';
import { KisiService } from 'src/kisi/kisi.service';
import { CreateUserDto } from 'src/users/dto/create-user.dto';
import { getUnixTime } from 'date-fns';
import { UpdateSubscriptionDto } from './dto/update-subscription.dto';
import { SubscriptionStatus } from './types/subscriptionStatus';

@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly chargebeeService: ChargebeeService,
    private readonly analyticsService: AnalyticsService,
    private readonly kisiService: KisiService,
  ) {}

  async create(
    chargebeeId: string,
    billingPeriod: string,
    startDate: Date,
    endDate: Date,
    nextBillingDate: Date,
    userData: CreateUserDto,
  ): Promise<Subscription> {
    const subscription = await this.prismaService.subscription.create({
      data: {
        chargebee_id: chargebeeId,
        survey_id: userData.survey_id,
        studio_id: userData.studio_id,
        user_id: userData.id,
        item: userData.item,
        price_ids: userData.price_ids,
        start_date: startDate,
        end_date: endDate,
        next_billing_date: nextBillingDate,
        billing_period: billingPeriod,
      },
      include: {
        studio: true,
        user: { include: { country: true } },
        chargebee: true,
      },
    });

    const isRoaming =
      subscription?.price_ids.includes('Roaming-AUD-Monthly') ||
      subscription?.price_ids.includes('Roaming-AUD-Yearly');

    // Track subscription creation event
    await this.analyticsService.track(
      'CREATE_SUB',
      { userId: userData.id },
      {
        studio_id: userData.studio_id,
        studio: subscription.studio.name,
        plan: subscription.chargebee.name,
        plan_cadence: subscription.billing_period,
        all_access: isRoaming,
        create_date: subscription.created_at,
        renewal_date: subscription.end_date,
        membership_start_date: subscription.start_date,
        country: subscription.user.country.name,
      },
    );

    return subscription;
  }

  async findByUserId(userId: string): Promise<any> {
    const result: any = await this.prismaService.subscription.findUnique({
      where: { user_id: userId },
      include: {
        studio: { include: { booking_settings: true } },
        user: true,
        chargebee: { include: { item_details: true } },
        scheduled_changes: {
          include: {
            chargebee_item: true,
            chargebee_price: true,
          },
        },
      },
    });
    const sanitizeUser = exclude(result.user, 'password', 'refresh_token');
    result.user = sanitizeUser;

    return result;
  }

  async findAll(): Promise<Subscription[]> {
    return await this.prismaService.subscription.findMany({
      include: {
        studio: true,
        user: true,
        chargebee: true,
      },
    });
  }

  async cancelSubscription(userId: string): Promise<Subscription> {
    let updatedSubscription = await this.prismaService.subscription.update({
      where: { user_id: userId },
      data: { status: SubscriptionStatus.SCHEDULED_CANCEL },
      include: {
        studio: true,
        user: { include: { country: true } },
        chargebee: { include: { item_details: true } },
      },
    });

    const chargebeeResult = await this.chargebeeService.cancelSubscription(
      updatedSubscription.chargebee_id,
    );

    if (!chargebeeResult || chargebeeResult?.status !== 'non_renewing') {
      updatedSubscription = await this.prismaService.subscription.update({
        where: { user_id: userId },
        data: { status: SubscriptionStatus.ACTIVE },
        include: {
          studio: true,
          user: { include: { country: true } },
          chargebee: { include: { item_details: true } },
        },
      });
    } else {
      const isRoaming =
        updatedSubscription?.price_ids.includes('Roaming-AUD-Monthly') ||
        updatedSubscription?.price_ids.includes('Roaming-AUD-Yearly');

      await this.analyticsService.track(
        'MEMBER_SCHEDULED_CANCEL',
        { userId },
        {
          studio_id: updatedSubscription.studio_id,
          studio: updatedSubscription.studio.name,
          plan: updatedSubscription.chargebee.name,
          plan_cadence: updatedSubscription.billing_period,
          all_access: isRoaming,
          scheduled_cancel_date: updatedSubscription.end_date,
          membership_end_date: updatedSubscription.end_date,
          membership_start_date: updatedSubscription.start_date,
          country: updatedSubscription.user.country.name,
        },
      );

      // Update user-level membership status in Segment identify
      await this.analyticsService.identify(userId, {
        membership_status: SubscriptionStatus.NON_RENEWING,
      });
    }

    return updatedSubscription;
  }

  async pauseSubscription(
    userId: string,
    resumeDate: string,
  ): Promise<Subscription> {
    let userSubscription = await this.prismaService.subscription.findUnique({
      where: { user_id: userId },
      include: {
        studio: true,
        user: { include: { country: true } },
        chargebee: { include: { item_details: true } },
      },
    });

    const subResumesAt: number = getUnixTime(resumeDate);

    const chargebeeResult = await this.chargebeeService.pauseSubscription(
      userSubscription.chargebee_id,
      subResumesAt,
    );

    if (chargebeeResult && chargebeeResult.status === 'paused') {
      userSubscription = await this.prismaService.subscription.update({
        where: { user_id: userId },
        data: {
          pause_date: new Date(chargebeeResult.pause_date * 1000),
          resume_date: new Date(chargebeeResult.resume_date * 1000),
          activated_date: new Date(chargebeeResult.activated_at * 1000),
          next_billing_date: new Date(chargebeeResult.next_billing_at * 1000),
          status: SubscriptionStatus.PAUSED,
        },
        include: {
          studio: true,
          user: { include: { country: true } },
          chargebee: { include: { item_details: true } },
        },
      });

      const isRoaming =
        userSubscription?.price_ids.includes('Roaming-AUD-Monthly') ||
        userSubscription?.price_ids.includes('Roaming-AUD-Yearly');

      await this.analyticsService.track(
        'PAUSE_SUB',
        { userId },
        {
          studio_id: userSubscription.studio_id,
          studio: userSubscription.studio.name,
          plan: userSubscription.chargebee.name,
          plan_cadence: userSubscription.billing_period,
          all_access: isRoaming,
          pause_date: userSubscription.pause_date,
          resume_date: userSubscription.resume_date,
          membership_end_date: userSubscription.end_date,
          membership_start_date: userSubscription.start_date,
          country: userSubscription.user.country.name,
        },
      );

      // Update user-level membership status in Segment identify
      await this.analyticsService.identify(userId, {
        membership_status: SubscriptionStatus.PAUSED,
      });
    }

    return userSubscription;
  }

  async reactivateCanceledSubs(
    userId: string,
    chargebeeId: string,
  ): Promise<Subscription> {
    let userSubscription;

    const chargebeeResult =
      await this.chargebeeService.reactivateCanceledSubs(chargebeeId);

    if (chargebeeResult && chargebeeResult.status === 'active') {
      userSubscription = await this.prismaService.subscription.update({
        where: { user_id: userId },
        data: {
          activated_date: new Date(chargebeeResult.activated_at * 1000),
          next_billing_date: new Date(chargebeeResult.next_billing_at * 1000),
          status: SubscriptionStatus.ACTIVE,
        },
        include: {
          studio: true,
          chargebee: { include: { item_details: true } },
          user: { include: { country: true } },
        },
      });

      const isRoaming =
        userSubscription?.price_ids.includes('Roaming-AUD-Monthly') ||
        userSubscription?.price_ids.includes('Roaming-AUD-Yearly');

      await this.analyticsService.track(
        'UNDO_CANCEL_SUB',
        { userId },
        {
          studio_id: userSubscription.studio_id,
          studio: userSubscription.studio.name,
          plan: userSubscription.chargebee.name,
          plan_cadence: userSubscription.billing_period,
          all_access: isRoaming,
          // TODO: Track cancel date on Subscription
          // cancel_date: userSubscription.cancel_date,
          activated_date: userSubscription.activated_date,
          membership_end_date: userSubscription.end_date,
          membership_start_date: userSubscription.start_date,
          country: userSubscription.user.country.name,
        },
      );

      // Update user-level membership status in Segment identify
      await this.analyticsService.identify(userId, {
        membership_status: SubscriptionStatus.ACTIVE,
      });
    } else {
      userSubscription = await this.prismaService.subscription.findUnique({
        where: { user_id: userId },
      });
    }

    return userSubscription;
  }

  async reactivatePausedSubs(
    userId: string,
    chargebeeId: string,
  ): Promise<Subscription> {
    let userSubscription;

    const chargebeeResult =
      await this.chargebeeService.reactivatePausedSubs(chargebeeId);

    if (chargebeeResult && chargebeeResult.status === 'active') {
      userSubscription = await this.prismaService.subscription.update({
        where: { user_id: userId },
        data: {
          activated_date: new Date(chargebeeResult.activated_at * 1000),
          next_billing_date: new Date(chargebeeResult.next_billing_at * 1000),
          status: SubscriptionStatus.ACTIVE,
        },
        include: {
          studio: true,
          chargebee: { include: { item_details: true } },
          user: { include: { country: true } },
        },
      });

      const isRoaming =
        userSubscription?.price_ids.includes('Roaming-AUD-Monthly') ||
        userSubscription?.price_ids.includes('Roaming-AUD-Yearly');

      await this.analyticsService.track(
        'UNDO_PAUSE_SUB',
        { userId },
        {
          studio_id: userSubscription.studio_id,
          studio: userSubscription.studio.name,
          plan: userSubscription.chargebee.name,
          plan_cadence: userSubscription.billing_period,
          all_access: isRoaming,
          pause_date: userSubscription.pause_date,
          resume_date: userSubscription.resume_date,
          activated_date: userSubscription.activated_date,
          membership_end_date: userSubscription.end_date,
          membership_start_date: userSubscription.start_date,
          country: userSubscription.user.country.name,
        },
      );

      // Update user-level membership status in Segment identify
      await this.analyticsService.identify(userId, {
        membership_status: SubscriptionStatus.ACTIVE,
      });
    } else {
      userSubscription = await this.prismaService.subscription.findUnique({
        where: { user_id: userId },
      });
    }

    return userSubscription;
  }

  async update(
    userId: string,
    subscriptionData: UpdateSubscriptionDto,
  ): Promise<Subscription> {
    // Find original subscription to compare
    const originalsubscription =
      await this.prismaService.subscription.findUnique({
        where: { user_id: userId },
        include: { studio: true },
      });

    const updatedSubscription = await this.prismaService.subscription.update({
      where: { user_id: userId },
      data: subscriptionData,
      include: {
        studio: true,
        user: { include: { country: true } },
        chargebee: { include: { item_details: true } },
      },
    });

    let eventName = 'CHANGE_SUB';

    const isRoaming = !!updatedSubscription.price_ids.find((item) =>
      item.includes('Roaming'),
    );

    const properties: any = {
      studio_id: updatedSubscription.studio_id,
      studio: updatedSubscription.studio.name,
      plan: updatedSubscription.chargebee.name,
      plan_cadence: updatedSubscription.billing_period,
      all_access: isRoaming,
      renewal_date: updatedSubscription.end_date,
      membership_start_date: updatedSubscription.start_date,
      country: updatedSubscription.user.country.name,
    };

    if (subscriptionData.studio_id) {
      eventName = 'CHANGE_HOME_STUDIO';
      properties.old_studio = originalsubscription.studio.name;

      // Update user-level home studio in Segment identify
      await this.analyticsService.identify(userId, {
        home_studio: updatedSubscription.studio.name,
      });

      // Update Kisi Group access (for non-all-access members)
      if (!isRoaming) {
        await this.kisiService.updateRoles(updatedSubscription.user.kisi_id, {
          allAccess: false,
          group_id: parseInt(updatedSubscription.studio.kisi_group_id),
        });
      }
    }

    await this.analyticsService.track(eventName, { userId }, properties);

    return updatedSubscription;
  }

  async updateItems(
    userId: string,
    subscriptionData: UpdateSubscriptionDto,
  ): Promise<Subscription> {
    let userSubscription: any =
      await this.prismaService.subscription.findUnique({
        where: { user_id: userId },
      });

    const priceIds = subscriptionData.price_ids;
    const subscriptionItems = priceIds.map((priceId) => ({
      item_price_id: priceId,
    }));
    const chargebeeInfo = await this.chargebeeService.findAll();

    const { subscription, invoice, card } =
      await this.chargebeeService.updateSubscription(
        subscriptionData.chargebee_id,
        subscriptionItems,
      );

    if (subscription) {
      const newPriceIds = [];
      const subscriptionItems = subscription.subscription_items;
      subscriptionItems.forEach((element: any) => {
        newPriceIds.push(element.item_price_id);
      });

      userSubscription = await this.prismaService.subscription.update({
        where: { user_id: userId },
        data: {
          price_ids: newPriceIds,
        },
        include: {
          studio: true,
          user: { include: { country: true } },
          chargebee: { include: { item_details: true } },
        },
      });

      const isRoaming = !!userSubscription?.price_ids.find((item) =>
        item.includes('Roaming'),
      );

      // Track event
      await this.analyticsService.track(
        'CHANGE_SUB',
        { userId },
        {
          studio_id: userSubscription.studio_id,
          studio: userSubscription.studio.name,
          plan: userSubscription.chargebee.name,
          plan_cadence: userSubscription.billing_period,
          all_access: isRoaming,
          renewal_date: userSubscription.end_date,
          membership_start_date: userSubscription.start_date,
          country: userSubscription.user.country.name,
        },
      );

      if (invoice.line_items) {
        const priceIds: string[] = [];

        invoice.line_items.forEach((item: any) => {
          priceIds.push(item.entity_id);
        });

        const selectedPlan = chargebeeInfo.find(
          (item) => item.price_id === priceIds[0],
        );

        //Create invoice
        await this.prismaService.invoice.create({
          data: {
            chargebee_id: invoice.id,
            user_id: userId,
            subscription_id: userSubscription.chargebee_id,
            price_ids: priceIds,
            sub_total: invoice.sub_total,
            masked_card_number: card.masked_number,
            currency_code: invoice.currency_code,
            date_from: new Date(invoice.line_items[0].date_from * 1000),
            date_to: new Date(invoice.line_items[0].date_to * 1000),
            paid_date: new Date(invoice.paid_at * 1000),
            status: invoice.status,
            description: selectedPlan.name,
            tax: invoice.tax,
          },
        });
      }
    } else {
      userSubscription = await this.prismaService.subscription.findUnique({
        where: { user_id: userId },
        include: {
          studio: true,
          user: { include: { country: true } },
          chargebee: { include: { item_details: true } },
        },
      });
    }

    return userSubscription;
  }

  async addRoaming(
    userId: string,
    subscriptionData: UpdateSubscriptionDto,
  ): Promise<Subscription> {
    let userSubscription: any =
      await this.prismaService.subscription.findUnique({
        where: { user_id: userId },
      });

    // Throw if user already has roaming
    if (userSubscription.price_ids.find((item) => item.includes('Roaming'))) {
      throw new HttpException(
        'This Subscription is already includes the All-Access addon',
        HttpStatus.BAD_REQUEST,
      );
    }

    const subscriptionItems = subscriptionData.price_ids.map((priceId) => ({
      item_price_id: priceId,
    }));

    const chargebeeInfo = await this.chargebeeService.findAll();

    try {
      // Update chargebee
      const { subscription, invoice, card } =
        await this.chargebeeService.updateSubscription(
          subscriptionData.chargebee_id,
          subscriptionItems,
        );

      const newPriceIds = subscription.subscription_items.map(
        (element: any) => element.item_price_id,
      );

      userSubscription = await this.prismaService.subscription.update({
        where: { user_id: userId },
        data: {
          price_ids: newPriceIds,
        },
        include: {
          studio: true,
          user: { include: { country: true } },
          chargebee: { include: { item_details: true } },
        },
      });

      // Update Kisi access groups to all-access
      await this.kisiService.updateRoles(userSubscription.user.kisi_id, {
        allAccess: true,
      });

      // Track event
      await this.analyticsService.track(
        'ADD_ALL_ACCESS',
        { userId },
        {
          studio_id: userSubscription.studio_id,
          studio: userSubscription.studio.name,
          plan: userSubscription.chargebee.name,
          plan_cadence: userSubscription.billing_period,
          all_access: false,
          renewal_date: userSubscription.end_date,
          membership_start_date: userSubscription.start_date,
          country: userSubscription.user.country.name,
          pro_rata_fee: invoice.amount_paid / 100,
        },
      );

      // Update user-level membership plan in Segment identify immediately
      await this.analyticsService.identify(userId, {
        plan: userSubscription.chargebee.name,
        all_access: true,
      });

      if (invoice.line_items) {
        const priceId: string = invoice.line_items[0].entity_id;

        const selectedPlan = chargebeeInfo.find(
          (item) => item.price_id === priceId,
        );

        //Create invoice
        await this.prismaService.invoice.create({
          data: {
            chargebee_id: invoice.id,
            user_id: userId,
            subscription_id: userSubscription.chargebee_id,
            price_ids: [priceId],
            sub_total: invoice.sub_total,
            masked_card_number: card.masked_number,
            currency_code: invoice.currency_code,
            date_from: new Date(invoice.line_items[0].date_from * 1000),
            date_to: new Date(invoice.line_items[0].date_to * 1000),
            paid_date: new Date(invoice.paid_at * 1000),
            status: invoice.status,
            description: selectedPlan.name,
            tax: invoice.tax,
          },
        });
      }
    } catch (error) {
      console.log(error);
      const newError: any = new Error('Failed to add All-Access.');
      newError.original = error;

      throw newError;
    }

    userSubscription = await this.prismaService.subscription.findUnique({
      where: { user_id: userId },
      include: {
        studio: true,
        user: { include: { country: true } },
        chargebee: { include: { item_details: true } },
        scheduled_changes: true,
      },
    });

    return userSubscription;
  }

  async removeRoaming(
    userId: string,
    subscriptionData: UpdateSubscriptionDto,
  ): Promise<Subscription> {
    let userSubscription: any =
      await this.prismaService.subscription.findUnique({
        where: { user_id: userId },
        include: {
          studio: true,
          user: { include: { country: true } },
          chargebee: { include: { item_details: true } },
          scheduled_changes: {
            include: {
              chargebee_item: true,
              chargebee_price: true,
            },
          },
        },
      });

    // Throw if the user already removed roaming
    if (
      userSubscription.scheduled_changes.find(
        (change) => change.old_item === 'Roaming',
      )
    ) {
      throw new HttpException(
        'This Subscription is already scheduled to remove the All-Access addon',
        HttpStatus.BAD_REQUEST,
      );
    }

    const subscriptionItems = subscriptionData.price_ids.map((priceId) => ({
      item_price_id: priceId,
    }));

    const chargebeeInfo = await this.chargebeeService.findAll();

    const removedPriceId = userSubscription.price_ids.find(
      (item) => !subscriptionData.price_ids.includes(item),
    );

    const removedData = chargebeeInfo.find(
      (item) => item.price_id === removedPriceId,
    );

    try {
      // Update chargebee
      await this.chargebeeService.updateSubscription(
        subscriptionData.chargebee_id,
        subscriptionItems,
        { applyAtTermEnd: true },
      );

      // Create scheduled subscription change record in DB
      await this.prismaService.scheduledSubscriptionChange.create({
        data: {
          old_item: removedData.item_id,
          old_price_id: removedPriceId,
          effective_date: userSubscription.next_billing_date,
          subscription_id: userSubscription.id,
        },
      });
    } catch (error) {
      const newError: any = new Error('Failed to remove All-Access.');
      newError.original = error;

      throw newError;
    }

    // Track event
    await this.analyticsService.track(
      'REMOVE_ALL_ACCESS',
      { userId },
      {
        studio_id: userSubscription.studio_id,
        studio: userSubscription.studio.name,
        plan: userSubscription.chargebee.name,
        plan_cadence: userSubscription.billing_period,
        all_access: false,
        renewal_date: userSubscription.end_date,
        membership_start_date: userSubscription.start_date,
        country: userSubscription.user.country.name,
      },
    );

    userSubscription = await this.prismaService.subscription.findUnique({
      where: { user_id: userId },
      include: {
        studio: true,
        user: { include: { country: true } },
        chargebee: { include: { item_details: true } },
        scheduled_changes: true,
      },
    });

    return userSubscription;
  }

  async upgradePlan(
    userId: string,
    subscriptionData: UpdateSubscriptionDto,
  ): Promise<Subscription> {
    let userSubscription: any =
      await this.prismaService.subscription.findUnique({
        where: { user_id: userId },
      });

    const oldPlan = userSubscription.price_ids;

    const priceIds = subscriptionData.price_ids;
    const subscriptionItems = priceIds.map((priceId) => ({
      item_price_id: priceId,
    }));
    const chargebeeInfo = await this.chargebeeService.findAll();

    const { subscription, invoice, card } =
      await this.chargebeeService.upgradeSubscription(
        subscriptionData.chargebee_id,
        subscriptionItems,
      );

    if (subscription && !subscription.has_scheduled_changes) {
      const newPriceIds = [];
      const subscriptionItems = subscription.subscription_items;
      subscriptionItems.forEach((element: any) => {
        newPriceIds.push(element.item_price_id);
      });

      userSubscription = await this.prismaService.subscription.update({
        where: { user_id: userId },
        data: {
          price_ids: newPriceIds,
          item: subscriptionData.item,
        },
        include: {
          studio: true,
          chargebee: true,
          user: { include: { country: true } },
        },
      });

      await this.analyticsService.track(
        'UPGRADE_PLAN',
        { userId },
        {
          old_plan: oldPlan.find((item) => !item.includes('Roaming')),
          new_plan: newPriceIds.find((item) => !item.includes('Roaming')),
          studio_id: userSubscription.studio_id,
          studio: userSubscription.studio.name,
          plan: userSubscription.chargebee.name,
          plan_cadence: userSubscription.billing_period,
          all_access: !!newPriceIds.find((item) => item.includes('Roaming')),
          renewal_date: userSubscription.end_date,
          membership_start_date: userSubscription.start_date,
          country: userSubscription.user.country.name,
          pro_rata_fee: invoice.amount_paid / 100,
        },
      );

      // Update user-level membership plan in Segment identify
      await this.analyticsService.identify(userId, {
        plan: userSubscription.chargebee.name,
      });

      const priceIds: string[] = [];

      invoice.line_items.forEach((item: any) => {
        priceIds.push(item.entity_id);
      });

      const selectedPlan = chargebeeInfo.find(
        (item) => item.item_id === userSubscription.item,
      );

      await this.prismaService.user.update({
        where: { id: userId },
        data: {
          regular_credits: selectedPlan.total_class,
        },
      });

      //Create invoice
      await this.prismaService.invoice.create({
        data: {
          chargebee_id: invoice.id,
          user_id: userId,
          subscription_id: userSubscription.chargebee_id,
          price_ids: priceIds,
          sub_total: invoice.sub_total,
          masked_card_number: card.masked_number,
          currency_code: invoice.currency_code,
          date_from: new Date(invoice.line_items[0].date_from * 1000),
          date_to: new Date(invoice.line_items[0].date_to * 1000),
          paid_date: new Date(invoice.paid_at * 1000),
          status: invoice.status,
          description: selectedPlan.name,
          tax: invoice.tax,
        },
      });
    } else {
      userSubscription = await this.prismaService.subscription.findUnique({
        where: { user_id: userId },
      });
    }

    return userSubscription;
  }

  async downgradePlan(
    userId: string,
    subscriptionData: UpdateSubscriptionDto,
  ): Promise<Subscription> {
    let userSubscription: any =
      await this.prismaService.subscription.findUnique({
        where: { user_id: userId },
        include: {
          scheduled_changes: true,
        },
      });

    const chargebeeInfo = await this.chargebeeService.findAll();

    const oldPriceId = userSubscription.price_ids.find(
      (item) => !item.includes('Roaming'),
    );
    const oldItem = chargebeeInfo.find((item) => item.price_id === oldPriceId);

    const subscriptionItems = subscriptionData.price_ids.map((priceId) => ({
      item_price_id: priceId,
    }));

    const chargebeeResult = await this.chargebeeService.downgradeSubscription(
      subscriptionData.chargebee_id,
      subscriptionItems,
    );

    if (chargebeeResult && chargebeeResult.has_scheduled_changes) {
      const switchPlan = chargebeeInfo.find(
        (item) =>
          item.item_id === subscriptionData.switch_item &&
          item.period_unit === userSubscription.billing_period,
      );

      // If a downgrade on this plan already exists, update it
      const existingChange = userSubscription.scheduled_changes.find(
        (change) => change.old_item === oldItem.item_id,
      );

      if (existingChange) {
        await this.prismaService.scheduledSubscriptionChange.update({
          where: { id: existingChange.id },
          data: {
            new_item: subscriptionData.switch_item,
            new_price_id: switchPlan.price_id,
            effective_date: new Date(chargebeeResult.next_billing_at * 1000),
          },
        });
      } else {
        // Otherwise, create a new subscription change record
        await this.prismaService.scheduledSubscriptionChange.create({
          data: {
            old_item: oldItem.item_id,
            old_price_id: oldItem.price_id,
            new_item: subscriptionData.switch_item,
            new_price_id: switchPlan.price_id,
            effective_date: new Date(chargebeeResult.next_billing_at * 1000),
            subscription_id: userSubscription.id,
          },
        });
      }

      userSubscription = await this.prismaService.subscription.findUnique({
        where: { user_id: userId },
        include: {
          studio: true,
          chargebee: true,
          user: { include: { country: true } },
          scheduled_changes: {
            include: {
              chargebee_item: true,
              chargebee_price: true,
            },
          },
        },
      });

      await this.analyticsService.track(
        'DOWNGRADE_PLAN',
        { userId },
        {
          old_plan: oldPriceId,
          new_plan: switchPlan.price_id,
          studio_id: userSubscription.studio_id,
          studio: userSubscription.studio.name,
          plan: userSubscription.chargebee.name,
          plan_cadence: userSubscription.billing_period,
          all_access: !!userSubscription.price_ids.find((item) =>
            item.includes('Roaming'),
          ),
          scheduled_downgrade_date: userSubscription.end_date,
          membership_start_date: userSubscription.start_date,
          country: userSubscription.user.country.name,
        },
      );
    } else {
      userSubscription = await this.prismaService.subscription.findUnique({
        where: { user_id: userId },
        include: {
          studio: true,
          chargebee: true,
          user: { include: { country: true } },
          scheduled_changes: {
            include: {
              chargebee_item: true,
              chargebee_price: true,
            },
          },
        },
      });
    }

    return userSubscription;
  }
}
