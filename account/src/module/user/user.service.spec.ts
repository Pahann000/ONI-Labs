import { vi } from 'vitest';
import { UserService } from './user.service.js';
import { TransactionType } from './user.types.js';

function setup() {
  const calls: string[] = [];
  const repo = {
    findById: vi.fn(async () => ({ login: 'alice', passwordHash: 'hidden' })),
    deleteUser: vi.fn(async () => calls.push('db')),
    changeBalance: vi.fn(async () => true),
  };
  const redis = { del: vi.fn(async () => calls.push('redis')) };
  const kafka = { produce: vi.fn() };
  const service = new UserService(...([redis, repo, kafka] as unknown as ConstructorParameters<typeof UserService>));
  return { service, repo, redis, kafka, calls };
}

it('returns the login for Auth and excludes internal fields', async () => {
  const { service } = setup();
  const user = await service.findOne('1');
  expect(user.login).toBe('alice');
  expect(user).not.toHaveProperty('passwordHash');
});

it('evicts the login before deleting the account', async () => {
  const { service, calls, redis } = setup();
  await service.remove('1');
  expect(redis.del).toHaveBeenCalledWith('alice');
  expect(calls).toEqual(['redis', 'db']);
});

const transfer = { userId: '1', recipient: '2', transactionId: 't',
  amount: '9007199254740993', transactionType: TransactionType.WITHDRAWL };

it('preserves exact amounts and forwards the recipient after debit', async () => {
  const { service, repo, kafka } = setup();
  await service.changeBalance(transfer);
  expect(repo.changeBalance).toHaveBeenCalledWith({ userId: '1', balance: '-9007199254740993' });
  expect(kafka.produce.mock.calls[0][0].data).toMatchObject({ status: 'COMPLETED', recipient: '2' });
});

it('rejects a transfer to a missing user before debit', async () => {
  const { service, repo, kafka } = setup();
  repo.findById.mockResolvedValueOnce(null as never);
  await service.changeBalance(transfer);
  expect(repo.changeBalance).not.toHaveBeenCalled();
  expect(kafka.produce.mock.calls[0][0].data.status).toBe('FAILED');
});

it('does not request a credit if the debit failed', async () => {
  const { service, repo, kafka } = setup();
  repo.changeBalance.mockResolvedValueOnce(false);
  await service.changeBalance(transfer);
  expect(kafka.produce.mock.calls[0][0].data).toEqual({ transactionId: 't', status: 'FAILED' });
});
