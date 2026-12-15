import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { UserModule } from './user/user.module.js';
import { DatabaseModule } from './database/database.module.js';
import { RedisModule } from '../config/redis/redis.module.js';
import { KafkaModule } from '../config/kafka/kafka.module.js';

@Module({
  imports: [
    UserModule,
    ConfigModule.forRoot(),
    DatabaseModule,
    RedisModule,
    KafkaModule,
  ],
})
export class AppModule {}
