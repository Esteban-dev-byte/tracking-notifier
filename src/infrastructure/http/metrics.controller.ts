import { Controller, Get, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { AppMetrics } from '../metrics/app-metrics';

@ApiTags('Health')
@Controller('metrics')
export class MetricsController {
  constructor(private readonly metrics: AppMetrics) {}

  @Get()
  @ApiOperation({ summary: 'Metrics in Prometheus format' })
  read(@Req() request: Request, @Res() response: Response): void {
    this.metrics.writeTo(request, response);
  }
}
