import { BadRequestException, ExecutionContext, createParamDecorator } from '@nestjs/common';
import { Request } from 'express';
import { isIdentifier } from './identifier';

/** The API Gateway already authenticated the tenant; only the format is checked here. */
export const TenantId = createParamDecorator((_: unknown, context: ExecutionContext): string => {
  const tenantId = context.switchToHttp().getRequest<Request>().header('X-Tenant-Id');
  if (!isIdentifier(tenantId)) {
    throw new BadRequestException('A valid X-Tenant-Id header is required');
  }
  return tenantId;
});
