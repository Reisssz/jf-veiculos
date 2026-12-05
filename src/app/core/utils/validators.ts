import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

export function isValidCpf(value: string): boolean {
  const cpf = value.replace(/\D/g, '');
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const digit = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(cpf[i]) * (len + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10]);
}

export function isValidCnpj(value: string): boolean {
  const cnpj = value.replace(/\D/g, '');
  if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false;
  const digit = (len: number) => {
    const weights = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = weights.reduce((acc, w, i) => acc + Number(cnpj[i]) * w, 0);
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  return digit(12) === Number(cnpj[12]) && digit(13) === Number(cnpj[13]);
}

/** Old (ABC1234) and Mercosul (ABC1D23) plates. */
export function isValidPlate(value: string): boolean {
  return /^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(value.toUpperCase());
}

export function isValidChassis(value: string): boolean {
  return /^[A-HJ-NPR-Z0-9]{17}$/i.test(value);
}

/** Validates CPF or CNPJ depending on the sibling `person_type` control (or by length when absent). */
export function documentValidator(personType: () => 'individual' | 'company'): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = String(control.value ?? '');
    if (!value) return null;
    return (personType() === 'company' ? isValidCnpj(value) : isValidCpf(value)) ? null : { document: true };
  };
}

export const cnpjValidator: ValidatorFn = (control) => {
  const value = String(control.value ?? '');
  return !value || isValidCnpj(value) ? null : { document: true };
};

export const plateValidator: ValidatorFn = (control) => {
  const value = String(control.value ?? '');
  return !value || isValidPlate(value) ? null : { plate: true };
};

export const chassisValidator: ValidatorFn = (control) => {
  const value = String(control.value ?? '');
  return !value || isValidChassis(value) ? null : { chassis: true };
};

export const passwordStrengthValidator: ValidatorFn = (control) => {
  const v = String(control.value ?? '');
  return /^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(v) ? null : { weakPassword: true };
};

export const ERROR_MESSAGES: Record<string, (e: unknown) => string> = {
  required: () => 'Campo obrigatório',
  email: () => 'E-mail inválido',
  min: (e) => `Valor mínimo: ${(e as { min: number }).min}`,
  max: (e) => `Valor máximo: ${(e as { max: number }).max}`,
  minlength: (e) => `Mínimo de ${(e as { requiredLength: number }).requiredLength} caracteres`,
  maxlength: (e) => `Máximo de ${(e as { requiredLength: number }).requiredLength} caracteres`,
  document: () => 'CPF/CNPJ inválido',
  plate: () => 'Placa inválida (ex.: ABC1D23)',
  chassis: () => 'Chassi inválido (17 caracteres)',
  weakPassword: () => 'Use ao menos 8 caracteres com letras e números',
  mismatch: () => 'As senhas não coincidem',
  date: () => 'Data inválida',
};
