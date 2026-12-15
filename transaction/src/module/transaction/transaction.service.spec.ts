import { Test, TestingModule } from '@nestjs/testing';
import { jest } from '@jest/globals';
import { TransactionService } from './transaction.service.js';
import { TransactionRepository } from './transaction.repository.js';
import { InternalAccountService } from '../../internal/account/account.service.js';
import { KafkaService } from '../../config/kafka/kafka.service.js';
import { EventNameEnum, TransactionType } from './transaction.types.js';
import { CreateTransactionDto } from './dto/create-transaction.dto.js';
import { TransactionEntity } from './entities/transaction.entity.js';
import { mock } from 'jest-mock-extended';

describe('TransactionService', () => {
  let transactionService: TransactionService;
  let kafkaService: KafkaService;
  let transactionRepository: TransactionRepository;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TransactionService,
        {
          provide: TransactionRepository,
          useValue: {
            createTransaction: jest.fn(),
            updateStatus: jest.fn(),
            findByParams: jest.fn(),
          },
        },
        {
          provide: InternalAccountService,
          useValue: mock<InternalAccountService>,
        },
        {
          provide: KafkaService,
          useValue: {
            produce: jest.fn(),
          },
        },
      ],
    }).compile();
    transactionService = module.get(TransactionService);
    transactionRepository = module.get(TransactionRepository);
    kafkaService = module.get(KafkaService);
  });

  it('only credits the recipient after a successful debit', async () => {
    const event = { transactionId: 'debit', recipient: 'bob', amount: '50' };
    await transactionService.updateStatus({ ...event, status: 'FAILED' });
    expect(transactionRepository.createTransaction).not.toHaveBeenCalled();
    jest.spyOn(transactionRepository, 'createTransaction')
      .mockResolvedValue({ id: 'credit' } as TransactionEntity);
    await transactionService.updateStatus({ ...event, status: 'COMPLETED' });
    expect(kafkaService.produce).toHaveBeenCalledWith({
      eventName: EventNameEnum.TransactionSaved,
      data: { transactionId: 'credit', userId: 'bob', amount: '50',
        transactionType: TransactionType.DEPOSIT },
    });
  });

  it('maps the API type filter to the database field', async () => {
    await transactionService.getTransactions({ transactionType: TransactionType.TRANSFER });
    expect(transactionRepository.findByParams).toHaveBeenCalledWith({ type: TransactionType.TRANSFER });
  });

  describe('create', () => {
    it('should create transaction', async () => {
      // Моки для transactionRepository.createTransaction и kafkaService.produce
      const createTransactionDto: CreateTransactionDto = {
        amount: '100',
        userId: 'userId',
        transactionType: TransactionType.DEPOSIT,
      };

      const createdTransaction: TransactionEntity = {
        id: 'id',
        amount: '100',
        userId: 'userId',
        type: TransactionType.DEPOSIT,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      // Моки для методов, которые вызываются в transactionService.create
      jest
        .spyOn(transactionRepository, 'createTransaction')
        .mockResolvedValue(createdTransaction);
      jest.spyOn(kafkaService, 'produce').mockImplementation(async () => {});

      await transactionService.create(createTransactionDto);

      expect(transactionRepository.createTransaction).toHaveBeenCalledWith({
        userId: createTransactionDto.userId,
        amount: createTransactionDto.amount,
        type: createTransactionDto.transactionType,
      });

      expect(kafkaService.produce).toHaveBeenCalledWith({
        eventName: EventNameEnum.TransactionSaved,
        data: {
          userId: createTransactionDto.userId,
          amount: createTransactionDto.amount,
          transactionId: createdTransaction.id,
          transactionType: createTransactionDto.transactionType,
        },
      });
    });
  });
});
