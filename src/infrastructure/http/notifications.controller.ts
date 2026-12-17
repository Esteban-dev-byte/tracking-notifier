import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ConfigureWebhook } from '../../application/use-cases/configure-webhook';
import { ListNotifications } from '../../application/use-cases/list-notifications';
import { ErrorResponse } from './error.dto';
import {
  ConfigureWebhookRequest,
  ListNotificationsQuery,
  NotificationResponse,
  WebhookResponse,
} from './notifications.dto';
import { TenantId } from './tenant-id.decorator';

@ApiTags('Notifications')
@ApiHeader({ name: 'X-Tenant-Id', required: true, example: 'acme' })
@ApiResponse({ status: 400, type: ErrorResponse, description: 'Invalid data' })
@Controller('v1')
export class NotificationsController {
  constructor(
    private readonly configureWebhook: ConfigureWebhook,
    private readonly listNotifications: ListNotifications,
  ) {}

  @Put('webhook')
  @ApiOperation({ summary: 'Set the notification URL of the tenant' })
  @ApiResponse({ status: 200, type: WebhookResponse })
  configure(
    @TenantId() tenantId: string,
    @Body() request: ConfigureWebhookRequest,
  ): Promise<WebhookResponse> {
    return this.configureWebhook.execute(tenantId, request.url);
  }

  @Get('notifications')
  @ApiOperation({ summary: 'List notifications, for example the failed ones' })
  @ApiResponse({ status: 200, type: [NotificationResponse] })
  list(
    @TenantId() tenantId: string,
    @Query() query: ListNotificationsQuery,
  ): Promise<NotificationResponse[]> {
    return this.listNotifications.execute(tenantId, query);
  }
}
