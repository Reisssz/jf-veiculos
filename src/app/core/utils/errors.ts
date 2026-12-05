/** Translates Postgres/PostgREST/Supabase errors into Portuguese messages. */
export function friendlyError(err: unknown): string {
  const e = err as { code?: string; message?: string; details?: string; status?: number } | null;
  const msg = e?.message ?? '';
  switch (e?.code) {
    case '23505':
      if (/plate/i.test(msg)) return 'Já existe um veículo com esta placa.';
      if (/chassis/i.test(msg)) return 'Já existe um veículo com este chassi.';
      if (/document/i.test(msg)) return 'Já existe um cliente com este CPF/CNPJ.';
      return 'Registro duplicado.';
    case '23503':
      return 'Este registro está vinculado a outros dados e não pode ser removido.';
    case '23514':
      return 'Algum valor informado está fora do permitido.';
    case '42501':
      return 'Você não tem permissão para esta ação.';
    case 'PGRST116':
      return 'Registro não encontrado.';
  }
  if (/Invalid login credentials/i.test(msg)) return 'E-mail ou senha incorretos.';
  if (/Email not confirmed/i.test(msg)) return 'Confirme seu e-mail antes de entrar.';
  if (/User already registered/i.test(msg)) return 'Este e-mail já está cadastrado.';
  if (/row-level security/i.test(msg)) return 'Você não tem permissão para esta ação.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return 'Sem conexão com o servidor.';
  return msg || 'Ocorreu um erro inesperado.';
}
