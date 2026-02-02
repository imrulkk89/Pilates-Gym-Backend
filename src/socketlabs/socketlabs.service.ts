import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Country, User } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { EmailAddress, MergeData, SocketLabsClient } from '@socketlabs/email';
import { format, toZonedTime } from 'date-fns-tz';
import { BookingWithUserAndStudio } from 'src/booking/types';
import {
  bookingCancelEmail,
  bookingSuccessEmail,
  cancelScheduledChangeEmail,
  classInvitationAcceptedEmail,
  emailUpdateKisiEmail,
  instantChangePlanEmail,
  noCreditsEmail,
  pauseEndedEmail,
  pauseScheduledEmail,
  pauseStartEmail,
  paymentFailedEmail,
  paymentOutstandingEmail,
  referralCreditsGivenEmail,
  resetPasswordEmail,
  scheduledChangePlanEmail,
  scheduledPauseEndedEmail,
  watilistPromotionEmail,
  watilistSuccessEmail,
  welcomeEmail,
  notifyDeveloperEmail,
  requestSupportFollowUpEmail,
} from 'src/common/constants/email';
import { countryReplyEmailMetrics } from 'src/country/helpers';
import { RegionalUrls } from 'src/country/types';
import { PrismaService } from 'src/prisma/prisma.service';
import { UserWithCountry } from 'src/users/types';
import { getCommonMergeFields } from './constants/country-merge-fields';
import { CountrySpecificFields, SocketlabsEmailTemplate } from './types';

@Injectable()
export class SocketlabsService {
  private socketlabs: SocketLabsClient;
  private testRecipientEmail: string;
  private isEmailActivated: boolean;

  constructor(
    configService: ConfigService,
    private readonly prismaService: PrismaService,
  ) {
    this.socketlabs = new SocketLabsClient(
      parseInt(configService.get('SOCKETLABS_SERVER_ID')),
      configService.get('SOCKETLABS_INJECTION_API_KEY'),
    );

    this.testRecipientEmail =
      configService.get('STAGING_RECIPIENT_EMAIL') ?? '';

    this.isEmailActivated = configService.get('SEND_EMAILS') === 'true';
  }

  handleError(error: any, transactionName: string) {
    Sentry.withScope((scope) => {
      scope.setTransactionName(transactionName);
      Sentry.captureException(error);
    });

    console.log(`SocketLabs ${transactionName} - ERROR:`, error);

    return;
  }

  /**
   * Sends a notification email to developers/team about system errors or important events
   * @param recipientEmail - Email address to send notification to
   * @param options - Email options including subject, mergeData, user for country-specific fields, etc.
   * @returns Promise that resolves when email is sent
   */
  async notifyDeveloperEmail(
    recipientEmail: string,
    options?: {
      subject?: string;
      mergeData?: Record<string, any>;
      templateId?: number;
      fromEmail?: string;
      fromName?: string;
      bcc?: string | null;
      user?: User | UserWithCountry; // Optional user for country-specific fields
    },
  ) {
    try {
      const {
        subject = notifyDeveloperEmail.subject,
        mergeData = {},
        templateId: providedTemplateId = notifyDeveloperEmail.templateId.US, // Default template ID for developer notifications
        fromEmail = notifyDeveloperEmail.fromEmail,
        fromName = notifyDeveloperEmail.fromName,
        bcc = notifyDeveloperEmail.bcc,
        user,
      } = options || {};

      // Get country-specific fields if user is provided
      let countrySpecificFields: CountrySpecificFields = {};

      if (user) {
        try {
          const { commonMergeFields, replyTo, templateId } =
            await this.getCountrySpecificFields(user, notifyDeveloperEmail);
          countrySpecificFields = {
            commonMergeFields,
            replyTo,
            templateId,
          };
        } catch (error) {
          // If country-specific fields fail, log but continue with defaults
          this.handleError(
            error,
            'SocketLabs: Notify Developer Email - Country Fields',
          );
        }
      }

      // Normalize commonMergeFields to an object to prevent TypeError when spreading
      const commonMergeFields = countrySpecificFields.commonMergeFields || {};

      return await this.sendEmail(recipientEmail, {
        subject,
        templateId: countrySpecificFields.templateId || providedTemplateId,
        mergeData: {
          ...commonMergeFields,
          ...mergeData,
        },
        fromEmail,
        fromName,
        replyTo: countrySpecificFields.replyTo,
        bcc,
      });
    } catch (error) {
      return this.handleError(error, 'SocketLabs: Notify Developer Email');
    }
  }

  async sendEmail(
    recipientEmail: string,
    {
      subject = 'Sending A Test Message',
      templateId = 2, // 2 === Generic template on SocketLabs
      mergeData = {},
      fromEmail = 'support@notifications.prontopilates.com',
      fromName = 'Pronto Pilates Support',
      replyTo = 'team@notifications.prontopilates.com',
      bcc = null,
    } = {},
  ): Promise<any> {
    try {
      const globalMergeData = [];

      Object.keys(mergeData).forEach((key) => {
        globalMergeData.push(new MergeData(key, mergeData[key]));
      });

      // Override recipient during testing
      let recipient = recipientEmail;
      if (this.testRecipientEmail) {
        recipient = this.testRecipientEmail;
      }

      // This was necessary, otherwise SocketLabs would throw an error
      const replyToAddress = new EmailAddress(replyTo, 'Pronto Pilates Team');

      const message: any = {
        to: recipient,
        from: {
          emailAddress: fromEmail,
          friendlyName: fromName,
        },
        replyTo: replyToAddress,
        subject,
        apiTemplate: templateId,
        messageType: 'bulk', // Merge Data only works on "bulk" email type
        globalMergeData,
      };

      if (bcc) {
        message.bcc = bcc;
      }

      if (this.isEmailActivated) {
        const res = await this.socketlabs.send(message);

        // EXAMPLE RESPONSE:
        // SendResponse {
        //   transactionReceipt: null,
        //   addressResults: null,
        //   result: { name: 'Success', value: 2, message: 'Successful send of message' },
        //   responseMessage: 'Successful send of message'
        // }

        return res.result;
      } else {
        console.log('Simulating Email: ', message);
        return message;
      }
    } catch (error) {
      return this.handleError(error, 'SocketLabs: Send Email');
    }
  }

  async getCountryForUser(user: User | UserWithCountry): Promise<Country> {
    if ('country' in user && user.country) {
      return user.country;
    }

    return this.prismaService.country.findUnique({
      where: { id: user.country_id },
    });
  }

  async sendWelcomeEmail(
    user: User | UserWithCountry,
    args: { studio_name: string },
  ) {
    try {
      const { commonMergeFields, replyTo, templateId } =
        await this.getCountrySpecificFields(user, welcomeEmail);

      return await this.sendEmail(user.email, {
        ...welcomeEmail,
        mergeData: {
          studio: args.studio_name,
          member_first_name: user.first_name,
          ...commonMergeFields,
        },
        replyTo,
        templateId,
      });
    } catch (error) {
      return this.handleError(error, 'SocketLabs: Welcome Email');
    }
  }

  async sendPasswordResetEmail(
    user: User | UserWithCountry,
    args: { reset_link: string },
  ) {
    try {
      const { commonMergeFields, replyTo, templateId, country } =
        await this.getCountrySpecificFields(user, resetPasswordEmail);

      const regionalUrls = country.regional_urls as RegionalUrls;
      const support_link =
        regionalUrls.help_center_url ??
        'https://pronto-help.freshdesk.com/support/solutions';

      return await this.sendEmail(user.email, {
        ...resetPasswordEmail,
        mergeData: {
          reset_link: args.reset_link,
          support_link,
          ...commonMergeFields,
        },
        replyTo,
        templateId,
      });
    } catch (error) {
      return this.handleError(error, 'SocketLabs: Password Reset Email');
    }
  }

  async sendPaymentFailedEmail(
    user: User | UserWithCountry,
    args: { cta_link: string },
  ) {
    try {
      const { commonMergeFields, replyTo, templateId } =
        await this.getCountrySpecificFields(user, paymentFailedEmail);

      return await this.sendEmail(user.email, {
        ...paymentFailedEmail,
        mergeData: {
          member_first_name: user.first_name,
          cta_link: args.cta_link,
          ...commonMergeFields,
        },
        replyTo,
        templateId,
      });
    } catch (error) {
      return this.handleError(error, 'SocketLabs: Payment Failed Email');
    }
  }

  async sendWaitlistJoinedEmail(
    user: User | UserWithCountry,
    args: {
      event_name: string;
      event_start: string;
      studio_name: string;
      studio_address: string;
      cta_link: string;
    },
  ) {
    try {
      const { commonMergeFields, replyTo, templateId } =
        await this.getCountrySpecificFields(user, watilistSuccessEmail);

      return await this.sendEmail(user.email, {
        ...watilistSuccessEmail,
        mergeData: {
          member_first_name: user.first_name,
          event_name: args.event_name,
          event_start: args.event_start,
          studio_name: args.studio_name,
          studio_address: args.studio_address,
          cta_link: args.cta_link,
          ...commonMergeFields,
        },
        replyTo,
        templateId,
      });
    } catch (error) {
      return this.handleError(error, 'SocketLabs: Waitlist Joined Email');
    }
  }

  async sendBookingSuccessEmail(
    user: User | UserWithCountry,
    args: {
      event_name: string;
      event_start: string;
      studio_name: string;
      studio_address: string;
      cta_link: string;
      map_url: string;
      cta_studio_details: string;
    },
  ) {
    try {
      const { commonMergeFields, replyTo, templateId } =
        await this.getCountrySpecificFields(user, bookingSuccessEmail);

      return await this.sendEmail(user.email, {
        ...bookingSuccessEmail,
        subject: `${args.event_name} Confirmed!`,
        mergeData: {
          member_first_name: user.first_name,
          cta_link: args.cta_link,
          event_name: args.event_name,
          event_start: args.event_start,
          studio_name: args.studio_name,
          studio_address: args.studio_address,
          map_url: args.map_url,
          cta_studio_details: args.cta_studio_details,
          ...commonMergeFields,
        },
        replyTo,
        templateId,
      });
    } catch (error) {
      return this.handleError(error, 'SocketLabs: Booking Success Email');
    }
  }

  async sendReferralCreditsGivenEmail(
    user: User | UserWithCountry,
    args: {
      invitee_full_name: string;
      invitee_first_name: string;
      cta_link: string;
    },
  ) {
    try {
      const { commonMergeFields, replyTo, templateId } =
        await this.getCountrySpecificFields(user, referralCreditsGivenEmail);

      return await this.sendEmail(user.email, {
        ...referralCreditsGivenEmail,
        mergeData: {
          member_first_name: user.first_name,
          invitee_full_name: args.invitee_full_name,
          invitee_first_name: args.invitee_first_name,
          cta_link: args.cta_link,
          ...commonMergeFields,
        },
        replyTo,
        templateId,
      });
    } catch (error) {
      return this.handleError(
        error,
        'SocketLabs: Referral Credits Given Email',
      );
    }
  }

  async sendBookingCancelEmail(
    user: User | UserWithCountry,
    args: {
      studio_name: string;
      date_time: string;
    },
  ) {
    try {
      const { commonMergeFields, replyTo, templateId } =
        await this.getCountrySpecificFields(user, bookingCancelEmail);

      return await this.sendEmail(user.email, {
        ...bookingCancelEmail,
        mergeData: {
          member_first_name: user.first_name,
          studio: args.studio_name,
          date_time: args.date_time,
          ...commonMergeFields,
        },
        replyTo,
        templateId,
      });
    } catch (error) {
      return this.handleError(error, 'SocketLabs: Booking Cancel Email');
    }
  }

  async sendWaitlistPromotionEmail(
    user: User | UserWithCountry,
    args: {
      event_name: string;
      event_start: string;
      studio_name: string;
      studio_address: string;
      cta_link: string;
    },
  ) {
    try {
      const { commonMergeFields, replyTo, templateId } =
        await this.getCountrySpecificFields(user, watilistPromotionEmail);

      return await this.sendEmail(user.email, {
        ...watilistPromotionEmail,
        mergeData: {
          member_first_name: user.first_name,
          event_name: args.event_name,
          event_start: args.event_start,
          studio_name: args.studio_name,
          studio_address: args.studio_address,
          cta_link: args.cta_link,
          ...commonMergeFields,
        },
        replyTo,
        templateId,
      });
    } catch (error) {
      return this.handleError(error, 'SocketLabs: Waitlist Promotion Email');
    }
  }

  async sendEmailUpdateKisiEmail(
    user: User | UserWithCountry,
    args: { new_email_address: string },
  ) {
    try {
      const { commonMergeFields, replyTo, templateId, country } =
        await this.getCountrySpecificFields(user, emailUpdateKisiEmail);

      const regionalUrls = country.regional_urls as RegionalUrls;
      const support_link =
        regionalUrls.help_center_url ??
        'https://pronto-help.freshdesk.com/support/solutions';

      return await this.sendEmail(user.email, {
        ...emailUpdateKisiEmail,
        mergeData: {
          member_first_name: user.first_name,
          new_email_address: args.new_email_address,
          support_link,
          ...commonMergeFields,
        },
        replyTo,
        templateId,
      });
    } catch (error) {
      return this.handleError(error, 'SocketLabs: Email Update Kisi Email');
    }
  }

  async sendInstantPlanChangeEmail(
    user: User | UserWithCountry,
    args: {
      new_plan: string;
      plan_period: string;
      cta_link: string;
    },
  ) {
    try {
      const { commonMergeFields, replyTo, templateId } =
        await this.getCountrySpecificFields(user, instantChangePlanEmail);

      return await this.sendEmail(user.email, {
        ...instantChangePlanEmail,
        mergeData: {
          member_first_name: user.first_name,
          new_plan: args.new_plan,
          plan_period: args.plan_period,
          cta_link: args.cta_link,
          ...commonMergeFields,
        },
        replyTo,
        templateId,
      });
    } catch (error) {
      return this.handleError(error, 'SocketLabs: Instant Plan Change Email');
    }
  }

  async sendScheduledPlanChangeEmail(
    user: User | UserWithCountry,
    args: {
      new_plan_start_date: string;
      new_plan: string;
      plan_period: string;
      cta_link: string;
    },
  ) {
    try {
      const { commonMergeFields, replyTo, templateId } =
        await this.getCountrySpecificFields(user, scheduledChangePlanEmail);

      return await this.sendEmail(user.email, {
        ...scheduledChangePlanEmail,
        mergeData: {
          member_first_name: user.first_name,
          new_plan_start_date: args.new_plan_start_date,
          new_plan: args.new_plan,
          plan_period: args.plan_period,
          cta_link: args.cta_link,
          ...commonMergeFields,
        },
        replyTo,
        templateId,
      });
    } catch (error) {
      return this.handleError(error, 'SocketLabs: Scheduled Plan Change Email');
    }
  }

  async sendCancelScheduledChangeEmail(
    user: User | UserWithCountry,
    args: { scheduled_changes: string },
  ) {
    try {
      const { commonMergeFields, replyTo, templateId } =
        await this.getCountrySpecificFields(user, cancelScheduledChangeEmail);

      return await this.sendEmail(user.email, {
        ...cancelScheduledChangeEmail,
        mergeData: {
          member_first_name: user.first_name,
          scheduled_changes: args.scheduled_changes,
          ...commonMergeFields,
        },
        replyTo,
        templateId,
      });
    } catch (error) {
      return this.handleError(
        error,
        'SocketLabs: Cancel Scheduled Change Email',
      );
    }
  }

  async sendPauseStartEmail(
    user: User | UserWithCountry,
    args: {
      pause_start_date: string;
      pause_resume_date: string;
      cta_link: string;
    },
  ) {
    try {
      const { commonMergeFields, replyTo, templateId } =
        await this.getCountrySpecificFields(user, pauseStartEmail);

      return await this.sendEmail(user.email, {
        ...pauseStartEmail,
        mergeData: {
          member_first_name: user.first_name,
          pause_start_date: args.pause_start_date,
          pause_resume_date: args.pause_resume_date,
          cta_link: args.cta_link,
          ...commonMergeFields,
        },
        replyTo,
        templateId,
      });
    } catch (error) {
      return this.handleError(error, 'SocketLabs: Pause Start Email');
    }
  }

  async sendPauseEndedEmail(
    user: User | UserWithCountry,
    args: { cta_link: string },
  ) {
    try {
      const { commonMergeFields, replyTo, templateId } =
        await this.getCountrySpecificFields(user, pauseEndedEmail);

      return await this.sendEmail(user.email, {
        ...pauseEndedEmail,
        mergeData: {
          member_first_name: user.first_name,
          cta_link: args.cta_link,
          ...commonMergeFields,
        },
        replyTo,
        templateId,
      });
    } catch (error) {
      return this.handleError(error, 'SocketLabs: Pause Ended Email');
    }
  }

  async sendPaymentOutstandingEmail(
    user: User | UserWithCountry,
    args: {
      pause_start_date: string;
      pause_resume_date: string;
      cta_link: string;
    },
  ) {
    try {
      const { commonMergeFields, replyTo, templateId } =
        await this.getCountrySpecificFields(user, paymentOutstandingEmail);

      return await this.sendEmail(user.email, {
        ...paymentOutstandingEmail,
        mergeData: {
          member_first_name: user.first_name,
          pause_start_date: args.pause_start_date,
          pause_resume_date: args.pause_resume_date,
          cta_link: args.cta_link,
          ...commonMergeFields,
        },
        replyTo,
        templateId,
      });
    } catch (error) {
      return this.handleError(error, 'SocketLabs: Payment Outstanding Email');
    }
  }

  async sendScheduledPauseEndedEmail(
    user: User | UserWithCountry,
    args: {
      pause_start_date: string;
      pause_resume_date: string;
      cta_link: string;
    },
  ) {
    try {
      const { commonMergeFields, replyTo, templateId } =
        await this.getCountrySpecificFields(user, scheduledPauseEndedEmail);

      return await this.sendEmail(user.email, {
        ...scheduledPauseEndedEmail,
        mergeData: {
          member_first_name: user.first_name,
          pause_start_date: args.pause_start_date,
          pause_resume_date: args.pause_resume_date,
          cta_link: args.cta_link,
          ...commonMergeFields,
        },
        replyTo,
        templateId,
      });
    } catch (error) {
      return this.handleError(error, 'SocketLabs: Scheduled Pause Ended Email');
    }
  }

  async sendPauseScheduledEmail(
    user: User | UserWithCountry,
    args: {
      pause_start_date: string;
      pause_resume_date: string;
      cta_link: string;
      subject: string;
    },
  ) {
    try {
      const { commonMergeFields, replyTo, templateId } =
        await this.getCountrySpecificFields(user, pauseScheduledEmail);

      return await this.sendEmail(user.email, {
        ...pauseScheduledEmail,
        subject: args.subject,
        mergeData: {
          member_first_name: user.first_name,
          pause_start_date: args.pause_start_date,
          pause_resume_date: args.pause_resume_date,
          cta_link: args.cta_link,
          subject: args.subject,
          ...commonMergeFields,
        },
        replyTo,
        templateId,
      });
    } catch (error) {
      return this.handleError(error, 'SocketLabs: Pause Scheduled Email');
    }
  }

  async sendBookingsCancelledEmail(
    removedBookings: BookingWithUserAndStudio[],
    emailTemplate: SocketlabsEmailTemplate,
  ) {
    try {
      if (!removedBookings?.length) {
        return;
      }

      const { commonMergeFields, replyTo, templateId } =
        await this.getCountrySpecificFields(
          removedBookings[0].user,
          emailTemplate,
        );

      const cancelledClassesList =
        removedBookings.reduce(
          (acc: string, removedBooking: BookingWithUserAndStudio) => {
            // Generate the zoned date for the cancelled class
            const removedBookingZonedDate = toZonedTime(
              removedBooking.date,
              removedBooking.studio.timezone,
            );

            // Append the formatted date to the cancelled classes list
            const formattedDate = `${format(removedBookingZonedDate, 'iii. do MMM.')} at ${format(removedBookingZonedDate, 'p')} in ${removedBooking.studio.name}`;
            return acc + `<li>${formattedDate}</li>`;
          },
          '<ul>',
        ) + '</ul>';

      return await this.sendEmail(removedBookings[0].user.email, {
        ...emailTemplate,
        mergeData: {
          member_first_name: removedBookings[0].user.first_name,
          cancelled_classes: cancelledClassesList,
          ...commonMergeFields,
        },
        replyTo,
        templateId,
      });
    } catch (error) {
      return this.handleError(error, 'SocketLabs: Bookings Cancelled Email');
    }
  }

  async sendClassInvitationAcceptedEmail(
    user: User | UserWithCountry,
    args: {
      member_first_name: string;
      invitee_first_name: string;
      class_time: string;
      class_date: string;
      studio_name: string;
      studio_address: string;
      cta_link: string;
    },
  ) {
    try {
      const { commonMergeFields, replyTo, templateId } =
        await this.getCountrySpecificFields(user, classInvitationAcceptedEmail);

      return await this.sendEmail(user.email, {
        ...classInvitationAcceptedEmail,
        mergeData: {
          member_first_name: user.first_name,
          invitee_first_name: args.invitee_first_name,
          class_time: args.class_time,
          class_date: args.class_date,
          studio_name: args.studio_name,
          studio_address: args.studio_address,
          cta_link: args.cta_link,
          ...commonMergeFields,
        },
        replyTo,
        templateId,
      });
    } catch (error) {
      return this.handleError(
        error,
        'SocketLabs: Class Invitation Accepted Email',
      );
    }
  }
  async sendNoCreditsEmail(user: UserWithCountry) {
    try {
      const { commonMergeFields, replyTo, templateId, country } =
        await this.getCountrySpecificFields(user, noCreditsEmail);

      const regionalUrls = country.regional_urls as RegionalUrls;

      return await this.sendEmail(user.email, {
        ...noCreditsEmail,
        mergeData: {
          member_first_name: user.first_name,
          cms_pricing_link: regionalUrls.pricing_url,
          ...commonMergeFields,
        },
        replyTo,
        templateId,
      });
    } catch (error) {
      return this.handleError(error, 'SocketLabs: No Credits Email');
    }
  }

  async requestSupportFollowUpEmail(
    recipientEmail: string,
    options?: {
      subject?: string;
      mergeData?: Record<string, any>;
      templateId?: number;
      fromEmail?: string;
      fromName?: string;
      bcc?: string | null;
      user?: User | UserWithCountry; // Optional user for country-specific fields
    },
  ) {
    try {
      const {
        subject = requestSupportFollowUpEmail.subject,
        mergeData = {},
        templateId: providedTemplateId = requestSupportFollowUpEmail.templateId.US, // Default template ID
        fromEmail = requestSupportFollowUpEmail.fromEmail,
        fromName = requestSupportFollowUpEmail.fromName,
        bcc = requestSupportFollowUpEmail.bcc,
        user,
      } = options || {};

      // Get country-specific fields if user is provided
      let countrySpecificFields: CountrySpecificFields = {};

      if (user) {
        try {
          const { commonMergeFields, replyTo, templateId } =
            await this.getCountrySpecificFields(user, requestSupportFollowUpEmail);
          countrySpecificFields = {
            commonMergeFields,
            replyTo,
            templateId,
          };
        } catch (error) {
          // If country-specific fields fail, log but continue with defaults
          this.handleError(
            error,
            'SocketLabs: Request Support Follow Up Email - Country Fields',
          );
        }
      }

      // Normalize commonMergeFields to an object to prevent TypeError when spreading
      const commonMergeFields = countrySpecificFields.commonMergeFields || {};

      return await this.sendEmail(recipientEmail, {
        subject,
        templateId: countrySpecificFields.templateId || providedTemplateId,
        mergeData: {
          ...commonMergeFields,
          ...mergeData,
        },
        fromEmail,
        fromName,
        replyTo: countrySpecificFields.replyTo,
        bcc,
      });
    } catch (error) {
      return this.handleError(error, 'SocketLabs: Request Support Follow Up Email');
    }
  }

  async getCountrySpecificFields(
    user: User | UserWithCountry,
    emailTemplate?: SocketlabsEmailTemplate,
  ) {
    const country = await this.getCountryForUser(user);
    const commonMergeFields = getCommonMergeFields(country);
    const replyTo =
      countryReplyEmailMetrics[country.country_code.toUpperCase()];

    let templateId: number | undefined;

    if (emailTemplate?.templateId) {
      templateId = emailTemplate.templateId[country.country_code.toUpperCase()];
    }

    return {
      commonMergeFields,
      replyTo,
      templateId,
      country,
    };
  }
}
