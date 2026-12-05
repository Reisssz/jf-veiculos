import { Injectable, inject } from '@angular/core';
import type { SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../../environments/environment';
import { LoadingService } from './loading.service';
import { ToastService } from './toast.service';

/**
 * supabase-js is ~270 kB, so it is fetched on demand: public pages (login/register) stay light and
 * only load it when a session exists or a form is submitted. `client` is safe inside any authenticated feature.
 */
@Injectable({ providedIn: 'root' })
export class SupabaseService {
  readonly isConfigured = !environment.supabaseUrl.includes('YOUR-PROJECT');
  private instance: SupabaseClient | null = null;
  private pending: Promise<SupabaseClient> | null = null;
  private readonly loading = inject(LoadingService);
  private readonly toast = inject(ToastService);

  get client(): SupabaseClient {
    if (!this.instance) throw new Error('Cliente Supabase ainda não carregado.');
    return this.instance;
  }

  load(): Promise<SupabaseClient> {
    this.pending ??= import('@supabase/supabase-js').then(({ createClient }) => {
      this.instance = createClient(environment.supabaseUrl, environment.supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
        global: { fetch: this.instrumentedFetch },
      });
      return this.instance;
    });
    return this.pending;
  }

  /** Single choke point for every API call: global loading bar and server/network error toasts. */
  private readonly instrumentedFetch: typeof fetch = async (input, init) => {
    this.loading.start();
    try {
      const res = await fetch(input, init);
      if (res.status >= 500) this.toast.error('Erro no servidor. Tente novamente em instantes.');
      return res;
    } catch (err) {
      this.toast.error('Sem conexão com o servidor.');
      throw err;
    } finally {
      this.loading.stop();
    }
  };
}
