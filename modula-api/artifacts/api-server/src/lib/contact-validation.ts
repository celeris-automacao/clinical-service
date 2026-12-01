import { isValidCpf } from "./cpf";

/** Brazilian phones have DDD + 8 digits (landline) or DDD + 9 digits (mobile). */
export function isValidPhone(value: string): boolean {
  const digits = value.replace(/\D/g, "");
  return digits.length === 10 || digits.length === 11;
}

/**
 * Returns a user-facing error when an optional CPF/phone is filled in with the
 * wrong number of digits (or an invalid CPF); returns null when absent or valid.
 */
export function validateContactDocuments(input: {
  cpf?: string | null;
  phone?: string | null;
  payerCpf?: string | null;
}): string | null {
  if (input.cpf?.trim()) {
    const digits = input.cpf.replace(/\D/g, "");
    if (digits.length !== 11) return "CPF deve ter 11 dígitos.";
    if (!isValidCpf(digits)) return "CPF inválido.";
  }
  if (input.payerCpf?.trim()) {
    const digits = input.payerCpf.replace(/\D/g, "");
    if (digits.length !== 11) return "CPF do pagador deve ter 11 dígitos.";
    if (!isValidCpf(digits)) return "CPF do pagador inválido.";
  }
  if (input.phone?.trim() && !isValidPhone(input.phone)) {
    return "Telefone deve ter 10 ou 11 dígitos (DDD + número).";
  }
  return null;
}
