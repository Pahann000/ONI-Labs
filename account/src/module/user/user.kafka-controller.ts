import { Controller } from '@nestjs/common';
import { UserService } from './user.service.js';
import { EventPattern, Payload } from '@nestjs/microservices';
import { EventNameEnum, type EventTransactionSavedData } from './user.types.js';

@Controller()
export class UserKafkaController {
  constructor(private readonly userService: UserService) {}

  @EventPattern(EventNameEnum.TransactionSaved)
  async handleBalanceChanged(
    @Payload() message: EventTransactionSavedData,
  ): Promise<void> {
    await this.userService.changeBalance(message);
  }
}
