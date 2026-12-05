import { Injectable, effect, signal } from '@angular/core';

export type Theme = 'light' | 'dark';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly theme = signal<Theme>(
    document.documentElement.classList.contains('dark') ? 'dark' : 'light',
  );

  constructor() {
    effect(() => {
      const dark = this.theme() === 'dark';
      document.documentElement.classList.toggle('dark', dark);
      localStorage.setItem('jf-theme', this.theme());
    });
  }

  toggle(): void {
    this.theme.update((t) => (t === 'dark' ? 'light' : 'dark'));
  }
}
