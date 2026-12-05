import { ChangeDetectionStrategy, Component, ElementRef, effect, inject, model, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { NAV_ITEMS } from '../../core/navigation';
import { AuthService } from '../../core/services/auth.service';
import { SupabaseService } from '../../core/services/supabase.service';
import { IconComponent } from '../../shared/ui/icon.component';
import { ModalComponent } from '../../shared/ui/modal.component';

interface Hit {
  label: string;
  hint: string;
  icon: string;
  url: string;
}

@Component({
  selector: 'app-command-palette',
  imports: [FormsModule, ModalComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-modal [(open)]="open" title="Busca global" size="md">
      <div class="relative">
        <span class="pointer-events-none absolute top-2.5 left-3 text-muted-foreground"><ui-icon name="search" [size]="16" /></span>
        <input #box class="input pl-9" type="search" placeholder="Buscar páginas, veículos (placa/modelo) ou clientes..." aria-label="Buscar"
               [ngModel]="query()" (ngModelChange)="onQuery($event)" (keydown.arrowdown)="move(1, $event)" (keydown.arrowup)="move(-1, $event)" (keydown.enter)="go(hits()[active()])" />
      </div>
      <ul class="mt-3 max-h-72 overflow-y-auto" role="listbox">
        @for (h of hits(); track h.url + h.label; let i = $index) {
          <li role="option" [attr.aria-selected]="i === active()">
            <button type="button" class="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm" [class]="i === active() ? 'bg-accent' : 'hover:bg-muted'" (click)="go(h)">
              <ui-icon [name]="h.icon" [size]="16" />
              <span class="flex-1 truncate">{{ h.label }}</span>
              <span class="text-xs text-muted-foreground">{{ h.hint }}</span>
            </button>
          </li>
        } @empty {
          <li class="px-3 py-6 text-center text-sm text-muted-foreground">Nada encontrado.</li>
        }
      </ul>
    </ui-modal>
  `,
})
export class CommandPaletteComponent {
  readonly open = model(false);
  private readonly sb = inject(SupabaseService).client;
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly box = viewChild<ElementRef<HTMLInputElement>>('box');

  protected readonly query = signal('');
  protected readonly active = signal(0);
  protected readonly remote = signal<Hit[]>([]);
  protected readonly hits = signal<Hit[]>([]);
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      if (this.open()) {
        this.query.set('');
        this.remote.set([]);
        this.refresh();
        setTimeout(() => this.box()?.nativeElement.focus(), 30);
      }
    });
  }

  protected onQuery(value: string): void {
    this.query.set(value);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.search(value.trim()), 250);
    this.refresh();
  }

  protected move(delta: number, event: Event): void {
    event.preventDefault();
    const n = this.hits().length;
    if (n) this.active.set((this.active() + delta + n) % n);
  }

  protected go(hit: Hit | undefined): void {
    if (!hit) return;
    this.open.set(false);
    void this.router.navigateByUrl(hit.url);
  }

  private async search(q: string): Promise<void> {
    if (q.length < 2) {
      this.remote.set([]);
      this.refresh();
      return;
    }
    const term = q.replace(/[%,()]/g, ' ');
    const hits: Hit[] = [];
    const [vehicles, customers] = await Promise.all([
      this.sb.from('vehicles').select('id, brand, model, plate, status').or(`plate.ilike.%${term}%,model.ilike.%${term}%,brand.ilike.%${term}%,chassis.ilike.%${term}%`).limit(5),
      this.auth.hasRole('admin', 'manager', 'seller')
        ? this.sb.from('customers').select('id, name, document').or(`name.ilike.%${term}%,document.ilike.%${term}%`).limit(5)
        : Promise.resolve({ data: [] as { id: string; name: string; document: string | null }[] }),
    ]);
    for (const v of vehicles.data ?? []) hits.push({ label: `${v.brand} ${v.model}`, hint: v.plate ?? 'Veículo', icon: 'car', url: `/estoque/${v.id}` });
    for (const c of customers.data ?? []) hits.push({ label: c.name, hint: 'Cliente', icon: 'users', url: `/clientes/${c.id}` });
    this.remote.set(hits);
    this.refresh();
  }

  private refresh(): void {
    const q = this.query().trim().toLowerCase();
    const pages = NAV_ITEMS.filter((n) => this.auth.hasRole(...n.roles) && (!q || n.label.toLowerCase().includes(q)))
      .map((n): Hit => ({ label: n.label, hint: 'Página', icon: n.icon, url: n.path }));
    this.hits.set([...pages, ...this.remote()]);
    this.active.set(0);
  }
}
