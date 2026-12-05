import { isValidChassis, isValidCnpj, isValidCpf, isValidPlate } from './validators';

describe('document validators', () => {
  it('accepts valid CPF with or without mask', () => {
    expect(isValidCpf('529.982.247-25')).toBe(true);
    expect(isValidCpf('52998224725')).toBe(true);
  });

  it('rejects invalid or repeated-digit CPF', () => {
    expect(isValidCpf('529.982.247-24')).toBe(false);
    expect(isValidCpf('111.111.111-11')).toBe(false);
    expect(isValidCpf('123')).toBe(false);
  });

  it('validates CNPJ', () => {
    expect(isValidCnpj('11.222.333/0001-81')).toBe(true);
    expect(isValidCnpj('11.222.333/0001-80')).toBe(false);
    expect(isValidCnpj('00000000000000')).toBe(false);
  });

  it('validates old and Mercosul plates', () => {
    expect(isValidPlate('ABC1234')).toBe(true);
    expect(isValidPlate('ABC1D23')).toBe(true);
    expect(isValidPlate('AB12345')).toBe(false);
  });

  it('validates chassis (17 chars, no I/O/Q)', () => {
    expect(isValidChassis('9BWZZZ377VT004251')).toBe(true);
    expect(isValidChassis('9BWZZZ377VT00425I')).toBe(false);
    expect(isValidChassis('SHORT')).toBe(false);
  });
});
