import { ApiProperty } from '@nestjs/swagger';
import { Expose } from 'class-transformer';
import { IsEnum, IsString, IsUUID, Matches, IsOptional } from 'class-validator';
import { TransactionType } from '../user.types.js';

export class ChangeBalanceDto {
  @ApiProperty({
    description: 'Идентификатор пользователя',
    required: true,
    type: String,
  })
  @Expose()
  @IsUUID()
  userId: string;

  @ApiProperty({
    description: 'Сумма',
    type: String,
  })
  @IsString()
  @Expose()
  @Matches(/^[1-9]\d*$/)
  amount: string;

  @IsUUID()
  transactionId: string;

  @IsOptional()
  @IsUUID()
  recipient?: string;

  @ApiProperty({
    description: 'Тип транзакции',
    enum: TransactionType,
  })
  @Expose()
  @IsEnum(TransactionType)
  transactionType: TransactionType;
}
