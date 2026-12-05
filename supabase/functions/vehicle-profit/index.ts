// GET/POST { vehicle_id } -> authoritative profit breakdown for a vehicle (RLS enforced via caller JWT)
import { corsHeaders, json, userClient } from '../_shared/clients.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const url = new URL(req.url);
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
  const vehicleId = String(body.vehicle_id ?? url.searchParams.get('vehicle_id') ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(vehicleId)) return json({ error: 'vehicle_id inválido' }, 400);

  const db = userClient(req);
  const { data: v, error } = await db.from('v_vehicle_financials').select('*').eq('id', vehicleId).maybeSingle();
  if (error) return json({ error: error.message }, 400);
  if (!v) return json({ error: 'Veículo não encontrado' }, 404);

  const sold = v.status === 'sold';
  const revenue = sold ? Number(v.sale_price) : Number(v.asking_price);
  const totalCost = Number(v.total_cost);
  const net = revenue - totalCost;

  return json({
    vehicle_id: v.id,
    basis: sold ? 'realized' : 'projected',
    revenue,
    purchase_price: Number(v.purchase_price),
    costs: {
      workshop: Number(v.workshop_cost),
      documentation: Number(v.documentation_cost),
      maintenance: Number(v.maintenance_cost),
      preparation: Number(v.preparation_cost),
      commission: Number(v.commission_cost),
      tax: Number(v.tax_cost),
      other: Number(v.other_cost),
    },
    total_cost: totalCost,
    gross_profit: revenue - Number(v.purchase_price),
    net_profit: net,
    margin_pct: revenue > 0 ? Math.round((net / revenue) * 10000) / 100 : 0,
    days_in_stock: v.days_in_stock,
  });
});
