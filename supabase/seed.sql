-- Optional demo data for the oldest company. Run after creating your first account:
--   supabase db reset   (applies migrations + this seed)  or paste in the SQL editor.
do $$
declare
  c uuid := (select id from public.companies order by created_at limit 1);
begin
  if c is null then
    raise notice 'Nenhuma empresa encontrada: crie uma conta antes de rodar o seed.';
    return;
  end if;

  insert into public.vehicles (company_id, type, brand, model, version, year_manufacture, year_model, plate, color, fuel, transmission, mileage, condition, status, purchase_price, asking_price, entry_date, supplier, ipva_due_date)
  values
    (c, 'car', 'Volkswagen', 'Gol', '1.0 MPI', 2019, 2020, 'JFA1B23', 'Branco', 'flex', 'manual', 48200, 'used', 'available', 38500, 46900, current_date - 75, 'Leilão Sul', current_date + 20),
    (c, 'car', 'Chevrolet', 'Onix', 'LT 1.0 Turbo', 2021, 2022, 'JFB2C34', 'Prata', 'flex', 'automatic', 31900, 'used', 'available', 59000, 68900, current_date - 18, 'Particular', current_date + 90),
    (c, 'car', 'Toyota', 'Corolla', 'XEi 2.0', 2020, 2021, 'JFC3D45', 'Preto', 'flex', 'cvt', 52000, 'used', 'in_preparation', 92000, 109900, current_date - 9, 'Troca', current_date + 60),
    (c, 'car', 'Jeep', 'Compass', 'Longitude', 2022, 2022, 'JFD4E56', 'Cinza', 'flex', 'automatic', 22000, 'semi_new', 'reserved', 118000, 134900, current_date - 31, 'Concessionária', current_date + 120),
    (c, 'motorcycle', 'Honda', 'CG 160', 'Titan', 2022, 2022, 'JFE5F67', 'Vermelha', 'flex', 'manual', 14000, 'used', 'available', 11800, 14500, current_date - 12, 'Particular', current_date + 45),
    (c, 'motorcycle', 'Yamaha', 'MT-03', 'ABS', 2021, 2021, 'JFF6G78', 'Azul', 'gasoline', 'manual', 9800, 'used', 'consignment', 0, 21900, current_date - 40, 'Consignação', null);

  insert into public.customers (company_id, person_type, name, document, email, phone, city, state, lead_source)
  values
    (c, 'individual', 'Carlos Henrique Souza', '529.982.247-25', 'carlos@example.com', '(11) 98888-1111', 'São Paulo', 'SP', 'social_media'),
    (c, 'individual', 'Mariana Alves', '111.444.777-35', 'mariana@example.com', '(11) 97777-2222', 'Guarulhos', 'SP', 'referral'),
    (c, 'company', 'Transportes Horizonte Ltda', '11.222.333/0001-81', 'contato@horizonte.example.com', '(11) 3555-0000', 'Osasco', 'SP', 'website');

  insert into public.financial_accounts (company_id, kind, description, amount, due_date, recurrence)
  values
    (c, 'payable', 'Aluguel do pátio', 6500, date_trunc('month', current_date)::date + 9, 'monthly'),
    (c, 'payable', 'Anúncios online', 1800, current_date + 3, 'monthly'),
    (c, 'receivable', 'Parcela – Corolla (cliente avulso)', 4200, current_date - 2, 'none');
end $$;
