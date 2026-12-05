// POST { email, full_name, role, redirect_to? } -> creates a user inside the caller's company (admin only)
import { adminClient, corsHeaders, json, userClient } from '../_shared/clients.ts';

const ROLES = ['admin', 'manager', 'seller', 'finance', 'mechanic'];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405);

  const caller = userClient(req);
  const { data: auth } = await caller.auth.getUser();
  if (!auth.user) return json({ error: 'Não autenticado' }, 401);

  const { data: profile } = await caller.from('profiles').select('company_id, role').eq('id', auth.user.id).single();
  if (!profile || profile.role !== 'admin') return json({ error: 'Apenas administradores podem convidar usuários' }, 403);

  const body = await req.json().catch(() => null);
  const email = String(body?.email ?? '').trim().toLowerCase();
  const role = String(body?.role ?? '');
  const fullName = String(body?.full_name ?? '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'E-mail inválido' }, 400);
  if (!ROLES.includes(role)) return json({ error: 'Perfil inválido' }, 400);
  if (!fullName) return json({ error: 'Nome obrigatório' }, 400);

  const admin = adminClient();
  const { error } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    password: crypto.randomUUID() + crypto.randomUUID(),
    user_metadata: { full_name: fullName },
    // app_metadata is writable only with the service role; the signup trigger trusts it
    app_metadata: { company_id: profile.company_id, role },
  });
  if (error) return json({ error: error.message }, 400);

  // The invited user defines a password through the recovery e-mail
  const { error: mailError } = await admin.auth.resetPasswordForEmail(email, { redirectTo: body?.redirect_to });
  if (mailError) return json({ error: mailError.message }, 500);

  return json({ ok: true });
});
