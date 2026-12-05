import { Injectable, inject } from '@angular/core';
import { OsStatus, ServiceItem, ServiceItemKind, ServiceOrder } from '../../core/models/models';
import { StorageService } from '../../core/services/storage.service';
import { SupabaseService } from '../../core/services/supabase.service';

const ORDER_SELECT = '*, vehicle:vehicles!service_orders_vehicle_id_fkey(id,brand,model,plate), mechanic:profiles!service_orders_mechanic_id_fkey(id,full_name)';

export interface OrderInput {
  vehicle_id: string;
  description: string;
  mechanic_id: string | null;
  status: OsStatus;
  notes: string | null;
}

@Injectable({ providedIn: 'root' })
export class WorkshopService {
  private readonly sb = inject(SupabaseService).client;
  private readonly storage = inject(StorageService);

  async orders(): Promise<ServiceOrder[]> {
    const { data, error } = await this.sb.from('service_orders').select(ORDER_SELECT).order('number', { ascending: false }).range(0, 2999);
    if (error) throw error;
    return data as unknown as ServiceOrder[];
  }

  async order(id: string): Promise<ServiceOrder> {
    const { data, error } = await this.sb.from('service_orders').select(ORDER_SELECT).eq('id', id).single();
    if (error) throw error;
    return data as unknown as ServiceOrder;
  }

  async createOrder(input: OrderInput): Promise<ServiceOrder> {
    const { data, error } = await this.sb.from('service_orders').insert(input).select().single();
    if (error) throw error;
    return data as ServiceOrder;
  }

  async updateOrder(id: string, input: Partial<OrderInput>): Promise<void> {
    const { error } = await this.sb.from('service_orders').update(input).eq('id', id);
    if (error) throw error;
  }

  async removeOrder(id: string): Promise<void> {
    const items = await this.items(id);
    const { error } = await this.sb.from('service_orders').delete().eq('id', id);
    if (error) throw error;
    await this.storage.remove('documents', items.map((i) => i.invoice_path)).catch(() => undefined);
  }

  async items(orderId: string): Promise<ServiceItem[]> {
    const { data, error } = await this.sb.from('service_items').select('*').eq('service_order_id', orderId).order('created_at');
    if (error) throw error;
    return data as ServiceItem[];
  }

  async addItem(orderId: string, item: { kind: ServiceItemKind; description: string; quantity: number; unit_cost: number }, invoice?: File): Promise<void> {
    const invoice_path = invoice ? await this.storage.uploadDocument(`service-orders/${orderId}`, invoice) : null;
    const { error } = await this.sb.from('service_items').insert({ service_order_id: orderId, ...item, invoice_path });
    if (error) {
      if (invoice_path) await this.storage.remove('documents', [invoice_path]).catch(() => undefined);
      throw error;
    }
  }

  async removeItem(item: ServiceItem): Promise<void> {
    const { error } = await this.sb.from('service_items').delete().eq('id', item.id);
    if (error) throw error;
    await this.storage.remove('documents', [item.invoice_path]).catch(() => undefined);
  }

  async mechanics(): Promise<{ id: string; full_name: string }[]> {
    const { data, error } = await this.sb.from('profiles').select('id, full_name').in('role', ['mechanic', 'manager', 'admin']).eq('active', true).order('full_name');
    if (error) throw error;
    return data as { id: string; full_name: string }[];
  }

  async vehicleOptions(): Promise<{ id: string; label: string }[]> {
    const { data, error } = await this.sb.from('vehicles').select('id, brand, model, plate').neq('status', 'sold').order('brand').range(0, 1999);
    if (error) throw error;
    return (data ?? []).map((v) => ({ id: v.id as string, label: `${v.brand} ${v.model} ${v.plate ?? ''}`.trim() }));
  }
}
