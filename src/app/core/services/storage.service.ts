import { Injectable, inject } from '@angular/core';
import { compressImage } from '../utils/image';
import { AuthService } from './auth.service';
import { SupabaseService } from './supabase.service';

export type Bucket = 'vehicle-media' | 'documents' | 'company-assets';

@Injectable({ providedIn: 'root' })
export class StorageService {
  private readonly sb = inject(SupabaseService).client;
  private readonly auth = inject(AuthService);
  private readonly cache = new Map<string, { url: string; expiresAt: number }>();
  private static readonly TTL = 3000;

  private get companyId(): string {
    const id = this.auth.companyId();
    if (!id) throw new Error('Sessão inválida');
    return id;
  }

  /** Compresses client-side, then stores the full image and a thumbnail. */
  async uploadVehicleImage(vehicleId: string, file: File): Promise<{ storage_path: string; thumb_path: string }> {
    const { full, thumb } = await compressImage(file);
    const base = `${this.companyId}/${vehicleId}/${crypto.randomUUID()}`;
    const storage_path = `${base}.jpg`;
    const thumb_path = `${base}_thumb.jpg`;
    await this.upload('vehicle-media', storage_path, full, 'image/jpeg');
    await this.upload('vehicle-media', thumb_path, thumb, 'image/jpeg');
    return { storage_path, thumb_path };
  }

  async uploadDocument(scope: string, file: File): Promise<string> {
    const safeName = file.name.normalize('NFD').replace(/[^\w.\-]+/g, '_').slice(-80);
    const path = `${this.companyId}/${scope}/${crypto.randomUUID()}-${safeName}`;
    await this.upload('documents', path, file, file.type || 'application/octet-stream');
    return path;
  }

  async uploadCompanyLogo(file: File): Promise<string> {
    const path = `${this.companyId}/logo-${Date.now()}.png`;
    await this.upload('company-assets', path, file, file.type);
    return this.sb.storage.from('company-assets').getPublicUrl(path).data.publicUrl;
  }

  async upload(bucket: Bucket, path: string, body: Blob, contentType: string): Promise<void> {
    const { error } = await this.sb.storage.from(bucket).upload(path, body, { contentType, upsert: false });
    if (error) throw error;
  }

  async remove(bucket: Bucket, paths: (string | null | undefined)[]): Promise<void> {
    const list = paths.filter((p): p is string => !!p);
    if (!list.length) return;
    const { error } = await this.sb.storage.from(bucket).remove(list);
    if (error) throw error;
  }

  async signedUrl(bucket: Bucket, path: string): Promise<string> {
    return (await this.signedUrls(bucket, [path])).get(path) ?? '';
  }

  /** Batch signing with a short-lived cache, so lists don't re-sign on every render. */
  async signedUrls(bucket: Bucket, paths: (string | null | undefined)[]): Promise<Map<string, string>> {
    const now = Date.now();
    const result = new Map<string, string>();
    const missing: string[] = [];
    for (const p of new Set(paths.filter((x): x is string => !!x))) {
      const hit = this.cache.get(`${bucket}:${p}`);
      if (hit && hit.expiresAt > now) result.set(p, hit.url);
      else missing.push(p);
    }
    if (missing.length) {
      const { data, error } = await this.sb.storage.from(bucket).createSignedUrls(missing, 3600);
      if (error) throw error;
      for (const item of data) {
        if (item.signedUrl && item.path) {
          result.set(item.path, item.signedUrl);
          this.cache.set(`${bucket}:${item.path}`, { url: item.signedUrl, expiresAt: now + StorageService.TTL * 1000 });
        }
      }
    }
    return result;
  }
}
