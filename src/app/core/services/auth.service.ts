import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../../environments/environment';
import { AppRole, Company, Profile } from '../models/models';
import { SupabaseService } from './supabase.service';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly supabase = inject(SupabaseService);
  private readonly router = inject(Router);
  private listening = false;

  readonly session = signal<Session | null>(null);
  readonly profile = signal<Profile | null>(null);
  readonly company = signal<Company | null>(null);
  readonly ready = signal(false);

  readonly user = computed(() => this.session()?.user ?? null);
  readonly isAuthenticated = computed(() => this.session() !== null && this.profile() !== null);
  readonly role = computed<AppRole | null>(() => this.profile()?.role ?? null);
  readonly companyId = computed(() => this.profile()?.company_id ?? null);

  /** Runs once at startup (app initializer): restores the persisted session, loading supabase-js only if one may exist. */
  async init(): Promise<void> {
    if (this.mayHaveSession()) {
      try {
        const sb = await this.client();
        const { data } = await sb.auth.getSession();
        this.session.set(data.session);
        if (data.session) await this.loadProfile();
      } catch {
        this.session.set(null);
      }
    }
    this.ready.set(true);
  }

  hasRole(...roles: AppRole[]): boolean {
    const r = this.role();
    return r !== null && roles.includes(r);
  }

  async loadProfile(): Promise<void> {
    const uid = this.session()?.user.id;
    if (!uid) return;
    const sb = await this.client();
    const { data } = await sb.from('profiles').select('*, company:companies!profiles_company_id_fkey(*)').eq('id', uid).maybeSingle();
    if (!data) {
      await sb.auth.signOut();
      return;
    }
    const { company, ...profile } = data as Profile & { company: Company };
    this.profile.set(profile);
    this.company.set(company);
  }

  async refreshCompany(): Promise<void> {
    const id = this.companyId();
    if (!id) return;
    const { data } = await this.supabase.client.from('companies').select('*').eq('id', id).single();
    if (data) this.company.set(data as Company);
  }

  async signIn(email: string, password: string): Promise<void> {
    const sb = await this.client();
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    await this.loadProfile();
  }

  /** Returns true when a session was created immediately (email confirmation disabled). */
  async signUp(input: { email: string; password: string; fullName: string; companyName: string }): Promise<boolean> {
    const sb = await this.client();
    const { data, error } = await sb.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        data: { full_name: input.fullName, company_name: input.companyName },
        emailRedirectTo: `${window.location.origin}/login`,
      },
    });
    if (error) throw error;
    if (data.session) await this.loadProfile();
    return data.session !== null;
  }

  async signInWithGoogle(): Promise<void> {
    if (!environment.enableGoogleLogin) return;
    const sb = await this.client();
    const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${window.location.origin}/dashboard` } });
    if (error) throw error;
  }

  async sendPasswordReset(email: string): Promise<void> {
    const sb = await this.client();
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/redefinir-senha` });
    if (error) throw error;
  }

  async updatePassword(password: string): Promise<void> {
    const sb = await this.client();
    const { error } = await sb.auth.updateUser({ password });
    if (error) throw error;
  }

  async signOut(): Promise<void> {
    const sb = await this.client();
    await sb.auth.signOut();
    this.profile.set(null);
    this.company.set(null);
    await this.router.navigate(['/login']);
  }

  /** Loads supabase-js and subscribes to auth changes exactly once. */
  private async client(): Promise<SupabaseClient> {
    const sb = await this.supabase.load();
    if (!this.listening) {
      this.listening = true;
      sb.auth.onAuthStateChange((event, session) => {
        this.session.set(session);
        if (!session) {
          this.profile.set(null);
          this.company.set(null);
        } else if (this.profile()?.id !== session.user.id && event !== 'TOKEN_REFRESHED') {
          // Deferred: awaiting Supabase calls inside this callback can deadlock the auth lock
          setTimeout(() => void this.loadProfile(), 0);
        }
      });
    }
    return sb;
  }

  /** A persisted session or an auth redirect (recovery/OAuth/confirmation) in the URL. */
  private mayHaveSession(): boolean {
    const stored = Object.keys(localStorage).some((k) => k.startsWith('sb-') && k.endsWith('-auth-token'));
    const redirect = /access_token|refresh_token|[?&]code=|error_description/.test(window.location.hash + window.location.search);
    return stored || redirect;
  }
}
