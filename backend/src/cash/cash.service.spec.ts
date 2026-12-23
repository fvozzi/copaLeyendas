import { expect, it, vi } from 'vitest';
import { CashService } from './cash.service';
vi.mock('../registrations/pair-registration.entity', () => ({ PairRegistration: class {} }));
vi.mock('../registrations/registration-payment.entity', () => ({ RegistrationPayment: class {} }));
vi.mock('../tournaments/tournament.entity', () => ({ Tournament: class {} }));
vi.mock('./cash-settings.entity', () => ({ CashSettings: class {} }));
vi.mock('./cash-expense.entity', () => ({ CashExpense: class {} }));
vi.mock('./cash-income.entity', () => ({ CashIncome: class {} }));

it('adds each payment once using its recorded amount, independently of the current roster', async () => {
  const registration = { id: 8, locality: { name: 'Junín' }, playerThreeName: null, feePerPlayer: 99999, payments: [
    { id: 1, kind: 'INITIAL', players: 2, amount: 30000, createdAt: new Date('2026-09-01') },
    { id: 2, kind: 'ADDITIONAL', players: 1, amount: 15000, createdAt: new Date('2026-09-16') },
    { id: 3, kind: 'REPLACEMENT', players: 0, amount: 0, createdAt: new Date('2026-09-17') },
  ] };
  const service = new CashService({ findOneBy: vi.fn().mockResolvedValue({ feePerPlayer: 15000 }) } as never,
    { find: vi.fn().mockResolvedValue([{ amount: 5000 }]) } as never,
    { find: vi.fn().mockResolvedValue([]) } as never,
    { find: vi.fn().mockResolvedValue([registration, { id: 9, locality: { name: 'Otro' }, payments: [] }]) } as never,
    { findOne: vi.fn().mockResolvedValue(null) } as never,
    {} as never);
  const summary = await service.summary();
  expect(summary).toMatchObject({ totalIncome: 45000, totalExpense: 5000, balance: 40000 });
  expect(summary.incomes).toHaveLength(2);
  expect(summary.incomes[0]).toMatchObject({ id: 2, registrationId: 8, players: 1, amount: 15000, concept: 'Jugadora adicional' });
  registration.playerThreeName = 'Suplente' as never;
  expect((await service.summary()).totalIncome).toBe(45000);
});

it('separates effective and projected amounts without counting registration payments twice', async () => {
  const service = new CashService(
    { findOneBy: vi.fn().mockResolvedValue({ feePerPlayer: 15000 }) } as never,
    { find: vi.fn().mockResolvedValue([
      { id: 1, amount: 20, status: 'REALIZED', occurredAt: '2026-09-10' },
      { id: 2, amount: 80, status: 'PROJECTED', expectedAt: '2026-10-10' },
    ]) } as never,
    { find: vi.fn().mockResolvedValue([
      { id: 1, concept: 'Auspicio', payer: 'Dabber', amount: 100, status: 'PROJECTED', expectedAt: '2026-10-01', occurredAt: null, createdAt: new Date('2026-09-01') },
      { id: 2, concept: 'Donación', payer: null, amount: 50, status: 'REALIZED', expectedAt: null, occurredAt: '2026-09-02', createdAt: new Date('2026-09-01') },
    ]) } as never,
    { find: vi.fn().mockResolvedValue([{ id: 4, locality: { name: 'Junín' }, payments: [{ id: 3, amount: 30, players: 2, kind: 'INITIAL', createdAt: new Date('2026-09-03') }] }]) } as never,
    { findOne: vi.fn().mockResolvedValue(null) } as never,
    {} as never,
  );
  const summary = await service.summary();
  expect(summary).toMatchObject({ totalIncome: 80, projectedIncome: 100, forecastIncome: 180,
    totalExpense: 20, projectedExpense: 80, forecastExpense: 100, balance: 60, forecastBalance: 80 });
  expect(summary.incomes).toHaveLength(3);
  expect(summary.incomes.find(item => item.manualIncomeId === 1)).toMatchObject({ id: -1, team: 'Dabber', status: 'PROJECTED' });
});

it('excludes draft tournament registrations from the production cash summary', async () => {
  const registrations = [
    { id: 1, feeWaived: false, feePerPlayer: 15000, locality: { name: 'Edición real' }, accessGrant: { tournament: { status: 'ACTIVE' } }, payments: [{ id: 1, amount: 30000, players: 2, kind: 'INITIAL', createdAt: new Date('2026-12-01') }] },
    { id: 2, feeWaived: false, feePerPlayer: 15000, locality: { name: 'Prueba integral' }, accessGrant: { tournament: { status: 'DRAFT' } }, payments: [{ id: 2, amount: 30000, players: 2, kind: 'INITIAL', createdAt: new Date('2026-12-02') }] },
  ];
  const registrationRepository = { find: vi.fn().mockResolvedValue(registrations) };
  const service = new CashService(
    { findOneBy: vi.fn().mockResolvedValue({ feePerPlayer: 15000 }) } as never,
    { find: vi.fn().mockResolvedValue([]) } as never,
    { find: vi.fn().mockResolvedValue([]) } as never,
    registrationRepository as never,
    { findOne: vi.fn().mockResolvedValue({ feePerPlayer: 15000 }) } as never,
    {} as never,
  );

  await expect(service.summary()).resolves.toMatchObject({ totalIncome: 30000, paidPairCount: 1, chargeablePairCount: 0 });
  expect(registrationRepository.find).toHaveBeenCalledWith(expect.objectContaining({ relations: { payments: true, locality: true, accessGrant: { tournament: true } } }));
});

it('calculates the minimum paid pairs needed to cover final projected expenses and excludes waived pairs', async () => {
  const registrations = [
    { id: 1, feeWaived: false, feePerPlayer: 15000, locality: { name: 'Paga' }, payments: [{ id: 1, amount: 30000, players: 2, kind: 'INITIAL', createdAt: new Date('2026-09-01') }] },
    { id: 2, feeWaived: true, feePerPlayer: 15000, locality: { name: 'Bonificada' }, payments: [{ id: 2, amount: 30000, players: 2, kind: 'INITIAL', createdAt: new Date('2026-09-01') }] },
    { id: 3, feeWaived: false, feePerPlayer: 15000, locality: { name: 'Pendiente A' }, payments: [] },
    { id: 4, feeWaived: false, feePerPlayer: 15000, locality: { name: 'Pendiente B' }, payments: [] },
  ];
  const service = new CashService(
    { findOneBy: vi.fn().mockResolvedValue({ feePerPlayer: 15000 }) } as never,
    { find: vi.fn().mockResolvedValue([{ amount: 100000, status: 'PROJECTED' }]) } as never,
    { find: vi.fn().mockResolvedValue([{ id: 1, concept: 'Auspicio', amount: 20000, status: 'PROJECTED', expectedAt: null, createdAt: new Date('2026-09-01') }]) } as never,
    { find: vi.fn().mockResolvedValue(registrations) } as never,
    { findOne: vi.fn().mockResolvedValue({ feePerPlayer: 20000 }) } as never,
    {} as never,
  );
  await expect(service.summary()).resolves.toMatchObject({
    forecastIncome: 50000, forecastExpense: 100000, incomeToCover: 50000,
    feePerPlayer: 20000, pairFee: 40000, minimumPairsToCharge: 2, calculatedIncome: 80000,
    paidPairCount: 1, chargeablePairCount: 2, waivedPairCount: 1,
  });
});

it('creates projections and realizes income and expenses on the supplied date', async () => {
  const incomes = new Map<number, any>();
  const expenses = new Map<number, any>();
  const incomeRepository = {
    create: vi.fn((value) => value), save: vi.fn(async (value) => { const saved = { ...value, id: value.id ?? 1 }; incomes.set(saved.id, saved); return saved; }),
    findOneBy: vi.fn(async ({ id }) => incomes.get(id) ?? null),
  };
  const expenseRepository = {
    create: vi.fn((value) => value), save: vi.fn(async (value) => { const saved = { ...value, id: value.id ?? 1 }; expenses.set(saved.id, saved); return saved; }),
    findOneBy: vi.fn(async ({ id }) => expenses.get(id) ?? null),
  };
  const service = new CashService({} as never, expenseRepository as never, incomeRepository as never, {} as never, {} as never, {} as never);
  await service.createIncome({ concept: ' Auspicio ', payer: ' Guastavino ', amount: 1000, status: 'PROJECTED', expectedAt: '2026-10-01' });
  await service.createExpense({ reason: ' Pelotas ', quantity: 2, unitPrice: 200, status: 'PROJECTED', expectedAt: '2026-10-02' });
  expect(incomes.get(1)).toMatchObject({ concept: 'Auspicio', payer: 'Guastavino', status: 'PROJECTED', occurredAt: null });
  expect(expenses.get(1)).toMatchObject({ reason: 'Pelotas', amount: 400, status: 'PROJECTED', occurredAt: null });
  await service.updateIncome(1, { status: 'REALIZED', occurredAt: '2026-10-03' });
  await service.updateExpense(1, { status: 'REALIZED', occurredAt: '2026-10-04', unitPrice: 250 });
  expect(incomes.get(1)).toMatchObject({ status: 'REALIZED', occurredAt: '2026-10-03' });
  expect(expenses.get(1)).toMatchObject({ status: 'REALIZED', occurredAt: '2026-10-04', amount: 500 });
  await service.updateIncome(1, { status: 'PROJECTED' });
  expect(incomes.get(1).occurredAt).toBeNull();
});

it('corrects the amount and collection date of a registration payment without detaching it', async () => {
  const payment = { id: 7, registrationId: 3, amount: 30000, occurredAt: '2026-11-14', createdAt: new Date('2026-11-14T15:00:00.000Z') };
  const payments = { findOneBy: vi.fn().mockResolvedValue(payment), save: vi.fn(async (value) => value) };
  const service = new CashService({} as never, {} as never, {} as never, {} as never, {} as never, payments as never);

  await service.updateRegistrationIncome(7, { amount: 28000, occurredAt: '2026-11-12' });

  expect(payments.findOneBy).toHaveBeenCalledWith({ id: 7 });
  expect(payments.save).toHaveBeenCalledWith(expect.objectContaining({ id: 7, registrationId: 3, amount: 28000 }));
  expect(payment.occurredAt).toBe('2026-11-12');
  expect(payment.createdAt.toISOString()).toBe('2026-11-14T15:00:00.000Z');
});
