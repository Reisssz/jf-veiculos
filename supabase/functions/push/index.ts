// POST { action: 'test' }     -> (usuário logado) envia um push de teste ao(s) aparelho(s) dele após 10 s
// POST { action: 'dispatch' } -> (agendador, header x-cron-secret) gera alertas e envia os push pendentes
import webpush from 'npm:web-push@3.6.7';
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

// Autocontida (sem ../_shared) para poder ser colada no editor de Edge Functions do painel.
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const serviceClient = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };

const TEST_DELAY_MS = 10_000;
const MAX_INDIVIDUAL_PER_USER = 3;

interface Sub { id: string; user_id: string; endpoint: string; p256dh: string; auth: string }
interface Payload { title: string; body?: string | null; link?: string | null; tag: string; skipIfVisible?: boolean }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function sameSecret(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function deliver(db: SupabaseClient, subs: Sub[], payload: Payload): Promise<number> {
  let sent = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 3600, urgency: 'high' });
      sent++;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await db.from('push_subscriptions').delete().eq('id', s.id);
      else console.error('push falhou', status, (err as Error).message);
    }
  }));
  return sent;
}

async function sendTest(req: Request, db: SupabaseClient): Promise<Response> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth } = await db.auth.getUser(token);
  if (!auth.user) return json({ error: 'Não autenticado' }, 401);

  const { data: subs } = await db.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth').eq('user_id', auth.user.id);
  if (!subs?.length) return json({ error: 'Nenhum aparelho com notificações ativas. Ative primeiro.' }, 400);

  EdgeRuntime.waitUntil((async () => {
    await sleep(TEST_DELAY_MS);
    await deliver(db, subs as Sub[], {
      title: 'Notificação de teste',
      body: 'Funcionou! Você recebeu este push mesmo com o site fechado.',
      link: '/notificacoes',
      tag: 'jf-teste',
    });
  })());
  return json({ scheduled: true, delay_seconds: TEST_DELAY_MS / 1000 });
}

async function dispatch(db: SupabaseClient): Promise<Response> {
  const { data: companies } = await db.from('companies').select('id');
  for (const c of companies ?? []) await db.rpc('generate_alerts_for', { p_company: c.id });

  const { data: pending } = await db.from('notifications')
    .select('id, company_id, user_id, target_roles, title, body, link, read_at')
    .is('pushed_at', null).order('created_at').limit(500);
  if (!pending?.length) return json({ notifications: 0, sent: 0 });

  // Marca antes de enviar para que execuções concorrentes não repitam o push.
  await db.from('notifications').update({ pushed_at: new Date().toISOString() }).in('id', pending.map((n) => n.id));

  const unread = pending.filter((n) => !n.read_at);
  const { data: people } = await db.from('profiles').select('id, company_id, role')
    .in('company_id', [...new Set(unread.map((n) => n.company_id))]).eq('active', true);
  const { data: subs } = await db.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth')
    .in('user_id', (people ?? []).map((p) => p.id));

  const subsByUser = new Map<string, Sub[]>();
  for (const s of (subs ?? []) as Sub[]) subsByUser.set(s.user_id, [...(subsByUser.get(s.user_id) ?? []), s]);

  const perUser = new Map<string, typeof unread>();
  for (const n of unread) {
    for (const p of people ?? []) {
      const targeted = n.user_id ? n.user_id === p.id : !n.target_roles || n.target_roles.includes(p.role);
      if (p.company_id === n.company_id && targeted && subsByUser.has(p.id)) perUser.set(p.id, [...(perUser.get(p.id) ?? []), n]);
    }
  }

  let sent = 0;
  for (const [userId, list] of perUser) {
    const payloads: Payload[] = list.length > MAX_INDIVIDUAL_PER_USER
      ? [{ title: 'JF Veículos', body: `${list.length} novas notificações`, link: '/dashboard', tag: 'jf-resumo', skipIfVisible: true }]
      : list.map((n) => ({ title: n.title, body: n.body, link: n.link, tag: n.id, skipIfVisible: true }));
    for (const payload of payloads) sent += await deliver(db, subsByUser.get(userId)!, payload);
  }
  return json({ notifications: unread.length, sent });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405);

  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY');
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY');
  if (!publicKey || !privateKey) return json({ error: 'Chaves VAPID não configuradas' }, 500);
  webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? 'mailto:contato@jfveiculos.com.br', publicKey, privateKey);

  const body = await req.json().catch(() => ({}));
  const db = serviceClient();

  if (body.action === 'test') return sendTest(req, db);
  if (body.action === 'dispatch') {
    const secret = Deno.env.get('PUSH_CRON_SECRET') ?? '';
    if (!sameSecret(req.headers.get('x-cron-secret') ?? '', secret)) return json({ error: 'Não autorizado' }, 401);
    return dispatch(db);
  }
  return json({ error: 'Ação inválida' }, 400);
});
