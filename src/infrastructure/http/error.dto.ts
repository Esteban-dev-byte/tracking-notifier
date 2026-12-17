import { ApiProperty } from '@nestjs/swagger';

class ErrorBody {
  @ApiProperty() code!: string;
  @ApiProperty() message!: string;
  @ApiProperty({ type: [String] }) details!: string[];
  @ApiProperty() requestId!: string;
}

export class ErrorResponse {
  @ApiProperty() error!: ErrorBody;
}
