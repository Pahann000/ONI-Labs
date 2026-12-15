import { ValidationPipe } from '@nestjs/common';
import { GetTransactionsFilterDto } from './get-transactions-filter.dto.js';

const pipe = new ValidationPipe({
  transform: true, whitelist: true,
  transformOptions: { enableImplicitConversion: true },
});
const parse = (query: object) => pipe.transform(query, {
  type: 'query', metatype: GetTransactionsFilterDto,
});

it('accepts a user filter without ids or amounts', async () => {
  const result = await parse({ userIds: 'alice' });
  expect(result.userIds).toEqual(['alice']);
  expect(result.ids).toBeUndefined();
  expect(result.amounts).toBeUndefined();
});

it('allows an empty query', async () => {
  expect((await parse({})).userIds).toBeUndefined();
});

it('supports repeated parameters and single amounts', async () => {
  expect(await parse({ ids: ['a', 'b'], amounts: '50' }))
    .toMatchObject({ ids: ['a', 'b'], amounts: ['50'] });
});

it('still rejects invalid list entries', async () => {
  await expect(parse({ amounts: [{}] })).rejects.toMatchObject({ status: 400 });
});
