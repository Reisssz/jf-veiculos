-- Agendador do push: a cada 5 minutos gera alertas e envia as notificações pendentes (funciona com o site fechado).
-- Rode no SQL Editor do Supabase DEPOIS de publicar a função `push`.
-- Troque SEU_PUSH_CRON_SECRET pelo valor de PUSH_CRON_SECRET (o mesmo definido em `supabase secrets set`).

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'jf-push-dispatch',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://ozwejoowykmfhqnltrkc.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', 'SEU_PUSH_CRON_SECRET'),
    body := '{"action":"dispatch"}'::jsonb
  );
  $$
);

-- Para remover: select cron.unschedule('jf-push-dispatch');
