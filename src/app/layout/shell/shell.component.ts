import { ChangeDetectionStrategy, Component, HostListener, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { ROLE_LABELS } from '../../core/models/labels';
import { NAV_ITEMS } from '../../core/navigation';
import { AuthService } from '../../core/services/auth.service';
import { LoadingService } from '../../core/services/loading.service';
import { NotificationService } from '../../core/services/notification.service';
import { ThemeService } from '../../core/services/theme.service';
import { formatDateTime } from '../../core/utils/format';
import { IconComponent } from '../../shared/ui/icon.component';
import { CommandPaletteComponent } from './command-palette.component';

interface Crumb {
  label: string;
  url: string;
}

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent, CommandPaletteComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a href="#main" class="sr-only z-[200] rounded bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Ir para o conteúdo</a>

    @if (loading.active()) {
      <div class="no-print fixed top-0 right-0 left-0 z-[120] h-0.5 overflow-hidden bg-primary/20" role="progressbar" aria-label="Carregando">
        <div class="h-full w-1/3 animate-pulse bg-primary"></div>
      </div>
    }

    @if (mobileOpen()) {
      <div class="no-print fixed inset-0 z-30 bg-black/50 lg:hidden" (click)="mobileOpen.set(false)" aria-hidden="true"></div>
    }

    <aside class="no-print fixed inset-y-0 left-0 z-40 flex flex-col border-r border-border bg-card transition-all duration-200 max-lg:w-64"
           [class]="(collapsed() ? 'lg:w-16' : 'lg:w-60') + (mobileOpen() ? ' max-lg:translate-x-0' : ' max-lg:-translate-x-full')" aria-label="Navegação principal">
      <div class="flex h-14 items-center gap-2 border-b border-border px-4">
        <span class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground"><ui-icon name="car" [size]="18" /></span>
        @if (!collapsed() || mobileOpen()) { <span class="truncate font-semibold">{{ auth.company()?.name ?? 'JF Veículos' }}</span> }
      </div>
      <nav class="flex-1 space-y-1 overflow-y-auto p-2">
        @for (item of nav(); track item.path) {
          <a [routerLink]="item.path" routerLinkActive="bg-accent text-primary" (click)="mobileOpen.set(false)"
             class="flex h-9 items-center gap-3 rounded-md px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
             [attr.title]="collapsed() ? item.label : null">
            <ui-icon [name]="item.icon" />
            @if (!collapsed() || mobileOpen()) { <span>{{ item.label }}</span> }
          </a>
        }
      </nav>
      <button type="button" class="m-2 hidden h-9 items-center gap-3 rounded-md px-3 text-sm text-muted-foreground hover:bg-muted lg:flex"
              [attr.aria-label]="collapsed() ? 'Expandir menu' : 'Recolher menu'" (click)="toggleCollapsed()">
        <ui-icon [name]="collapsed() ? 'chevron-right' : 'chevrons-left'" />
        @if (!collapsed()) { <span>Recolher</span> }
      </button>
    </aside>

    <div class="transition-all duration-200" [class]="collapsed() ? 'lg:pl-16' : 'lg:pl-60'">
      <header class="no-print sticky top-0 z-20 flex h-14 items-center gap-1 border-b border-border bg-card/90 px-2 pt-[env(safe-area-inset-top)] backdrop-blur sm:gap-2 sm:px-4">
        <button type="button" class="btn-icon lg:hidden" aria-label="Abrir menu" (click)="mobileOpen.set(true)"><ui-icon name="menu" /></button>

        <nav aria-label="Breadcrumb" class="hidden min-w-0 flex-1 items-center gap-1.5 text-sm text-muted-foreground sm:flex">
          @for (c of crumbs(); track c.url; let last = $last) {
            @if (last) { <span class="truncate font-medium text-foreground" aria-current="page">{{ c.label }}</span> }
            @else { <a [routerLink]="c.url" class="hover:text-foreground">{{ c.label }}</a><ui-icon name="chevron-right" [size]="14" /> }
          }
        </nav>
        <span class="min-w-0 flex-1 truncate text-base font-semibold sm:hidden">{{ pageTitle() }}</span>

        <button type="button" class="btn-outline hidden w-56 justify-between text-muted-foreground md:inline-flex" (click)="palette.set(true)" aria-label="Busca global">
          <span class="flex items-center gap-2"><ui-icon name="search" [size]="15" />Buscar...</span>
          <kbd class="rounded border border-border px-1.5 text-[10px]">Ctrl K</kbd>
        </button>
        <button type="button" class="btn-icon md:hidden" aria-label="Busca global" (click)="palette.set(true)"><ui-icon name="search" /></button>

        <div class="relative">
          <button type="button" class="btn-icon relative" aria-label="Notificações" [attr.aria-expanded]="bellOpen()" (click)="toggleBell($event)">
            <ui-icon name="bell" />
            @if (notifications.unread() > 0) {
              <span class="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold text-white">{{ notifications.unread() > 9 ? '9+' : notifications.unread() }}</span>
            }
          </button>
          @if (bellOpen()) {
            <div class="animate-in absolute right-0 mt-2 w-80 rounded-xl border border-border bg-card shadow-xl max-sm:fixed max-sm:inset-x-2 max-sm:top-14 max-sm:mt-0 max-sm:w-auto" (click)="$event.stopPropagation()">
              <div class="flex items-center justify-between border-b border-border px-4 py-2.5">
                <span class="text-sm font-semibold">Notificações</span>
                <button type="button" class="text-xs text-primary hover:underline" (click)="notifications.markAllRead()">Marcar todas como lidas</button>
              </div>
              <ul class="max-h-80 overflow-y-auto">
                @for (n of notifications.items(); track n.id) {
                  <li>
                    <button type="button" class="flex w-full flex-col gap-0.5 border-b border-border px-4 py-2.5 text-left last:border-0 hover:bg-muted" (click)="openNotification(n.id, n.link)">
                      <span class="flex items-center gap-2 text-sm" [class.font-semibold]="!n.read_at">
                        @if (!n.read_at) { <span class="size-2 rounded-full bg-primary"></span> }{{ n.title }}
                      </span>
                      @if (n.body) { <span class="text-xs text-muted-foreground">{{ n.body }}</span> }
                      <span class="text-[11px] text-muted-foreground">{{ fmt(n.created_at) }}</span>
                    </button>
                  </li>
                } @empty { <li class="px-4 py-8 text-center text-sm text-muted-foreground">Sem notificações.</li> }
              </ul>
              <div class="border-t border-border p-2">
                <button type="button" class="btn-ghost w-full text-xs" [disabled]="notifications.browserPushEnabled()" (click)="notifications.enableBrowserPush()">
                  {{ notifications.browserPushEnabled() ? 'Alertas do navegador ativados' : 'Ativar alertas do navegador' }}
                </button>
              </div>
            </div>
          }
        </div>

        <button type="button" class="btn-icon" [attr.aria-label]="theme.theme() === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'" (click)="theme.toggle()">
          <ui-icon [name]="theme.theme() === 'dark' ? 'sun' : 'moon'" />
        </button>

        <div class="relative">
          <button type="button" class="flex items-center gap-2 rounded-md p-1 hover:bg-muted" aria-label="Menu do usuário" [attr.aria-expanded]="userOpen()" (click)="toggleUser($event)">
            <span class="flex size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{{ initials() }}</span>
          </button>
          @if (userOpen()) {
            <div class="animate-in absolute right-0 mt-2 w-60 rounded-xl border border-border bg-card p-1 shadow-xl max-sm:fixed max-sm:top-14 max-sm:right-2 max-sm:mt-0" (click)="$event.stopPropagation()">
              <div class="px-3 py-2">
                <p class="truncate text-sm font-medium">{{ auth.profile()?.full_name }}</p>
                <p class="truncate text-xs text-muted-foreground">{{ auth.user()?.email }} · {{ roleLabel() }}</p>
              </div>
              <button type="button" class="flex h-9 w-full items-center gap-2 rounded-md px-3 text-sm hover:bg-muted" (click)="logout()"><ui-icon name="logout" [size]="16" />Sair</button>
            </div>
          }
        </div>
      </header>

      <main id="main" class="mx-auto max-w-7xl min-w-0 p-3 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:p-6 lg:pb-6" tabindex="-1"><router-outlet /></main>
    </div>

    <nav class="no-print fixed inset-x-0 bottom-0 z-20 flex border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Atalhos">
      @for (item of bottomNav(); track item.path) {
        <a [routerLink]="item.path" routerLinkActive="text-primary" class="flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium text-muted-foreground">
          <ui-icon [name]="item.icon" [size]="22" /><span class="max-w-full truncate">{{ item.label }}</span>
        </a>
      }
      <button type="button" class="flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium text-muted-foreground" (click)="mobileOpen.set(true)">
        <ui-icon name="menu" [size]="22" /><span>Menu</span>
      </button>
    </nav>

    <app-command-palette [(open)]="palette" />
  `,
})
export class ShellComponent {
  protected readonly auth = inject(AuthService);
  protected readonly theme = inject(ThemeService);
  protected readonly loading = inject(LoadingService);
  protected readonly notifications = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly collapsed = signal(localStorage.getItem('jf-sidebar') === '1');
  protected readonly mobileOpen = signal(false);
  protected readonly bellOpen = signal(false);
  protected readonly userOpen = signal(false);
  protected readonly palette = signal(false);
  protected readonly crumbs = signal<Crumb[]>([]);

  protected readonly nav = computed(() => NAV_ITEMS.filter((n) => this.auth.hasRole(...n.roles)));
  protected readonly bottomNav = computed(() => this.nav().slice(0, 4));
  protected readonly pageTitle = computed(() => this.crumbs().at(-1)?.label ?? this.auth.company()?.name ?? 'JF Veículos');
  protected readonly roleLabel = computed(() => ROLE_LABELS[this.auth.role() ?? 'seller']);
  protected readonly initials = computed(() =>
    (this.auth.profile()?.full_name ?? '?').split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join(''),
  );
  protected readonly fmt = formatDateTime;

  constructor() {
    this.crumbs.set(this.buildCrumbs());
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      this.crumbs.set(this.buildCrumbs());
      this.mobileOpen.set(false);
    });
    effect(() => {
      document.body.style.overflow = this.mobileOpen() ? 'hidden' : '';
    });
    void this.notifications.start();
  }

  @HostListener('document:keydown', ['$event'])
  protected onKey(e: KeyboardEvent): void {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      this.palette.set(true);
    }
    if (e.key === 'Escape') this.closeMenus();
  }

  @HostListener('document:click')
  protected closeMenus(): void {
    this.bellOpen.set(false);
    this.userOpen.set(false);
  }

  protected toggleBell(e: Event): void {
    e.stopPropagation();
    this.userOpen.set(false);
    this.bellOpen.update((v) => !v);
  }

  protected toggleUser(e: Event): void {
    e.stopPropagation();
    this.bellOpen.set(false);
    this.userOpen.update((v) => !v);
  }

  protected toggleCollapsed(): void {
    this.collapsed.update((v) => !v);
    localStorage.setItem('jf-sidebar', this.collapsed() ? '1' : '0');
  }

  protected openNotification(id: string, link: string | null): void {
    void this.notifications.markRead(id);
    this.bellOpen.set(false);
    if (link) void this.router.navigateByUrl(link);
  }

  protected async logout(): Promise<void> {
    this.notifications.stop();
    await this.auth.signOut();
  }

  private buildCrumbs(): Crumb[] {
    const crumbs: Crumb[] = [];
    let route: ActivatedRoute | null = this.route;
    let url = '';
    while ((route = route.firstChild)) {
      if (!route.snapshot) break;
      const segment = route.snapshot.url.map((s) => s.path).join('/');
      if (segment) url += `/${segment}`;
      const label = route.snapshot.data['breadcrumb'] as string | undefined;
      if (label && !crumbs.some((c) => c.url === url)) crumbs.push({ label, url });
    }
    return crumbs;
  }
}
