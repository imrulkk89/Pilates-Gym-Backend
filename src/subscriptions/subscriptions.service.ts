import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Subscription } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { AnalyticsService } from 'src/segment/analytics.service';
import { KisiService } from 'src/kisi/kisi.service';
import { InvoiceService } from 'src/invoice/invoice.service';
import { CreateUserDto } from 'src/users/dto/create-user.dto';
import { getUnixTime, isBefore } from 'date-fns';
import { UpdateSubscriptionDto } from './dto/update-subscription.dto';
import { SubscriptionStatus } from './types/subscriptionStatus';
import { plainToInstance } from 'class-transformer';
import { SubscriptionResponseDto } from './dto/response/subscription-response.dto';
import { addPeriodToDate } from './helpers';

@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly chargebeeService: ChargebeeService,
    private readonly analyticsService: AnalyticsService,
    private readonly kisiService: KisiService,
    private readonly invoiceService: InvoiceService,
  ) {}

  async create(
    chargebeeId: string,
    billingPeriod: string,
    startDate: Date,
    endDate: Date,
    nextBillingDate: Date,
    allAccessType: string | null,
    userData: CreateUserDto,
  ): Promise<Subscription> {
    try {
      const subscription = await this.prismaService.subscription.create({
        data: {
          chargebee_id: chargebeeId,
          survey_id: userData.survey_id,
          studio_id: userData.studio_id,
          user_id: userData.id,
          item: userData.item,
          price_ids: userData.price_ids,
          all_access: allAccessType,
          start_date: startDate,
          end_date: endDate,
          next_billing_date: nextBillingDate,
          billing_period: billingPeriod,
          coupon: userData?.coupon && userData.coupon.length ? userData.coupon : null,
        },
        include: {
          studio: true,
          user: { include: { country: true } },
          chargebee: true,
          coupon_details: true,
        },
      });

      const isRoaming = !!allAccessType;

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
    } catch (error) {
      console.error(error);
      Sentry.captureException(error);

      throw error;
    }
  }

  async findByUserId(userId: string): Promise<SubscriptionResponseDto> {
    let result: any = await this.prismaService.subscription.findUnique({
      where: { user_id: userId },
      include: {
        studio: {
          include: {
            booking_settings: true,
            capacity_settings: true,
          },
        },
        user: true,
        chargebee: { include: { item_details: true } },
        scheduled_changes: {
          include: {
            chargebee_item: true,
            chargebee_price: true,
          },
        },
        coupon_details: true,
      },
    });

    if(result?.coupon?.length){
      const { coupon_details, created_at } = result;
      const { period, period_unit } = coupon_details; 
      const calculatedNextBillingDate = addPeriodToDate(new Date(created_at), period, period_unit );
      
      if(isBefore(new Date(), calculatedNextBillingDate)){
        result = {
          ...result,
          next_billing_date: calculatedNextBillingDate
        }
      }
    }    
 
    return plainToInstance(SubscriptionResponseDto, result, { excludeExtraneousValues: true });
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
      const isRoaming = !!updatedSubscription?.all_access;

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

      const isRoaming = !!userSubscription?.all_access;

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

      const isRoaming = !!userSubscription?.all_access;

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

      const isRoaming = !!userSubscription?.all_access;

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

    const isRoaming = !!updatedSubscription.all_access;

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

      // Update Kisi Group access on studio change (for non-all-access members)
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

    const { subscription, invoice } =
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

      const isRoaming = !!userSubscription?.all_access;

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
        //Create invoice
        await this.invoiceService.createOrUpdate(invoice);
        for (const transaction of invoice.linked_payments) {
          await this.invoiceService.createOrUpdateTransaction(
            invoice,
            transaction,
          );
        }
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
  ): Promise<SubscriptionResponseDto> {
    let userSubscription: any =
      await this.prismaService.subscription.findUnique({
        where: { user_id: userId },
      });

    // Throw if user already has roaming
    if (userSubscription.all_access) {
      throw new HttpException(
        'This Subscription already includes the All-Access add-on',
        HttpStatus.BAD_REQUEST,
      );
    }

    const subscriptionItems = subscriptionData.price_ids.map((priceId) => ({
      item_price_id: priceId,
    }));

    try {
      // Update chargebee
      const { subscription, invoice } =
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
          all_access: 'purchased',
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
        //Create invoice
        await this.invoiceService.createOrUpdate(invoice);
        for (const transaction of invoice.linked_payments) {
          await this.invoiceService.createOrUpdateTransaction(
            invoice,
            transaction,
          );
        }
      }
    } catch (error) {
      console.log(error);
      Sentry.captureException(error);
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
        scheduled_changes: {
          include: {
            chargebee_item: true,
            chargebee_price: true,
          },
        },
        coupon_details: true,
      },
    });

    if(userSubscription?.coupon?.length){
      const { coupon_details, created_at } = userSubscription;
      const { period, period_unit } = coupon_details; 
      const calculatedNextBillingDate = addPeriodToDate(new Date(created_at), period, period_unit );
      
      if(isBefore(new Date(), calculatedNextBillingDate)){
        userSubscription = {
          ...userSubscription,
          next_billing_date: calculatedNextBillingDate
        }
      }
    }    
 
    return plainToInstance(SubscriptionResponseDto, userSubscription, { excludeExtraneousValues: true });
  }

  async removeRoaming(
    userId: string,
    subscriptionData: UpdateSubscriptionDto,
  ): Promise<SubscriptionResponseDto> {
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
          coupon_details: true,
        },
      });     
      
    // Throw if the user already removed roaming
    if (
      userSubscription.scheduled_changes.find(
        (change) => change.old_item === 'Roaming',
      )
    ) {
      throw new HttpException(
        'This Subscription is already scheduled to remove the All-Access add-on',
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
        scheduled_changes: {
          include: {
            chargebee_item: true,
            chargebee_price: true,
          },
        },
        coupon_details: true
      },
    });

    if(userSubscription?.coupon?.length){
      const { coupon_details, created_at } = userSubscription;
      const { period, period_unit } = coupon_details; 
      const calculatedNextBillingDate = addPeriodToDate(new Date(created_at), period, period_unit );
      
      if(isBefore(new Date(), calculatedNextBillingDate)){
        userSubscription = {
          ...userSubscription,
          next_billing_date: calculatedNextBillingDate
        }
      }
    }    
 
    return plainToInstance(SubscriptionResponseDto, userSubscription, { excludeExtraneousValues: true });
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

    const chargebeeInfo = await this.chargebeeService.findAll();

    const selectedPlan = chargebeeInfo.find(
      (item) =>
        item.price_id === priceIds.find((price) => !price.includes('Roaming')),
    );

    const isRoaming =
      selectedPlan.entitlements.includes('roaming') ||
      priceIds.find((price) => price.includes('Roaming'));

    let allAccessType = null;

    if (isRoaming) {
      if (selectedPlan.entitlements.includes('roaming')) {
        allAccessType = 'included';

        // Remove roaming from priceIds to prevent unnecessary charges
        const priceIndex = priceIds.findIndex((price) =>
          price.includes('Roaming'),
        );
        if (priceIndex > -1) priceIds.splice(priceIndex, 1);
      } else {
        allAccessType = 'purchased';
      }
    }

    const subscriptionItems = priceIds.map((priceId) => ({
      item_price_id: priceId,
    }));

    const { subscription, invoice } =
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
          all_access: allAccessType,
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
          all_access: !!userSubscription.all_access,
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

      await this.prismaService.user.update({
        where: { id: userId },
        data: {
          regular_credits: selectedPlan.total_class,
        },
      });

      //Create invoice
      await this.invoiceService.createOrUpdate(invoice);
      for (const transaction of invoice.linked_payments) {
        await this.invoiceService.createOrUpdateTransaction(
          invoice,
          transaction,
        );
      }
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
          all_access: !!userSubscription.all_access,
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
