import { Injectable, inject } from '@angular/core';
import {
  Vehicle, VehicleCost, VehicleDamage, VehicleDocument, VehicleFinancials, VehiclePhoto, VehicleStatus, VehicleStatusHistory,
} from '../../core/models/models';
import { StorageService } from '../../core/services/storage.service';
import { SupabaseService } from '../../core/services/supabase.service';

export type VehicleInput = Partial<Omit<Vehicle, 'id' | 'company_id' | 'created_at' | 'sold_date'>>;

@Injectable({ providedIn: 'root' })
export class VehicleService {
  private readonly sb = inject(SupabaseService).client;
  private readonly storage = inject(StorageService);

  async list(): Promise<VehicleFinancials[]> {
    const { data, error } = await this.sb.from('v_vehicle_financials').select('*').order('created_at', { ascending: false }).range(0, 1999);
    if (error) throw error;
    return data as VehicleFinancials[];
  }

  async get(id: string): Promise<VehicleFinancials> {
    const { data, error } = await this.sb.from('v_vehicle_financials').select('*').eq('id', id).single();
    if (error) throw error;
    return data as VehicleFinancials;
  }

  async getBasic(id: string): Promise<Vehicle> {
    const { data, error } = await this.sb.from('vehicles').select('*').eq('id', id).single();
    if (error) throw error;
    return data as Vehicle;
  }

  async create(input: VehicleInput): Promise<Vehicle> {
    const { data, error } = await this.sb.from('vehicles').insert(this.clean(input)).select().single();
    if (error) throw error;
    return data as Vehicle;
  }

  async update(id: string, input: VehicleInput): Promise<void> {
    const { error } = await this.sb.from('vehicles').update(this.clean(input)).eq('id', id);
    if (error) throw error;
  }

  /** Moving to "sold" requires the sale price; leaving "sold" clears it (profit view recalculates automatically). */
  async changeStatus(id: string, status: VehicleStatus, salePrice?: number | null, soldDate?: string | null): Promise<void> {
    const patch: Record<string, unknown> = { status, sale_price: status === 'sold' ? salePrice ?? null : null };
    if (status === 'sold' && soldDate) patch['sold_date'] = soldDate;
    const { error } = await this.sb.from('vehicles').update(patch).eq('id', id);
    if (error) throw error;
  }

  async remove(id: string): Promise<void> {
    const [photos, damages, docs] = await Promise.all([this.photos(id), this.damages(id), this.documents(id)]);
    const { error } = await this.sb.from('vehicles').delete().eq('id', id);
    if (error) throw error;
    await this.storage.remove('vehicle-media', [
      ...photos.flatMap((p) => [p.storage_path, p.thumb_path]),
      ...damages.flatMap((d) => [d.storage_path, d.thumb_path]),
    ]).catch(() => undefined);
    await this.storage.remove('documents', docs.map((d) => d.storage_path)).catch(() => undefined);
  }

  async history(id: string): Promise<VehicleStatusHistory[]> {
    const { data, error } = await this.sb.from('vehicle_status_history').select('*').eq('vehicle_id', id).order('created_at', { ascending: false });
    if (error) throw error;
    return data as VehicleStatusHistory[];
  }

  // ---- photos ----
  async photos(vehicleId: string): Promise<VehiclePhoto[]> {
    const { data, error } = await this.sb.from('vehicle_photos').select('*').eq('vehicle_id', vehicleId).order('position').order('created_at');
    if (error) throw error;
    return data as VehiclePhoto[];
  }

  async addPhotos(vehicleId: string, files: File[], existingCount: number): Promise<void> {
    let position = existingCount;
    for (const file of files) {
      const paths = await this.storage.uploadVehicleImage(vehicleId, file);
      const { error } = await this.sb.from('vehicle_photos').insert({ vehicle_id: vehicleId, ...paths, position, is_cover: position === 0 });
      if (error) throw error;
      position++;
    }
  }

  async setCover(vehicleId: string, photoId: string): Promise<void> {
    await this.sb.from('vehicle_photos').update({ is_cover: false }).eq('vehicle_id', vehicleId);
    const { error } = await this.sb.from('vehicle_photos').update({ is_cover: true }).eq('id', photoId);
    if (error) throw error;
  }

  async removePhoto(photo: VehiclePhoto): Promise<void> {
    const { error } = await this.sb.from('vehicle_photos').delete().eq('id', photo.id);
    if (error) throw error;
    await this.storage.remove('vehicle-media', [photo.storage_path, photo.thumb_path]).catch(() => undefined);
  }

  // ---- damages ----
  async damages(vehicleId: string): Promise<VehicleDamage[]> {
    const { data, error } = await this.sb.from('vehicle_damages').select('*').eq('vehicle_id', vehicleId).order('created_at');
    if (error) throw error;
    return data as VehicleDamage[];
  }

  async uploadDamageImage(vehicleId: string, file: File): Promise<{ storage_path: string; thumb_path: string }> {
    return this.storage.uploadVehicleImage(vehicleId, file);
  }

  async saveDamage(vehicleId: string, id: string | null, input: Partial<VehicleDamage>): Promise<void> {
    const query = id
      ? this.sb.from('vehicle_damages').update(input).eq('id', id)
      : this.sb.from('vehicle_damages').insert({ ...input, vehicle_id: vehicleId });
    const { error } = await query;
    if (error) throw error;
  }

  async removeDamage(damage: VehicleDamage, otherUsers: number): Promise<void> {
    const { error } = await this.sb.from('vehicle_damages').delete().eq('id', damage.id);
    if (error) throw error;
    if (damage.storage_path && otherUsers === 0) {
      await this.storage.remove('vehicle-media', [damage.storage_path, damage.thumb_path]).catch(() => undefined);
    }
  }

  // ---- documents ----
  async documents(vehicleId: string): Promise<VehicleDocument[]> {
    const { data, error } = await this.sb.from('vehicle_documents').select('*').eq('vehicle_id', vehicleId).order('created_at', { ascending: false });
    if (error) throw error;
    return data as VehicleDocument[];
  }

  async addDocument(vehicleId: string, file: File, meta: Pick<VehicleDocument, 'doc_type' | 'name' | 'expires_on'>): Promise<void> {
    const storage_path = await this.storage.uploadDocument(`vehicles/${vehicleId}`, file);
    const { error } = await this.sb.from('vehicle_documents').insert({ vehicle_id: vehicleId, storage_path, ...meta });
    if (error) {
      await this.storage.remove('documents', [storage_path]).catch(() => undefined);
      throw error;
    }
  }

  async removeDocument(doc: VehicleDocument): Promise<void> {
    const { error } = await this.sb.from('vehicle_documents').delete().eq('id', doc.id);
    if (error) throw error;
    await this.storage.remove('documents', [doc.storage_path]).catch(() => undefined);
  }

  // ---- costs ----
  async costs(vehicleId: string): Promise<VehicleCost[]> {
    const { data, error } = await this.sb.from('vehicle_costs').select('*').eq('vehicle_id', vehicleId).order('incurred_on', { ascending: false });
    if (error) throw error;
    return data as VehicleCost[];
  }

  async addCost(vehicleId: string, cost: Pick<VehicleCost, 'category' | 'description' | 'amount' | 'incurred_on'>): Promise<void> {
    const { error } = await this.sb.from('vehicle_costs').insert({ vehicle_id: vehicleId, ...cost });
    if (error) throw error;
  }

  async removeCost(id: string): Promise<void> {
    const { error } = await this.sb.from('vehicle_costs').delete().eq('id', id);
    if (error) throw error;
  }

  private clean(input: VehicleInput): VehicleInput {
    const out: Record<string, unknown> = { ...input };
    for (const key of ['plate', 'chassis', 'renavam', 'version', 'color', 'supplier', 'notes']) {
      if (typeof out[key] === 'string') out[key] = (out[key] as string).trim() || null;
    }
    if (typeof out['plate'] === 'string') out['plate'] = (out['plate'] as string).toUpperCase();
    if (typeof out['chassis'] === 'string') out['chassis'] = (out['chassis'] as string).toUpperCase();
    return out as VehicleInput;
  }
}
