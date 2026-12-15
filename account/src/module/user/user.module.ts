import { Module } from '@nestjs/common';
import { UserService } from './user.service.js';
import { UserController } from './user.controller.js';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserEntity } from './entities/user.entity.js';
import { DatabaseModule } from '../database/database.module.js';
import { UserRepository } from './user.repository.js';
import { RedisModule } from '../../config/redis/redis.module.js';
import { KafkaModule } from '../../config/kafka/kafka.module.js';
import { UserKafkaController } from './user.kafka-controller.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserEntity]),
    DatabaseModule,
    RedisModule,
    KafkaModule,
  ],
  providers: [UserService, UserRepository],
  controllers: [UserController, UserKafkaController],
})
export class UserModule {}
