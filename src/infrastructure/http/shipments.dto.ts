import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsISO8601, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { SHIPMENT_STATUSES, ShipmentStatus } from '../../domain/shipment-status';

const DATE_WITH_TIME_ZONE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;

// `estado`, `fechaEvento` and `observacion` are names fixed by the API contract.

export class RegisterEventRequest {
  @ApiProperty({ format: 'uuid', example: '3f0c1b52-8c1e-4b8e-9a52-0d6f1c8a7e11' })
  @IsUUID()
  eventId!: string;

  @ApiProperty({ enum: SHIPMENT_STATUSES })
  @IsIn(SHIPMENT_STATUSES)
  estado!: ShipmentStatus;

  @ApiProperty({ format: 'date-time', example: '2026-01-15T10:30:00-05:00' })
  @IsISO8601({ strict: true })
  @Matches(DATE_WITH_TIME_ZONE, { message: 'fechaEvento must include time and time zone' })
  fechaEvento!: string;

  @ApiPropertyOptional({ type: String, maxLength: 500, example: 'Entrega programada' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  // PostgreSQL does not accept the null character in text columns.
  @Matches(/^[^\0]*$/, { message: 'observacion contains characters that are not allowed' })
  observacion?: string | null;
}

export class RegisterEventResponse {
  @ApiProperty({ format: 'uuid' }) eventId!: string;
  @ApiProperty({ description: 'true if the event had already been received' }) duplicate!: boolean;
}

export class EventResponse {
  @ApiProperty({ format: 'uuid' }) eventId!: string;
  @ApiProperty({ enum: SHIPMENT_STATUSES }) estado!: ShipmentStatus;
  @ApiProperty() fechaEvento!: Date;
  @ApiProperty({ type: String, nullable: true }) observacion!: string | null;
}

export class ShipmentHistoryResponse {
  @ApiProperty() trackingNumber!: string;
  @ApiProperty({ enum: SHIPMENT_STATUSES }) currentStatus!: ShipmentStatus;
  @ApiProperty({ type: [EventResponse] }) events!: EventResponse[];
}
