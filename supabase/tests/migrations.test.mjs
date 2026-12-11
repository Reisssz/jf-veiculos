// Runs the real migrations in an in-memory Postgres (PGlite) with Supabase stubs: `npm run test:db`
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { before, describe, it } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const migrations = new URL('../migrations/', import.meta.url);
const db = new PGlite();
const q = async (sql) => (await db.query(sql)).rows;
const as = (uid) => db.exec(`reset role; set request.jwt.claim.sub = '${uid ?? ''}'; ${uid ? 'set role authenticated;' : ''}`);

const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const SELLER = '00000000-0000-0000-0000-00000000000c';
const MECHANIC = '00000000-0000-0000-0000-00000000000d';
let companyA;

before(async () => {
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    create schema auth; create schema storage;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_app_meta_data jsonb default '{}', raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create table storage.buckets (id text primary key, name text, public boolean);
    create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
    create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name, '/') $$;
    alter table storage.objects enable row level security;
    create publication supabase_realtime;
  `);
  for (const f of readdirSync(migrations).sort()) await db.exec(readFileSync(new URL(f, migrations), 'utf8'));
  await db.exec(`grant usage on schema public to anon, authenticated; grant all on all tables in schema public to authenticated;
    grant all on all sequences in schema public to authenticated; grant execute on all functions in schema public to authenticated;
    grant usage on schema auth, storage to authenticated; grant execute on function auth.uid() to authenticated; grant select on storage.objects to authenticated;`);

  // A: owner (first sign-up). SELLER/MECHANIC sign up later and are activated by the admin.
  await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${A}', 'a@a.com', '{"full_name":"Ana"}')`);
  companyA = (await q(`select company_id from profiles where id = '${A}'`))[0].company_id;
  await db.exec(`insert into auth.users (id, email) values ('${SELLER}', 's@a.com'), ('${MECHANIC}', 'm@a.com'), ('${B}', 'b@b.com')`);
  // replica mode skips triggers so fixtures can set roles/companies directly
  await db.exec(`set session_replication_role = replica;
    insert into companies (name) values ('Outra loja');
    update profiles set active = true where id in ('${SELLER}', '${MECHANIC}');
    update profiles set role = 'mechanic' where id = '${MECHANIC}';
    update profiles set company_id = (select id from companies where name = 'Outra loja'), role = 'admin', active = true where id = '${B}';
    set session_replication_role = origin;`);
});

describe('onboarding', () => {
  it('creates the JF Veículos company with defaults and makes the first account admin', async () => {
    const [p] = await q(`select p.role, p.active, c.name from profiles p join companies c on c.id = p.company_id where p.id = '${A}'`);
    assert.deepEqual([p.role, p.active, p.name], ['admin', true, 'JF Veículos']);
    assert.equal((await q(`select count(*)::int n from cost_centers where company_id = '${companyA}'`))[0].n, 6);
  });

  it('puts later sign-ups in the same company, inactive until the admin activates them', async () => {
    await db.exec(`insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ee', 'x@a.com')`);
    const [p] = await q(`select role, active, company_id from profiles where id = '00000000-0000-0000-0000-0000000000ee'`);
    assert.deepEqual([p.role, p.active, p.company_id], ['seller', false, companyA]);
    await as('00000000-0000-0000-0000-0000000000ee');
    assert.equal((await q('select count(*)::int n from vehicles'))[0].n, 0);
    assert.equal((await q('select count(*)::int n from profiles'))[0].n, 0);
    await as(null);
  });
});

describe('sale flow', () => {
  before(async () => {
    await as(A);
    await db.exec(`
      insert into vehicles (brand, model, plate, purchase_price, asking_price, entry_date) values ('VW','Gol','ABC1D23', 30000, 40000, current_date - 70);
      insert into vehicles (brand, model, plate, purchase_price, status) values ('Fiat','Uno','TRD1A11', 12000, 'in_preparation');
      insert into customers (name, document) values ('João', '529.982.247-25');
      insert into service_orders (vehicle_id, description, status) select id, 'Revisão', 'in_progress' from vehicles where plate = 'ABC1D23';
      insert into service_items (service_order_id, description, quantity, unit_cost) select id, 'Pneu', 2, 500 from service_orders;
      update service_orders set status = 'completed';
      insert into negotiations (customer_id, vehicle_id, status, sale_price, down_payment, installments, payment_method)
        select c.id, v.id, 'negotiating', 40000, 5000, 3, 'financing' from customers c, vehicles v where v.plate = 'ABC1D23';
      insert into trade_ins (negotiation_id, vehicle_id, assigned_value) select n.id, v.id, 12000 from negotiations n, vehicles v where v.plate = 'TRD1A11';
      update negotiations set status = 'won';
    `);
  });

  it('adds completed service orders to the vehicle cost', async () => {
    assert.equal(Number((await q(`select amount from vehicle_costs where category = 'workshop'`))[0].amount), 1000);
  });

  it('closes the sale and computes profit automatically', async () => {
    const [v] = await q(`select status, total_cost, gross_profit, net_profit, margin_pct from v_vehicle_financials where plate = 'ABC1D23'`);
    assert.equal(v.status, 'sold');
    assert.equal(Number(v.total_cost), 31800);
    assert.equal(Number(v.gross_profit), 10000);
    assert.equal(Number(v.net_profit), 8200);
    assert.equal(Number(v.margin_pct), 20.5);
  });

  it('creates commission, trade-in difference and receivables that sum to the cash due', async () => {
    assert.equal(Number((await q('select amount from commissions'))[0].amount), 800);
    const [t] = await q('select difference_direction, difference_amount from trade_ins');
    assert.deepEqual([t.difference_direction, Number(t.difference_amount)], ['customer_pays', 28000]);
    const accounts = await q(`select amount from financial_accounts where kind = 'receivable'`);
    assert.equal(accounts.length, 4);
    assert.equal(accounts.reduce((s, a) => s + Number(a.amount), 0).toFixed(2), '28000.00');
  });

  it('paying an account books the cash entry and recurring accounts renew', async () => {
    await db.exec(`insert into financial_accounts (kind, description, amount, due_date, recurrence) values ('payable','Aluguel',3000,current_date,'monthly')`);
    await db.exec(`update financial_accounts set status = 'paid' where description = 'Aluguel'`);
    assert.equal((await q(`select count(*)::int n from financial_transactions where description = 'Aluguel'`))[0].n, 1);
    assert.equal((await q(`select count(*)::int n from financial_accounts where description = 'Aluguel' and status = 'pending'`))[0].n, 1);
  });

  it('DRE and dashboard agree on net profit', async () => {
    const [{ d }] = await q(`select dre(date_trunc('month', current_date)::date, current_date) d`);
    const [{ k }] = await q(`select dashboard_kpis() k`);
    assert.equal(d.net_profit, 5200);
    assert.equal(k.net_profit_month, 5200);
    assert.equal(k.sold_month, 1);
  });

  it('cancelling the sale reverts vehicle, commission and pending accounts', async () => {
    await db.exec(`update negotiations set status = 'canceled'`);
    assert.equal((await q(`select status from vehicles where plate = 'ABC1D23'`))[0].status, 'available');
    assert.equal((await q('select count(*)::int n from commissions'))[0].n, 0);
    assert.equal((await q(`select count(*)::int n from financial_accounts where kind = 'receivable' and status = 'pending'`))[0].n, 0);
  });

  it('generates alerts once (idempotent)', async () => {
    await db.exec(`insert into financial_accounts (kind, description, amount, due_date) values ('payable','Vencida',100,current_date-3)`);
    const first = (await q('select generate_alerts() n'))[0].n;
    assert.ok(first >= 1);
    assert.equal((await q('select generate_alerts() n'))[0].n, 0);
  });

  it('keeps one push subscription per device, owned by the last user to register it', async () => {
    await as(A);
    await db.exec(`select save_push_subscription('https://push.example/1', 'k1', 'a1')`);
    await as(SELLER);
    await db.exec(`select save_push_subscription('https://push.example/1', 'k2', 'a2')`);
    assert.equal((await q('select count(*)::int n from push_subscriptions'))[0].n, 1);
    await as(A);
    assert.equal((await q('select count(*)::int n from push_subscriptions'))[0].n, 0);
  });
});

describe('row level security', () => {
  it('isolates tenants', async () => {
    await as(B);
    assert.equal((await q('select count(*)::int n from vehicles'))[0].n, 0);
    assert.equal((await q('select count(*)::int n from customers'))[0].n, 0);
    await assert.rejects(db.exec(`insert into vehicles (company_id, brand, model) values ('${companyA}', 'x', 'y')`), /row-level security/);
  });

  it('prevents users from escalating their own role', async () => {
    await as(SELLER);
    await assert.rejects(db.exec(`update profiles set role = 'admin' where id = '${SELLER}'`), /administradores/);
  });

  it('hides finance data from sellers and customers from mechanics', async () => {
    await as(SELLER);
    assert.equal((await q('select count(*)::int n from financial_accounts'))[0].n, 0);
    await as(MECHANIC);
    assert.equal((await q('select count(*)::int n from customers'))[0].n, 0);
    assert.ok((await q('select count(*)::int n from vehicles'))[0].n > 0);
  });

  it('keeps audit logs readable only by admin/manager', async () => {
    await as(SELLER);
    assert.equal((await q('select count(*)::int n from audit_logs'))[0].n, 0);
    await as(A);
    assert.ok((await q('select count(*)::int n from audit_logs'))[0].n > 0);
  });
});
