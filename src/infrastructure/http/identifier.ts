import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

const IDENTIFIER = /^[A-Za-z0-9_-]{1,64}$/;

export const isIdentifier = (value: unknown): value is string =>
  typeof value === 'string' && IDENTIFIER.test(value);

@Injectable()
export class TrackingNumberPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!isIdentifier(value)) {
      throw new BadRequestException(
        'trackingNumber allows up to 64 letters, numbers, hyphens and underscores',
      );
    }
    return value;
  }
}
