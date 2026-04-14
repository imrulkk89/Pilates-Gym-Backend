import { forwardRef, Inject, Injectable } from '@nestjs/common';
import { Expo, ExpoPushMessage } from 'expo-server-sdk';
import * as Sentry from '@sentry/nestjs';
import { PushToken, Recipient } from './types/push-token';
import { UsersService } from 'src/users/users.service';
import { Notification } from '@prisma/client';

@Injectable()
export class PushService {
  private expo: Expo;

  constructor(
    @Inject(forwardRef(() => UsersService))
    private usersService: UsersService,
  ) {
    // Create a new Expo SDK client
    this.expo = new Expo({
      useFcmV1: true,
    });
  }

  async sendToUser(notification: Notification): Promise<void> {
    const user = await this.usersService.findUserById(notification.user_id);

    if (!user.tokens) return;

    const tokens: PushToken = JSON.parse(user.tokens as string);
    const expoTokens: string[] = Object.values(tokens).flatMap(
      (token) => token.expo_push_token,
    );
    const recipients: Recipient[] = expoTokens.map((token) => ({
      token,
      notificationId: notification.id,
    }));

    const metaData = this.parsePlainObject(notification.meta_data);

    await this.send(
      recipients,
      notification.title,
      notification.description,
      metaData,
    );
  }

  private async send(
    recipients: Recipient[],
    title: string,
    body: string,
    metaData?: Record<string, any>,
  ): Promise<void> {
    const messages: ExpoPushMessage[] = [];

    for (const { token, notificationId } of recipients) {
      // Check that all your push tokens appear to be valid Expo push tokens
      if (!Expo.isExpoPushToken(token)) {
        console.error(`Push token ${token} is not a valid Expo push token`);
        Sentry.getCurrentScope()
          .setTransactionName('Push token')
          .captureException(
            `Push token ${token} is not a valid Expo push token`,
          );
        continue;
      }

      // Construct a message (see https://docs.expo.io/push-notifications/sending-notifications/)
      messages.push({
        to: token,
        sound: 'default',
        title,
        body,
        data: {
          ...(metaData ?? {}),
          notification_id: notificationId,
        },
      });
    }

    // The Expo push notification service accepts batches of notifications so
    // that you don't need to send 1000 requests to send 1000 notifications.
    const chunks = this.expo.chunkPushNotifications(messages);

    // Send the chunks to the Expo push notification service.
    for (const chunk of chunks) {
      try {
        await this.expo.sendPushNotificationsAsync(chunk);
      } catch (error) {
        console.error(error);
        Sentry.getCurrentScope()
          .setTransactionName('Send push notification')
          .captureException(error);
      }
    }
  }

  private parsePlainObject(
    value: unknown,
  ): Record<string, any> | undefined {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, any>;
    }
    return undefined;
  }
}
