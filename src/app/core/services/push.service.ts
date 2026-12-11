import { Injectable, inject, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { SupabaseService } from './supabase.service';

const SW_URL = '/push-sw.js';

function urlBase64ToBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const base64 = (base64Url + '='.repeat((4 - (base64Url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

@Injectable({ providedIn: 'root' })
export class PushService {
  private readonly supabase = inject(SupabaseService);

  readonly supported = typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  readonly permission = signal<NotificationPermission>(this.supported ? Notification.permission : 'denied');
  /** True when this browser has an active push subscription registered for the logged-in user. */
  readonly subscribed = signal(false);

  /** Syncs `subscribed` with the browser (call after login / when the page opens). */
  async refresh(): Promise<void> {
    if (!this.supported) return;
    this.permission.set(Notification.permission);
    const reg = await navigator.serviceWorker.getRegistration(SW_URL);
    this.subscribed.set(!!(await reg?.pushManager.getSubscription()) && Notification.permission === 'granted');
  }

  async enable(): Promise<void> {
    if (!this.supported) throw new Error('Este navegador não suporta notificações push.');
    const permission = await Notification.requestPermission();
    this.permission.set(permission);
    if (permission !== 'granted') throw new Error('Permissão negada. Libere as notificações nas configurações do navegador para este site.');

    const reg = await navigator.serviceWorker.register(SW_URL);
    await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToBytes(environment.vapidPublicKey) }));

    const json = sub.toJSON();
    const { error } = await this.supabase.client.rpc('save_push_subscription', {
      p_endpoint: sub.endpoint,
      p_p256dh: json.keys?.['p256dh'],
      p_auth: json.keys?.['auth'],
      p_user_agent: navigator.userAgent.slice(0, 200),
    });
    if (error) throw error;
    this.subscribed.set(true);
  }

  async disable(): Promise<void> {
    const reg = await navigator.serviceWorker.getRegistration(SW_URL);
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await this.supabase.client.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
      await sub.unsubscribe();
    }
    this.subscribed.set(false);
  }

  /** Server waits ~10 s before pushing, so the browser can be closed right after calling this. */
  async sendTest(): Promise<number> {
    const { data, error } = await this.supabase.client.functions.invoke('push', { body: { action: 'test' } });
    if (error) {
      const res = (error as { context?: Response }).context;
      const detail = res ? ((await res.json().catch(() => null)) as { error?: string } | null)?.error : undefined;
      throw new Error(detail ?? 'Não foi possível agendar a notificação de teste.');
    }
    return (data as { delay_seconds: number }).delay_seconds;
  }
}
