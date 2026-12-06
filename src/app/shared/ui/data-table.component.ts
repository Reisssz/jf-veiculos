import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, Directive, TemplateRef, computed, contentChildren, inject, input, output, signal } from '@angular/core';
import { IconComponent } from './icon.component';

export interface Column<T> {
  key: string;
  label: string;
  sortable?: boolean;
  align?: 'left' | 'right' | 'center';
  value?: (row: T) => string | number | null | undefined;
  class?: string;
}

/** Custom cell: <ng-template uiCell="status" let-row>...</ng-template> */
@Directive({ selector: 'ng-template[uiCell]' })
export class CellDirective {
  readonly name = input.required<string>({ alias: 'uiCell' });
  readonly template = inject(TemplateRef);
}

@Component({
  selector: 'ui-data-table',
  imports: [NgTemplateOutlet, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card overflow-hidden">
      <div class="hidden overflow-x-auto md:block">
        <table class="w-full min-w-max text-left">
          <thead class="border-b border-border bg-muted/50">
            <tr>
              @for (c of columns(); track c.key) {
                <th class="th" [class.text-right]="c.align === 'right'" [class.text-center]="c.align === 'center'" scope="col"
                    [attr.aria-sort]="ariaSort(c)">
                  @if (c.sortable) {
                    <button type="button" class="inline-flex items-center gap-1 uppercase hover:text-foreground" (click)="sortBy(c)">
                      {{ c.label }}
                      @if (sortKey() === c.key) { <ui-icon [name]="sortDir() === 'asc' ? 'chevron-up' : 'chevron-down'" [size]="14" /> }
                    </button>
                  } @else { {{ c.label }} }
                </th>
              }
            </tr>
          </thead>
          <tbody class="divide-y divide-border">
            @if (loading()) {
              @for (i of skeletonRows; track i) {
                <tr>@for (c of columns(); track c.key) { <td class="td"><div class="skeleton h-4 w-full max-w-32"></div></td> }</tr>
              }
            } @else {
              @for (row of pageRows(); track trackFn(row, $index)) {
                <tr class="hover:bg-muted/40" [class.cursor-pointer]="clickable()" [attr.tabindex]="clickable() ? 0 : null"
                    (click)="clickable() && rowClick.emit(row)" (keydown.enter)="clickable() && rowClick.emit(row)">
                  @for (c of columns(); track c.key) {
                    <td class="td" [class]="c.class ?? ''" [class.text-right]="c.align === 'right'" [class.text-center]="c.align === 'center'">
                      @if (templateFor(c.key); as tpl) {
                        <ng-container [ngTemplateOutlet]="tpl" [ngTemplateOutletContext]="{ $implicit: row }" />
                      } @else { {{ display(c, row) }} }
                    </td>
                  }
                </tr>
              } @empty {
                <tr><td class="px-3 py-12 text-center text-sm text-muted-foreground" [attr.colspan]="columns().length">{{ emptyText() }}</td></tr>
              }
            }
          </tbody>
        </table>
      </div>
      <div class="divide-y divide-border md:hidden">
        @if (loading()) {
          @for (i of skeletonRows; track i) { <div class="space-y-2 p-3"><div class="skeleton h-4 w-2/3"></div><div class="skeleton h-3 w-full"></div></div> }
        } @else {
          @for (row of pageRows(); track trackFn(row, $index)) {
            <div class="space-y-2 p-3 active:bg-muted/50" [class.cursor-pointer]="clickable()" [attr.tabindex]="clickable() ? 0 : null"
                 (click)="clickable() && rowClick.emit(row)" (keydown.enter)="clickable() && rowClick.emit(row)">
              @if (columns()[0]; as first) {
                <div class="font-medium break-words"><ng-container [ngTemplateOutlet]="cellContent" [ngTemplateOutletContext]="{ col: first, row: row }" /></div>
              }
              <dl class="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
                @for (c of detailColumns(); track c.key) {
                  <div class="min-w-0"><dt class="text-xs text-muted-foreground">{{ c.label }}</dt>
                    <dd class="break-words"><ng-container [ngTemplateOutlet]="cellContent" [ngTemplateOutletContext]="{ col: c, row: row }" /></dd></div>
                }
              </dl>
              @if (actionColumns().length) {
                <div class="flex flex-wrap items-center justify-end gap-1 pt-1" (click)="$event.stopPropagation()">
                  @for (c of actionColumns(); track c.key) { <ng-container [ngTemplateOutlet]="cellContent" [ngTemplateOutletContext]="{ col: c, row: row }" /> }
                </div>
              }
            </div>
          } @empty {
            <p class="px-3 py-12 text-center text-sm text-muted-foreground">{{ emptyText() }}</p>
          }
        }
      </div>
      @if (!loading() && sorted().length > pageSize()) {
        <div class="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2 text-xs text-muted-foreground">
          <span>{{ from() }}–{{ to() }} de {{ sorted().length }}</span>
          <div class="flex items-center gap-1">
            <button type="button" class="btn-icon size-8" aria-label="Página anterior" [disabled]="page() === 0" (click)="page.set(page() - 1)"><ui-icon name="chevron-left" [size]="16" /></button>
            <span class="px-2">Página {{ page() + 1 }} de {{ pageCount() }}</span>
            <button type="button" class="btn-icon size-8" aria-label="Próxima página" [disabled]="page() >= pageCount() - 1" (click)="page.set(page() + 1)"><ui-icon name="chevron-right" [size]="16" /></button>
          </div>
        </div>
      }
    </div>
    <ng-template #cellContent let-c="col" let-row="row">
      @if (templateFor(c.key); as tpl) {
        <ng-container [ngTemplateOutlet]="tpl" [ngTemplateOutletContext]="{ $implicit: row }" />
      } @else { {{ display(c, row) }} }
    </ng-template>
  `,
})
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export class DataTableComponent<T extends Record<string, any>> {
  readonly columns = input.required<Column<T>[]>();
  readonly rows = input<T[]>([]);
  readonly loading = input(false);
  readonly pageSize = input(10);
  readonly clickable = input(false);
  readonly emptyText = input('Nenhum registro encontrado.');
  readonly trackKey = input('id');
  readonly rowClick = output<T>();

  private readonly cells = contentChildren(CellDirective);
  protected readonly skeletonRows = [1, 2, 3, 4, 5];
  protected readonly page = signal(0);
  protected readonly sortKey = signal<string | null>(null);
  protected readonly sortDir = signal<'asc' | 'desc'>('asc');

  protected readonly sorted = computed(() => {
    const list = this.rows();
    const key = this.sortKey();
    const col = this.columns().find((c) => c.key === key);
    if (!col) return list;
    const dir = this.sortDir() === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      const va = this.raw(col, a);
      const vb = this.raw(col, b);
      if (va == null) return 1;
      if (vb == null) return -1;
      return (typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'pt-BR')) * dir;
    });
  });

  /** Phone layout: first column is the card title, unlabeled columns are row actions. */
  protected readonly detailColumns = computed(() => this.columns().slice(1).filter((c) => c.label !== ''));
  protected readonly actionColumns = computed(() => this.columns().slice(1).filter((c) => c.label === ''));

  protected readonly pageCount = computed(() => Math.max(1, Math.ceil(this.sorted().length / this.pageSize())));
  protected readonly pageRows = computed(() => {
    const p = Math.min(this.page(), this.pageCount() - 1);
    return this.sorted().slice(p * this.pageSize(), (p + 1) * this.pageSize());
  });
  protected readonly from = computed(() => Math.min(this.page(), this.pageCount() - 1) * this.pageSize() + 1);
  protected readonly to = computed(() => Math.min(this.from() + this.pageSize() - 1, this.sorted().length));

  protected templateFor(key: string): TemplateRef<unknown> | undefined {
    return this.cells().find((c) => c.name() === key)?.template;
  }

  protected trackFn(row: T, index: number): unknown {
    return row[this.trackKey()] ?? index;
  }

  protected display(col: Column<T>, row: T): string | number {
    return this.raw(col, row) ?? '—';
  }

  protected sortBy(col: Column<T>): void {
    if (this.sortKey() === col.key) this.sortDir.update((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      this.sortKey.set(col.key);
      this.sortDir.set('asc');
    }
  }

  protected ariaSort(col: Column<T>): string | null {
    return this.sortKey() === col.key ? (this.sortDir() === 'asc' ? 'ascending' : 'descending') : null;
  }

  private raw(col: Column<T>, row: T): string | number | null | undefined {
    return col.value ? col.value(row) : (row[col.key] as string | number | null | undefined);
  }
}
