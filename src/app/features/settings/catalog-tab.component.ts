import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Category, CostCenter, SalesGoal, TxKind } from '../../core/models/models';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import { formatCurrency, formatMonth, todayIso } from '../../core/utils/format';
import { CurrencyInputComponent } from '../../shared/ui/currency-input.component';
import { FieldComponent } from '../../shared/ui/field.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { ModalComponent } from '../../shared/ui/modal.component';
import { SettingsService } from './settings.service';

@Component({
  selector: 'app-catalog-tab',
  imports: [ReactiveFormsModule, IconComponent, ModalComponent, FieldComponent, CurrencyInputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="grid gap-4 lg:grid-cols-2">
      <section class="card p-4">
        <div class="mb-3 flex items-center justify-between"><h2 class="text-sm font-semibold">Categorias financeiras</h2>
          <button type="button" class="btn-outline" (click)="openCategory(null)"><ui-icon name="plus" [size]="16" />Nova</button></div>
        @for (kind of kinds; track kind.value) {
          <h3 class="mt-2 mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{{ kind.label }}</h3>
          <ul class="divide-y divide-border text-sm">
            @for (c of categoriesOf(kind.value); track c.id) {
              <li class="flex items-center gap-2 py-1.5">
                <span class="size-3 rounded-full" [style.background]="c.color"></span><span class="flex-1">{{ c.name }}</span>
                <button type="button" class="btn-icon size-8" aria-label="Editar categoria" (click)="openCategory(c)"><ui-icon name="edit" [size]="16" /></button>
                <button type="button" class="btn-icon size-8 text-danger" aria-label="Excluir categoria" (click)="removeCategory(c)"><ui-icon name="trash" [size]="16" /></button>
              </li>
            }
          </ul>
        }
      </section>

      <div class="space-y-4">
        <section class="card p-4">
          <h2 class="mb-3 text-sm font-semibold">Centros de custo</h2>
          <ul class="mb-3 divide-y divide-border text-sm">
            @for (c of centers(); track c.id) {
              <li class="flex items-center gap-2 py-1.5"><span class="flex-1">{{ c.name }}</span>
                <span class="text-xs text-muted-foreground">{{ c.dre_group === 'vehicle' ? 'Custo de veículo' : 'Operacional' }}</span>
                <button type="button" class="btn-icon size-8 text-danger" aria-label="Excluir centro de custo" (click)="removeCenter(c)"><ui-icon name="trash" [size]="16" /></button></li>
            }
          </ul>
          <form [formGroup]="centerForm" (ngSubmit)="addCenter()" class="flex flex-wrap gap-2">
            <input class="input min-w-40 flex-1" formControlName="name" placeholder="Novo centro de custo" aria-label="Nome do centro de custo" />
            <select class="input w-auto" formControlName="dre_group" aria-label="Grupo no DRE"><option value="operating">Operacional</option><option value="vehicle">Custo de veículo</option></select>
            <button type="submit" class="btn-outline">Adicionar</button>
          </form>
        </section>

        <section class="card p-4">
          <h2 class="mb-3 text-sm font-semibold">Metas de vendas (empresa)</h2>
          <form [formGroup]="goalForm" (ngSubmit)="saveGoal()" class="mb-3 grid gap-2 sm:grid-cols-4">
            <label><span class="label">Mês</span><input class="input" type="month" formControlName="month" /></label>
            <label class="sm:col-span-2"><span class="label">Meta de faturamento</span><ui-currency-input formControlName="target_amount" /></label>
            <label><span class="label">Unidades</span><input class="input" type="number" min="0" formControlName="target_units" /></label>
            <div class="sm:col-span-4 sm:text-right"><button type="submit" class="btn-outline">Salvar meta</button></div>
          </form>
          <ul class="divide-y divide-border text-sm">
            @for (g of goals(); track g.id) {
              <li class="flex items-center justify-between py-1.5"><span>{{ monthLabel(g.month) }}</span><span class="tabular-nums">{{ money(g.target_amount) }} · {{ g.target_units }} un.</span>
                <button type="button" class="btn-icon size-8 text-danger" aria-label="Excluir meta" (click)="removeGoal(g)"><ui-icon name="trash" [size]="16" /></button></li>
            } @empty { <li class="py-2 text-muted-foreground">Nenhuma meta cadastrada.</li> }
          </ul>
        </section>
      </div>
    </div>

    <ui-modal [(open)]="categoryOpen" [title]="editing() ? 'Editar categoria' : 'Nova categoria'" size="sm">
      <form [formGroup]="categoryForm" class="space-y-3" novalidate>
        <ui-field label="Nome" [control]="categoryForm.controls.name"><input class="input" formControlName="name" /></ui-field>
        <ui-field label="Tipo" [control]="categoryForm.controls.kind"><select class="input" formControlName="kind"><option value="income">Receita</option><option value="expense">Despesa</option></select></ui-field>
        <ui-field label="Cor" [control]="categoryForm.controls.color"><input class="input h-10 p-1" type="color" formControlName="color" /></ui-field>
      </form>
      <ng-container footer>
        <button type="button" class="btn-outline" (click)="categoryOpen.set(false)">Cancelar</button>
        <button type="button" class="btn-primary" (click)="saveCategory()">Salvar</button>
      </ng-container>
    </ui-modal>
  `,
})
export class CatalogTabComponent {
  private readonly service = inject(SettingsService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly fb = inject(FormBuilder);

  protected readonly kinds: { value: TxKind; label: string }[] = [{ value: 'income', label: 'Receitas' }, { value: 'expense', label: 'Despesas' }];
  protected readonly categories = signal<Category[]>([]);
  protected readonly centers = signal<CostCenter[]>([]);
  protected readonly goals = signal<SalesGoal[]>([]);
  protected readonly categoryOpen = signal(false);
  protected readonly editing = signal<Category | null>(null);

  protected readonly categoryForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(60)]],
    kind: this.fb.nonNullable.control<TxKind>('expense'),
    color: ['#64748b'],
  });
  protected readonly centerForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(60)]],
    dre_group: this.fb.nonNullable.control<'vehicle' | 'operating'>('operating'),
  });
  protected readonly goalForm = this.fb.nonNullable.group({
    month: [todayIso().slice(0, 7), Validators.required],
    target_amount: this.fb.nonNullable.control(0, Validators.min(0)),
    target_units: this.fb.nonNullable.control(0, Validators.min(0)),
  });

  protected readonly money = formatCurrency;
  protected readonly monthLabel = (m: string) => formatMonth(m.slice(0, 7));

  constructor() {
    void this.load();
  }

  protected categoriesOf(kind: TxKind): Category[] {
    return this.categories().filter((c) => c.kind === kind);
  }

  protected openCategory(c: Category | null): void {
    this.editing.set(c);
    this.categoryForm.reset({ name: c?.name ?? '', kind: c?.kind ?? 'expense', color: c?.color ?? '#64748b' });
    this.categoryOpen.set(true);
  }

  protected async saveCategory(): Promise<void> {
    if (this.categoryForm.invalid) return this.categoryForm.markAllAsTouched();
    const v = this.categoryForm.getRawValue();
    if (await this.toast.attempt(this.service.saveCategory(this.editing()?.id ?? null, { ...v, name: v.name.trim() }).then(() => true), 'Categoria salva.')) {
      this.categoryOpen.set(false);
      await this.load();
    }
  }

  protected async removeCategory(c: Category): Promise<void> {
    if (!(await this.confirm.confirm({ title: 'Excluir categoria?', message: `${c.name}. Lançamentos existentes ficam sem categoria.`, confirmLabel: 'Excluir', danger: true }))) return;
    if (await this.toast.attempt(this.service.removeCategory(c.id).then(() => true))) await this.load();
  }

  protected async addCenter(): Promise<void> {
    if (this.centerForm.invalid) return this.centerForm.markAllAsTouched();
    const v = this.centerForm.getRawValue();
    const code = v.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (await this.toast.attempt(this.service.saveCostCenter({ code, name: v.name.trim(), dre_group: v.dre_group }).then(() => true), 'Centro de custo criado.')) {
      this.centerForm.reset({ name: '', dre_group: 'operating' });
      await this.load();
    }
  }

  protected async removeCenter(c: CostCenter): Promise<void> {
    if (!(await this.confirm.confirm({ title: 'Excluir centro de custo?', message: c.name, confirmLabel: 'Excluir', danger: true }))) return;
    if (await this.toast.attempt(this.service.removeCostCenter(c.id).then(() => true))) await this.load();
  }

  protected async saveGoal(): Promise<void> {
    if (this.goalForm.invalid) return;
    const v = this.goalForm.getRawValue();
    if (await this.toast.attempt(this.service.saveGoal(`${v.month}-01`, v.target_amount, v.target_units).then(() => true), 'Meta salva.')) await this.load();
  }

  protected async removeGoal(g: SalesGoal): Promise<void> {
    if (await this.toast.attempt(this.service.removeGoal(g.id).then(() => true))) await this.load();
  }

  private async load(): Promise<void> {
    const [categories, centers, goals] = await Promise.all([
      this.service.categories().catch(() => []), this.service.costCenters().catch(() => []), this.service.goals().catch(() => []),
    ]);
    this.categories.set(categories);
    this.centers.set(centers);
    this.goals.set(goals);
  }
}
