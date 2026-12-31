import { describe, expect, it } from 'vitest';
import { FieldMapper } from '../src';

const mapping = (sapField: string, crmField: string, over: any = {}) => ({ sapField, crmField, enabled: true, required: false, ...over });

describe('mapping SAP fields', () => {
  const mapper = new FieldMapper([
    mapping('Pernr', 'employeeNumber', { required: true }),
    mapping('Email', 'contact.email', { transformation: { type: 'CUSTOM', customFunction: 'formatEmail' } }),
    mapping('Status', 'status', {
      transformation: { type: 'LOOKUP', valueMappings: [{ sapValue: '3', crmValue: 'ACTIVE' }, { sapValue: '0', crmValue: 'TERMINATED' }] },
    }),
    mapping('Country', 'country', { required: true, defaultValue: 'IN' }),
    mapping('Secret', 'secret', { enabled: false }),
  ] as any);

  it('turns an SAP record into ours', () => {
    expect(mapper.mapToCRM({ Pernr: '0001', Email: ' Asha@Example.test ', Status: 3, Secret: 'x' })).toEqual({
      employeeNumber: '0001',
      contact: { email: 'asha@example.test' },
      status: 'ACTIVE',
      country: 'IN',
    });
  });

  it('turns ours back into an SAP record', () => {
    expect(mapper.mapToSAP({ employeeNumber: '0001', status: 'TERMINATED', country: 'DE' })).toEqual({ Pernr: '0001', Status: '0', Country: 'DE' });
  });

  it('keeps a value it has no translation for', () => {
    expect(mapper.mapToCRM({ Pernr: '1', Status: '9' }).status).toBe('9');
  });

  it('reports a required field that is missing', () => {
    const result = mapper.validate({ Country: 'IN' }, 'SAP');
    expect(result.isValid).toBe(false);
    expect(result.errors.map((e) => e.field)).toEqual(['Pernr']);
  });
});
