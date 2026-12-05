import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { INTERACTION_LABELS, LEAD_SOURCE_LABELS, LEAD_SOURCE_OPTIONS } from '../../core/models/labels';
import { Customer } from '../../core/models/models';
import { ToastService } from '../../core/services/toast.service';
import { formatDate, obfuscateDocument, todayIso } from '../../core/utils/format';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { Column, DataTableComponent } from '../../shared/ui/data-table.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { CustomerFormComponent } from './customer-form.component';
import { CustomerService, PendingTask } from './customer.service';

@Component({
  selector: 'app-customer-list',
  imports: [FormsModule, RouterLink, PageHeaderComponent, DataTableComponent, IconComponent, CustomerFormComponent, BadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Clientes" [subtitle]="rows().length + ' cadastrados'">
      <button type="button" class="btn-primary" (click)="formOpen.set(true)"><ui-icon name="plus" [size]="16" />Novo cliente</button>
    </ui-page-header>

    @if (tasks().length) {
      <section class="card mb-4 p-4" aria-label="Follow-ups pendentes">
        <h2 class="mb-2 text-sm font-semibold">Follow-ups pendentes</h2>
        <ul class="divide-y divide-border text-sm">
          @for (t of tasks(); track t.id) {
            <li class="flex items-center justify-between gap-3 py-2">
              <a [routerLink]="['/clientes', t.customer?.id]" class="min-w-0 truncate hover:underline"><strong>{{ t.customer?.name }}</strong> · {{ labels[t.type] }}: {{ t.description }}</a>
              <ui-badge [tone]="t.due_date! < today ? 'danger' : 'warning'">{{ date(t.due_date) }}</ui-badge>
            </li>
          }
        </ul>
      </section>
    }

    <div class="card mb-4 flex flex-wrap items-end gap-3 p-3">
      <label class="min-w-56 flex-1"><span class="label">Buscar</span><input class="input" type="search" placeholder="Nome, documento, telefone ou e-mail" [ngModel]="search()" (ngModelChange)="search.set($event)" /></label>
      <label><span class="label">Origem</span><select class="input" [ngModel]="source()" (ngModelChange)="source.set($event)"><option value="">Todas</option>@for (o of sources; track o.value) { <option [value]="o.value">{{ o.label }}</option> }</select></label>
      <label><span class="label">Tipo</span><select class="input" [ngModel]="type()" (ngModelChange)="type.set($event)"><option value="">Todos</option><option value="individual">Pessoa física</option><option value="company">Pessoa jurídica</option></select></label>
    </div>

    <ui-data-table [columns]="columns" [rows]="filtered()" [loading]="loading()" [pageSize]="15" [clickable]="true" (rowClick)="open($event)" emptyText="Nenhum cliente encontrado." />

    <app-customer-form [(open)]="formOpen" (saved)="onSaved($event)" />
  `,
})
export class CustomerListComponent {
  private readonly service = inject(CustomerService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly sources = LEAD_SOURCE_OPTIONS;
  protected readonly labels = INTERACTION_LABELS;
  protected readonly rows = signal<Customer[]>([]);
  protected readonly tasks = signal<PendingTask[]>([]);
  protected readonly loading = signal(true);
  protected readonly formOpen = signal(false);
  protected readonly search = signal('');
  protected readonly source = signal('');
  protected readonly type = signal('');
  protected readonly today = todayIso();
  protected readonly date = formatDate;

  protected readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    return this.rows().filter((c) => {
      if (this.source() && c.lead_source !== this.source()) return false;
      if (this.type() && c.person_type !== this.type()) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || (c.email ?? '').toLowerCase().includes(q)
        || (digits.length > 2 && `${c.document ?? ''}${c.phone ?? ''}`.replace(/\D/g, '').includes(digits));
    });
  });

  protected readonly columns: Column<Customer>[] = [
    { key: 'name', label: 'Nome', sortable: true },
    { key: 'person_type', label: 'Tipo', value: (c) => (c.person_type === 'company' ? 'PJ' : 'PF') },
    { key: 'document', label: 'Documento', value: (c) => (c.person_type === 'company' ? c.document : obfuscateDocument(c.document)) },
    { key: 'phone', label: 'Telefone' },
    { key: 'city', label: 'Cidade', sortable: true, value: (c) => (c.city ? `${c.city}${c.state ? '/' + c.state : ''}` : '') },
    { key: 'lead_source', label: 'Origem', value: (c) => LEAD_SOURCE_LABELS[c.lead_source] },
    { key: 'created_at', label: 'Cadastro', sortable: true, value: (c) => formatDate(c.created_at) },
  ];

  constructor() {
    void this.load();
    void this.service.pendingTasks().then((t) => this.tasks.set(t)).catch(() => undefined);
  }

  protected open(c: Customer): void {
    void this.router.navigate(['/clientes', c.id]);
  }

  protected onSaved(c: Customer): void {
    void this.router.navigate(['/clientes', c.id]);
  }

  private async load(): Promise<void> {
    const rows = await this.toast.attempt(this.service.list());
    if (rows) this.rows.set(rows);
    this.loading.set(false);
  }
}
