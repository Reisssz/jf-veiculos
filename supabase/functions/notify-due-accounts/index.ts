// Scheduled digest (pg_cron/Supabase cron): e-mails admins about overdue and upcoming accounts.
// Requires secrets: RESEND_API_KEY, MAIL_FROM, CRON_SECRET
import { adminClient, corsHeaders, json } from '../_shared/clients.ts';

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.headers.get('x-cron-secret') !== Deno.env.get('CRON_SECRET')) return json({ error: 'Não autorizado' }, 401);

  const apiKey = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('MAIL_FROM');
  if (!apiKey || !from) return json({ error: 'Envio de e-mail não configurado' }, 500);

  const db = adminClient();
  const limit = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  const { data: accounts, error } = await db
    .from('financial_accounts')
    .select('company_id, kind, description, amount, due_date')
    .eq('status', 'pending')
    .lte('due_date', limit)
    .order('due_date');
  if (error) return json({ error: error.message }, 500);

  const byCompany = new Map<string, typeof accounts>();
  for (const a of accounts ?? []) byCompany.set(a.company_id, [...(byCompany.get(a.company_id) ?? []), a]);

  let sent = 0;
  for (const [companyId, rows] of byCompany) {
    const { data: admins } = await db.from('profiles').select('id').eq('company_id', companyId).in('role', ['admin', 'finance']).eq('active', true);
    const emails: string[] = [];
    for (const p of admins ?? []) {
      const { data } = await db.auth.admin.getUserById(p.id);
      if (data.user?.email) emails.push(data.user.email);
    }
    if (!emails.length) continue;

    const items = rows!
      .map((r) => `<li>${esc(r.description)} – ${brl(Number(r.amount))} (${r.kind === 'payable' ? 'pagar' : 'receber'}, ${r.due_date.split('-').reverse().join('/')})</li>`)
      .join('');
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: emails, subject: 'Contas vencidas e a vencer', html: `<p>Contas que precisam de atenção:</p><ul>${items}</ul>` }),
    });
    if (res.ok) sent++;
  }
  return json({ companies: byCompany.size, sent });
});
