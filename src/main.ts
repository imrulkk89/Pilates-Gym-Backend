import * as Sentry from '@sentry/nestjs';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';
import { ValidationPipe } from '@nestjs/common';
import { useContainer } from 'class-validator';

// Initialize Sentry ASAP (before anything async runs)
Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.CURRENT_ENV,
  maxValueLength: 10000,
  tracesSampleRate: 1.0,
  _experiments: { enableLogs: true },
  integrations: [
    Sentry.consoleLoggingIntegration({ levels: ['log', 'error', 'warn'] }),
  ],
});

// Catch anything that slips past Nest handlers
process.on('unhandledRejection', (reason: any, _p) => {
  const err = reason instanceof Error
    ? reason
    : new Error(`UnhandledRejection: ${JSON.stringify(reason)}`);
  // eslint-disable-next-line no-console
  console.error(err);
  try { Sentry.captureException(err); } catch {}
  if (process.env.NODE_ENV === 'production') {
    // ensure Sentry events are sent before shutdown
    void Sentry.flush(2000)
      .finally(() => process.exit(1));
  }
});

process.on('uncaughtException', (err: any) => {
  // eslint-disable-next-line no-console
  console.error(err);
  try { Sentry.captureException(err); } catch {}
  if (process.env.NODE_ENV === 'production') {
    // ensure Sentry events are sent before shutdown
    void Sentry.flush(2000)
      .finally(() => process.exit(1));
  }
});

async function bootstrap() {
  try {
    const app = await NestFactory.create(AppModule, {
      // buffer logs during init so early errors aren’t lost
      bufferLogs: true,
    });

    // Config setup
    const configService = app.get(ConfigService);


    app.enableCors({ origin: true });

    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,          // drop unknown fields
        forbidUnknownValues: false,
      }),
    );

    // let class-validator resolve DI providers (custom validators, etc.)
    useContainer(app.select(AppModule), { fallbackOnErrors: true });

    // Ensure Nest closes cleanly so cron/DB connections exit gracefully
    app.enableShutdownHooks();

    const port = configService.get<number>('PORT') ?? 3000;
    await app.listen(port);
    // eslint-disable-next-line no-console
    console.log(`[Nest] Listening on :${port}`);
  } catch (e: any) {
    const err = e instanceof Error ? e : new Error(JSON.stringify(e));
    // eslint-disable-next-line no-console
    console.error('Bootstrap failed', err);
    try { Sentry.captureException(err); } catch {}
    if (process.env.NODE_ENV === 'production') {
      try { await Sentry.flush(2000); } catch {}
    }
    process.exit(1);
  }
}

bootstrap();
