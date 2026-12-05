import { Injectable, inject } from '@angular/core';
import {
  Commission, Customer, Negotiation, NegotiationDocument, NegotiationStatus, TimelineEvent, TradeIn, Vehicle,
} from '../../core/models/models';
import { StorageService } from '../../core/services/storage.service';
import { SupabaseService } from '../../core/services/supabase.service';

const NEGOTIATION_SELECT = '*, customer:customers!negotiations_customer_id_fkey(id,name,document,phone,email), vehicle:vehicles!negotiations_vehicle_id_fkey(id,brand,model,version,plate,year_model,asking_price,chassis,color), seller:profiles!negotiations_seller_id_fkey(id,full_name)';

export type NegotiationInput = Pick<Negotiation, 'customer_id' | 'vehicle_id' | 'status' | 'sale_price' | 'down_payment' | 'payment_method' | 'installments' | 'first_due_date' | 'commission_pct' | 'notes'> & { seller_id?: string };

export type TradeInVehicleInput = Pick<Vehicle, 'type' | 'brand' | 'model' | 'version' | 'year_manufacture' | 'year_model' | 'plate' | 'color' | 'mileage'>;

@Injectable({ providedIn: 'root' })
export class NegotiationService {
  private readonly sb = inject(SupabaseService).client;
  private readonly storage = inject(StorageService);

  async list(): Promise<Negotiation[]> {
    const { data, error } = await this.sb.from('negotiations').select(NEGOTIATION_SELECT).order('created_at', { ascending: false }).range(0, 2999);
    if (error) throw error;
    return data as unknown as Negotiation[];
  }

  async get(id: string): Promise<Negotiation> {
    const { data, error } = await this.sb.from('negotiations').select(NEGOTIATION_SELECT).eq('id', id).single();
    if (error) throw error;
    return data as unknown as Negotiation;
  }

  async create(input: NegotiationInput): Promise<Negotiation> {
    const { data, error } = await this.sb.from('negotiations').insert(input).select().single();
    if (error) throw error;
    return data as Negotiation;
  }

  async update(id: string, input: Partial<NegotiationInput>): Promise<void> {
    const { error } = await this.sb.from('negotiations').update(input).eq('id', id);
    if (error) throw error;
  }

  async setStatus(id: string, status: NegotiationStatus, lostReason?: string): Promise<void> {
    const { error } = await this.sb.from('negotiations').update({ status, lost_reason: lostReason ?? null }).eq('id', id);
    if (error) throw error;
  }

  async remove(id: string): Promise<void> {
    const { error } = await this.sb.from('negotiations').delete().eq('id', id);
    if (error) throw error;
  }

  async sellableVehicles(): Promise<{ id: string; label: string; asking_price: number }[]> {
    const { data, error } = await this.sb.from('vehicles').select('id, brand, model, version, plate, asking_price, status')
      .neq('status', 'sold').order('brand').range(0, 1999);
    if (error) throw error;
    return (data ?? []).map((v) => ({ id: v.id as string, label: `${v.brand} ${v.model} ${v.version ?? ''} ${v.plate ?? ''}`.replace(/\s+/g, ' ').trim(), asking_price: v.asking_price as number }));
  }

  async customerOptions(): Promise<{ id: string; label: string }[]> {
    const { data, error } = await this.sb.from('customers').select('id, name, document').order('name').range(0, 4999);
    if (error) throw error;
    return (data ?? []).map((c) => ({ id: c.id as string, label: c.document ? `${c.name} · ${c.document}` : (c.name as string) }));
  }

  async quickCustomer(input: { name: string; phone: string | null; email: string | null }): Promise<string> {
    const { data, error } = await this.sb.from('customers').insert(input).select('id').single();
    if (error) throw error;
    return data.id as string;
  }

  async sellers(): Promise<{ id: string; full_name: string }[]> {
    const { data, error } = await this.sb.from('profiles').select('id, full_name').in('role', ['seller', 'manager', 'admin']).eq('active', true).order('full_name');
    if (error) throw error;
    return data as { id: string; full_name: string }[];
  }

  async customer(id: string): Promise<Customer> {
    const { data, error } = await this.sb.from('customers').select('*').eq('id', id).single();
    if (error) throw error;
    return data as Customer;
  }

  async vehicle(id: string): Promise<Vehicle> {
    const { data, error } = await this.sb.from('vehicles').select('*').eq('id', id).single();
    if (error) throw error;
    return data as Vehicle;
  }

  // ---- trade-ins ----
  async tradeIns(negotiationId: string): Promise<TradeIn[]> {
    const { data, error } = await this.sb.from('trade_ins').select('*, vehicle:vehicles(id,brand,model,plate,year_model,color,mileage)').eq('negotiation_id', negotiationId);
    if (error) throw error;
    return data as unknown as TradeIn[];
  }

  /** The received vehicle enters stock "in preparation" with the assigned value as its purchase price. */
  async addTradeIn(negotiationId: string, vehicle: TradeInVehicleInput, assignedValue: number): Promise<string> {
    const plate = vehicle.plate?.trim().toUpperCase() || null;
    const { data: created, error } = await this.sb.from('vehicles').insert({
      ...vehicle, plate, status: 'in_preparation', purchase_price: assignedValue, asking_price: 0, supplier: 'Troca', condition: 'used',
    }).select('id').single();
    if (error) throw error;
    const { error: linkError } = await this.sb.from('trade_ins').insert({ negotiation_id: negotiationId, vehicle_id: created.id, assigned_value: assignedValue });
    if (linkError) {
      await this.sb.from('vehicles').delete().eq('id', created.id);
      throw linkError;
    }
    await this.addTimeline(negotiationId, `Veículo de troca adicionado: ${vehicle.brand} ${vehicle.model}`, 'trade_in');
    return created.id as string;
  }

  async removeTradeIn(t: TradeIn): Promise<void> {
    const { error } = await this.sb.from('trade_ins').delete().eq('id', t.id);
    if (error) throw error;
    await this.sb.from('vehicles').delete().eq('id', t.vehicle_id);
  }

  // ---- timeline & documents ----
  async timeline(negotiationId: string): Promise<TimelineEvent[]> {
    const { data, error } = await this.sb.from('negotiation_timeline').select('*').eq('negotiation_id', negotiationId).order('created_at', { ascending: false });
    if (error) throw error;
    return data as TimelineEvent[];
  }

  async addTimeline(negotiationId: string, description: string, eventType = 'note'): Promise<void> {
    const { data: neg } = await this.sb.from('negotiations').select('company_id').eq('id', negotiationId).single();
    const { error } = await this.sb.from('negotiation_timeline').insert({ negotiation_id: negotiationId, company_id: neg?.company_id, description, event_type: eventType });
    if (error) throw error;
  }

  async documents(negotiationId: string): Promise<NegotiationDocument[]> {
    const { data, error } = await this.sb.from('negotiation_documents').select('*').eq('negotiation_id', negotiationId).order('created_at', { ascending: false });
    if (error) throw error;
    return data as NegotiationDocument[];
  }

  async addDocument(negotiationId: string, file: File): Promise<void> {
    const storage_path = await this.storage.uploadDocument(`negotiations/${negotiationId}`, file);
    const { error } = await this.sb.from('negotiation_documents').insert({ negotiation_id: negotiationId, name: file.name, storage_path });
    if (error) {
      await this.storage.remove('documents', [storage_path]).catch(() => undefined);
      throw error;
    }
  }

  async removeDocument(doc: NegotiationDocument): Promise<void> {
    const { error } = await this.sb.from('negotiation_documents').delete().eq('id', doc.id);
    if (error) throw error;
    await this.storage.remove('documents', [doc.storage_path]).catch(() => undefined);
  }

  async commission(negotiationId: string): Promise<Commission | null> {
    const { data, error } = await this.sb.from('commissions').select('*').eq('negotiation_id', negotiationId).maybeSingle();
    if (error) throw error;
    return data as Commission | null;
  }

  async receivables(negotiationId: string): Promise<{ id: string; description: string; amount: number; due_date: string; status: string }[]> {
    const { data, error } = await this.sb.from('financial_accounts').select('id, description, amount, due_date, status').eq('negotiation_id', negotiationId).order('due_date');
    if (error) throw error;
    return data as { id: string; description: string; amount: number; due_date: string; status: string }[];
  }
}
