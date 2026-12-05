import { Injectable, signal } from '@angular/core';
import { friendlyError } from '../utils/errors';

export interface Toast {
  id: number;
  kind: 'success' | 'error' | 'info';
  message: string;
}

@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly toasts = signal<Toast[]>([]);
  private seq = 0;

  success(message: string): void { this.push('success', message); }
  error(message: string): void { this.push('error', message); }
  info(message: string): void { this.push('info', message); }

  dismiss(id: number): void {
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }

  /** Awaits a promise; toasts the translated error and resolves to undefined on failure. */
  async attempt<T>(work: PromiseLike<T>, successMessage?: string): Promise<T | undefined> {
    try {
      const result = await work;
      if (successMessage) this.success(successMessage);
      return result;
    } catch (err) {
      this.error(friendlyError(err));
      return undefined;
    }
  }

  private push(kind: Toast['kind'], message: string): void {
    const id = ++this.seq;
    this.toasts.update((list) => [...list.slice(-3), { id, kind, message }]);
    setTimeout(() => this.dismiss(id), kind === 'error' ? 7000 : 4000);
  }
}
