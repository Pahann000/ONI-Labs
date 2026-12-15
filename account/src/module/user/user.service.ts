import * as crypto from 'node:crypto';
import * as argon from 'argon2';
import {
  Injectable,
  ConflictException,
  NotFoundException,
  Inject,
} from '@nestjs/common';

import {
  BalanceChangedStatus,
  EventBalanceChangedData,
  EventNameEnum,
  EventTransactionSavedData,
  TransactionType,
} from './user.types.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { UserRepository } from './user.repository.js';
import { UserDto } from './dto/user.dto.js';
import GetUsersFilterDto from './dto/get-users-filter.dto.js';
import { SignInDto } from './dto/sign-in.dto.js';

import { REDIS_TOKEN } from '../../config/redis/redis.constant.js';
import { Redis } from 'ioredis';
import { KafkaService } from '../../config/kafka/kafka.service.js';

@Injectable()
export class UserService {
  constructor(
    @Inject(REDIS_TOKEN) private readonly redis: Redis,
    private readonly userRepository: UserRepository,
    private readonly kafkaService: KafkaService,
  ) {}

  async create(user: CreateUserDto): Promise<void> {
    const userExist = await this.userRepository.checkExistUser({
      phone: user.phone,
      login: user.login,
    });

    if (userExist) {
      throw new ConflictException('User already exist');
    }

    const salt = crypto.randomBytes(32);

    const hash = await argon.hash(user.password, { salt });

    const { password, ...profile } = user;
    await this.userRepository.createUser({
      passwordHash: hash,
      passwordSalt: salt.toString('hex'),
      ...profile,
    });
  }

  async changeBalance(params: EventTransactionSavedData): Promise<void> {
    const { userId, amount, transactionType, transactionId, recipient } = params;

    let status = BalanceChangedStatus.FAILED;
    const validType = transactionType === TransactionType.DEPOSIT ||
      transactionType === TransactionType.WITHDRAWL;
    if (validType && /^[1-9]\d*$/.test(amount) &&
        (!recipient || (transactionType === TransactionType.WITHDRAWL &&
          recipient !== userId && await this.userRepository.findById(recipient)))) {
      const delta = transactionType === TransactionType.DEPOSIT ? amount : '-' + amount;
      if (await this.userRepository.changeBalance({ userId, balance: delta })) {
        status = BalanceChangedStatus.COMPLETED;
      }
    }
    const data: EventBalanceChangedData = {
      transactionId, status,
      ...(status === BalanceChangedStatus.COMPLETED && { recipient, amount }),
    };
    await this.kafkaService.produce({ eventName: EventNameEnum.BalanceChanged, data });
  }

  async verification({ login, password }: SignInDto): Promise<boolean> {
    const user = await this.userRepository.findByLogin(login);
    if (!user) {
      throw new NotFoundException('User not found');
    }

    return argon.verify(user.passwordHash, password);
  }

  async findAll(getUserFilterDto: GetUsersFilterDto): Promise<{
    items: UserDto[];
    total: number;
  }> {
    const { items: users, total } =
      await this.userRepository.findAndCount(getUserFilterDto);
    const dtos = users.map((user) => new UserDto(user));
    return {
      items: dtos,
      total,
    };
  }

  async findOne(id: string) {
    const user = await this.userRepository.findById(id);
    if (!user) throw new NotFoundException('User not found');
    return new UserDto(user);
  }

  async update(id: string, dto: UpdateUserDto) {
    const user = await this.findOne(id);
    const { password, ...profile } = dto;
    const { login, phone } = profile;
    if (login !== undefined && login !== user.login && await this.userRepository.findByLogin(login)) {
      throw new ConflictException('Login already exists');
    }
    if (phone !== undefined && phone !== user.phone &&
        (await this.userRepository.findAndCount({ phones: [phone] })).total) {
      throw new ConflictException('Phone already exists');
    }
    const salt = crypto.randomBytes(32);
    if (login !== undefined && login !== user.login) await this.redis.del(user.login);
    await this.userRepository.updateUser({
      ...profile, userId: id,
      ...(password !== undefined && {
        passwordHash: await argon.hash(password, { salt }),
        passwordSalt: salt.toString('hex'),
      }),
    });
  }

  async remove(id: string) {
    const user = await this.userRepository.findById(id);

    if (user) {
      await this.redis.del(user.login);
    }
    return this.userRepository.deleteUser(id);
  }
}
