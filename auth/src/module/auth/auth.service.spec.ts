import { vi } from 'vitest';
import { AuthService } from './auth.service.js';

it('caches the account id and reuses it on the next login', async () => {
  const redis = { get: vi.fn().mockResolvedValueOnce(null).mockResolvedValue('1'), set: vi.fn() };
  const account = { verification: vi.fn().mockResolvedValue(true),
    GetUsersByFilter: vi.fn().mockResolvedValue({ items: [{ userId: '1' }] }) };
  const jwt = { sign: vi.fn().mockReturnValue('token') };
  const service = new AuthService(...([redis, account, jwt, { get: vi.fn() }] as unknown as ConstructorParameters<typeof AuthService>));
  const input = { login: 'alice', password: 'pass' };
  await service.login(input);
  await service.login(input);
  expect(redis.set).toHaveBeenCalledWith('alice', '1');
  expect(account.GetUsersByFilter).toHaveBeenCalledTimes(1);
  expect(account.verification).toHaveBeenCalledTimes(2);
});
