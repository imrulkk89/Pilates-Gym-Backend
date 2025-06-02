import * as Sentry from '@sentry/nestjs';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';
import { ValidationPipe } from '@nestjs/common';
import { useContainer } from 'class-validator';

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.SENTRY_ENV,
  maxValueLength: 10000,

  // Performance Monitoring
  tracesSampleRate: 1.0, //  Capture 100% of the transactions

  // Beta feature - logs
  _experiments: { enableLogs: true },
  integrations: [
    // send console.log, console.error, and console.warn calls as logs to Sentry
    Sentry.consoleLoggingIntegration({ levels: ['log', 'error', 'warn'] }),
  ],
});

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Config setup
  const configService = app.get(ConfigService);

  app.enableCors({
    origin: true,
  });

  app.useGlobalPipes(new ValidationPipe({ transform: true }));
  useContainer(app.select(AppModule), { fallbackOnErrors: true });

  const port = configService.get('PORT');
  await app.listen(port);

  //To handle shutdown signal properly and close the app gracefully
  process.on('SIGINT', async () => {
    await app.close();
    process.exit(0);
  });

  process.on('SIGTERM', async () => {
    await app.close();
    process.exit(0);
  });
}

bootstrap();
