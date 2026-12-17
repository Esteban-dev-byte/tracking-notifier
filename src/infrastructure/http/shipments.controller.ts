import { Body, Controller, Get, HttpStatus, Param, Post, Res } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { GetShipmentHistory } from '../../application/use-cases/get-shipment-history';
import { RegisterEvent } from '../../application/use-cases/register-event';
import { ErrorResponse } from './error.dto';
import { TrackingNumberPipe } from './identifier';
import {
  RegisterEventRequest,
  RegisterEventResponse,
  ShipmentHistoryResponse,
} from './shipments.dto';
import { TenantId } from './tenant-id.decorator';

@ApiTags('Shipments')
@ApiHeader({ name: 'X-Tenant-Id', required: true, example: 'acme' })
@ApiResponse({ status: 400, type: ErrorResponse, description: 'Invalid data' })
@Controller('v1/shipments/:trackingNumber')
export class ShipmentsController {
  constructor(
    private readonly registerEvent: RegisterEvent,
    private readonly getShipmentHistory: GetShipmentHistory,
  ) {}

  @Post('events')
  @ApiOperation({ summary: 'Register a status event' })
  @ApiResponse({ status: 201, type: RegisterEventResponse, description: 'Event accepted' })
  @ApiResponse({ status: 200, type: RegisterEventResponse, description: 'Event already received' })
  @ApiResponse({ status: 409, type: ErrorResponse, description: 'Closed shipment or reused id' })
  async register(
    @TenantId() tenantId: string,
    @Param('trackingNumber', TrackingNumberPipe) trackingNumber: string,
    @Body() request: RegisterEventRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<RegisterEventResponse> {
    const { duplicate } = await this.registerEvent.execute({
      tenantId,
      trackingNumber,
      eventId: request.eventId,
      status: request.estado,
      occurredAt: new Date(request.fechaEvento),
      note: request.observacion ?? null,
    });
    response.status(duplicate ? HttpStatus.OK : HttpStatus.CREATED);
    return { eventId: request.eventId, duplicate };
  }

  @Get()
  @ApiOperation({ summary: 'Get the current status and the history' })
  @ApiResponse({ status: 200, type: ShipmentHistoryResponse })
  @ApiResponse({ status: 404, type: ErrorResponse, description: 'Unknown or from another tenant' })
  async history(
    @TenantId() tenantId: string,
    @Param('trackingNumber', TrackingNumberPipe) trackingNumber: string,
  ): Promise<ShipmentHistoryResponse> {
    const { currentStatus, events } = await this.getShipmentHistory.execute(
      tenantId,
      trackingNumber,
    );
    return {
      trackingNumber,
      currentStatus,
      events: events.map((event) => ({
        eventId: event.eventId,
        estado: event.status,
        fechaEvento: event.occurredAt,
        observacion: event.note,
      })),
    };
  }
}
