import { Injectable, computed, inject, signal } from '@angular/core';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { AppNotification } from '../models/models';
import { AuthService } from './auth.service';
import { SupabaseService } from './supabase.service';
import { ToastService } from './toast.service';

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly sb = inject(SupabaseService).client;
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private channel: RealtimeChannel | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  readonly items = signal<AppNotification[]>([]);
  readonly unread = computed(() => this.items().filter((n) => !n.read_at).length);
  readonly browserPushEnabled = signal(typeof Notification !== 'undefined' && Notification.permission === 'granted');

  /** Generates alerts server-side, loads them and listens for new ones in real time. */
  async start(): Promise<void> {
    const companyId = this.auth.companyId();
    if (!companyId || this.channel) return;

    await this.sb.rpc('generate_alerts');
    await this.load();

    this.channel = this.sb
      .channel(`notifications:${companyId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `company_id=eq.${companyId}` }, (payload) => {
        const n = payload.new as AppNotification;
        this.items.update((list) => [n, ...list]);
        this.toast.info(n.title);
        if (this.browserPushEnabled()) new Notification(n.title, { body: n.body ?? undefined });
      })
      .subscribe();

    this.timer = setInterval(() => void this.sb.rpc('generate_alerts'), 30 * 60 * 1000);
  }

  stop(): void {
    if (this.channel) void this.sb.removeChannel(this.channel);
    if (this.timer) clearInterval(this.timer);
    this.channel = null;
    this.timer = null;
    this.items.set([]);
  }

  async load(): Promise<void> {
    const { data } = await this.sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(50);
    this.items.set((data ?? []) as AppNotification[]);
  }

  async markRead(id: string): Promise<void> {
    const readAt = new Date().toISOString();
    this.items.update((list) => list.map((n) => (n.id === id ? { ...n, read_at: readAt } : n)));
    await this.sb.from('notifications').update({ read_at: readAt }).eq('id', id);
  }

  async markAllRead(): Promise<void> {
    const ids = this.items().filter((n) => !n.read_at).map((n) => n.id);
    if (!ids.length) return;
    const readAt = new Date().toISOString();
    this.items.update((list) => list.map((n) => ({ ...n, read_at: n.read_at ?? readAt })));
    await this.sb.from('notifications').update({ read_at: readAt }).in('id', ids);
  }

  async enableBrowserPush(): Promise<void> {
    if (typeof Notification === 'undefined') return;
    const permission = await Notification.requestPermission();
    this.browserPushEnabled.set(permission === 'granted');
  }
}
