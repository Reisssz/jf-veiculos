import { Injectable, inject } from '@angular/core';
import { Customer, CustomerInteraction, InteractionType, Negotiation } from '../../core/models/models';
import { SupabaseService } from '../../core/services/supabase.service';

export type CustomerInput = Omit<Customer, 'id' | 'created_at'>;

export interface PendingTask extends CustomerInteraction {
  customer: { id: string; name: string } | null;
}

@Injectable({ providedIn: 'root' })
export class CustomerService {
  private readonly sb = inject(SupabaseService).client;

  async list(): Promise<Customer[]> {
    const { data, error } = await this.sb.from('customers').select('*').order('name').range(0, 4999);
    if (error) throw error;
    return data as Customer[];
  }

  async get(id: string): Promise<Customer> {
    const { data, error } = await this.sb.from('customers').select('*').eq('id', id).single();
    if (error) throw error;
    return data as Customer;
  }

  async save(id: string | null, input: CustomerInput): Promise<Customer> {
    const query = id ? this.sb.from('customers').update(input).eq('id', id) : this.sb.from('customers').insert(input);
    const { data, error } = await query.select().single();
    if (error) throw error;
    return data as Customer;
  }

  async remove(id: string): Promise<void> {
    const { error } = await this.sb.from('customers').delete().eq('id', id);
    if (error) throw error;
  }

  async negotiations(customerId: string): Promise<Negotiation[]> {
    const { data, error } = await this.sb.from('negotiations')
      .select('*, vehicle:vehicles!negotiations_vehicle_id_fkey(id,brand,model,version,plate,year_model,asking_price,chassis,color), seller:profiles!negotiations_seller_id_fkey(id,full_name)')
      .eq('customer_id', customerId).order('created_at', { ascending: false });
    if (error) throw error;
    return data as unknown as Negotiation[];
  }

  async interactions(customerId: string): Promise<CustomerInteraction[]> {
    const { data, error } = await this.sb.from('customer_interactions').select('*').eq('customer_id', customerId).order('created_at', { ascending: false });
    if (error) throw error;
    return data as CustomerInteraction[];
  }

  async addInteraction(customerId: string, input: { type: InteractionType; description: string; due_date: string | null }): Promise<void> {
    const { error } = await this.sb.from('customer_interactions').insert({ customer_id: customerId, ...input });
    if (error) throw error;
  }

  async toggleDone(id: string, done: boolean): Promise<void> {
    const { error } = await this.sb.from('customer_interactions').update({ done }).eq('id', id);
    if (error) throw error;
  }

  async removeInteraction(id: string): Promise<void> {
    const { error } = await this.sb.from('customer_interactions').delete().eq('id', id);
    if (error) throw error;
  }

  async pendingTasks(): Promise<PendingTask[]> {
    const { data, error } = await this.sb.from('customer_interactions')
      .select('*, customer:customers(id,name)').eq('done', false).not('due_date', 'is', null).order('due_date').limit(8);
    if (error) throw error;
    return data as unknown as PendingTask[];
  }
}
