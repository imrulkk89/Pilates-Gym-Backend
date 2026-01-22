import { Controller, Get, HttpException, HttpStatus } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { AppService } from './app.service';
import { AppVersionResponse, ApplicationHealthResponse } from './common/types';
import { ChargebeeService } from './chargebee/chargebee.service';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly chargebeeService: ChargebeeService,
  ) {}

  @Get('app-versions')
  async getAppVersions(): Promise<AppVersionResponse> {
    return this.appService.getAppVersions();
  }

  @Get('chargebee-ssl-test')
  async chargebeeSslTest(): Promise<any> {
    try {
      const result = await this.chargebeeService.sslTest();
      return {
        success: true,
        message: 'SSL test successful',
        data: result,
      };
    } catch (error) {
      // Extract useful error details
      const errorDetails = {
        message: error.message || 'Unknown error',
        type: error.type || error.name || 'Error',
        statusCode: error.http_status_code || error.statusCode || 500,
        apiErrorCode: error.api_error_code,
        errorCode: error.error_code,
        // Include the full error object for debugging
        fullError: JSON.stringify(error, null, 2),
      };

      Sentry.withScope((scope) => {
        scope.setTransactionName('chargebee-ssl-test');
        scope.setContext('error_details', errorDetails);
        Sentry.captureException(error);
      });

      // Throw HttpException to properly return error to client
      // 401 means the SSL test is successful
      // 400 means the SSL test is failed
      throw new HttpException(
        {
          statusCode: errorDetails.statusCode,
          error: errorDetails,
          timestamp: new Date().toISOString(),
          path: '/chargebee-ssl-test',
        },
        errorDetails.statusCode === 401
          ? HttpStatus.OK
          : HttpStatus.BAD_REQUEST,
      );
    }
  }

  @Get()
  getHealthCheck(): ApplicationHealthResponse {
    return this.appService.getApplicationHealth();
  }
}
