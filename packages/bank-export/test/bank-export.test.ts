import { describe, expect, it } from 'vitest';
import { BankExportService, PaymentValidator, type PaymentInput } from '../src';

// Published example account numbers, not real accounts.
const SAMPLE_IBAN = 'DE89370400440532013000';

const originator = {
  accountName: 'Example Trading GmbH',
  accountNumber: '0532013000',
  iban: SAMPLE_IBAN,
  bic: 'COBADEFFXXX',
  bankName: 'Example Bank',
};

const payment = (over: Partial<PaymentInput> = {}): PaymentInput => ({
  beneficiaryName: 'Asha Example',
  beneficiaryType: 'INDIVIDUAL',
  beneficiaryAccount: { accountName: 'Asha Example', accountNumber: '26819', iban: 'GB29NWBK60161331926819', bankName: 'Example Bank' },
  amount: 1250.5,
  currency: 'EUR',
  transactionType: 'SALARY',
  description: 'Salary January',
  ...over,
});

const newBatch = (service: BankExportService, format: 'SEPA_CT' | 'NEFT' | 'EFT' = 'SEPA_CT') =>
  service.createBatch({ companyId: 'c1', format, description: 'January salaries', paymentDate: new Date('2030-01-31T00:00:00Z'), originator, createdBy: 'u1' } as any);

const sepaConfig = {
  initiatingPartyName: 'Example Trading GmbH',
  initiatingPartyId: 'EX1',
  messageId: 'MSG1',
  paymentInfoId: 'PMT1',
  creationDateTime: new Date('2030-01-30T10:00:00Z'),
  batchBooking: true,
  serviceLevel: 'SEPA' as const,
};

describe('payment batches', () => {
  it('adds up what goes in and what is taken out', () => {
    const service = new BankExportService();
    const batch = newBatch(service);
    const { successful, failed } = service.addPayments(batch, [payment(), payment({ amount: 749.5 })]);

    expect(failed).toHaveLength(0);
    expect(batch.totalPayments).toBe(2);
    expect(batch.totalAmount).toBe(2000);

    expect(service.removePayment(batch, successful[0].id)).toBe(true);
    expect(batch.totalAmount).toBe(749.5);
    expect(service.removePayment(batch, 'unknown')).toBe(false);
  });

  it('refuses a payment without an amount', () => {
    const service = new BankExportService();
    const batch = newBatch(service);
    const result = service.addPayment(batch, payment({ amount: 0 }));

    expect(result.success).toBe(false);
    expect(result.errors?.join()).toMatch(/amount/);
    expect(batch.payments).toHaveLength(0);
  });

  it('marks a payment whose account number has a typing mistake', () => {
    const service = new BankExportService();
    const batch = newBatch(service);
    const bad = payment();
    bad.beneficiaryAccount = { ...bad.beneficiaryAccount, iban: 'GB29NWBK60161331926818' };
    service.addPayment(batch, bad);

    expect(batch.payments[0].isValid).toBe(false);
    expect(batch.failedPayments).toBe(1);
    expect(service.validateBatch(batch).isValid).toBe(false);
  });

  it('does not produce a file for an empty batch', async () => {
    const service = new BankExportService();
    const result = await service.generateFile(newBatch(service));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/at least one payment/);
  });
});

describe('payment files', () => {
  it('writes a SEPA file with every payment and the right total', async () => {
    const service = new BankExportService();
    const batch = newBatch(service);
    service.addPayments(batch, [payment(), payment({ amount: 749.5 })]);
    const result = await service.generateFile(batch, { sepaConfig });

    expect(result.error).toBeUndefined();
    expect(result.success).toBe(true);
    expect(result.content).toContain('<NbOfTxs>2</NbOfTxs>');
    expect(result.content).toContain('<CtrlSum>2000.00</CtrlSum>');
    expect(result.content).toContain('GB29NWBK60161331926819');
    expect(batch.status).toBe('GENERATED');
    expect(batch.fileHash).toBeTruthy();
  });

  it('says so when a format is not supported', async () => {
    const service = new BankExportService({ autoValidate: false });
    const batch = newBatch(service, 'EFT');
    service.addPayment(batch, payment());
    const result = await service.generateFile(batch);
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Unsupported format/);
  });
});

describe('text for bank files', () => {
  it('drops characters that banks refuse and keeps to the length', () => {
    expect(PaymentValidator.sanitizeText('Asha <Ltd> & Co/1-2.3', 70)).toBe('Asha Ltd Co/1-2.3');
    expect(PaymentValidator.sanitizeText('abcdef', 3)).toBe('abc');
  });
});
