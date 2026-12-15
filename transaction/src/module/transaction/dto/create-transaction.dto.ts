import { ApiProperty } from '@nestjs/swagger';
import {
  IsEnum,
  IsString,
  ValidateIf,
  Matches,
  IsUUID,
} from 'class-validator';
import { Expose } from 'class-transformer';
import { TransactionType } from '../transaction.types.js';

export class CreateTransactionDto {
  @ApiProperty({
    description: 'Идентификатор пользователя',
    type: String,
  })
  @IsUUID('4', {
    message: 'Идентификатор пользователя должен быть корректным UUID',
  })
  @Expose()
  userId: string;

  @ApiProperty({
    description: 'Сумма в копейках',
    type: String,
  })
  @IsString()
  @Matches(/^[1-9]\d*$/, {
    message: 'Сумма должна быть положительным целым числом в копейках',
  })
  @Expose()
  amount: string;

  @ApiProperty({
    description: 'Тип транзакции',
    enum: TransactionType,
  })
  @Expose()
  @IsEnum(TransactionType)
  transactionType: TransactionType;

  @ApiProperty({
    description: 'Идентификатор получателя, если это перевод средств',
    type: String,
    required: false,
  })
  @ValidateIf((dto) => dto.transactionType === TransactionType.TRANSFER)
  @IsUUID('4', {
    message: 'Идентификатор получателя должен быть корректным UUID',
  })
  @Expose()
  recipient?: string;
}
