import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { PushService } from '../../core/services/push.service';
import { ToastService } from '../../core/services/toast.service';
import { IconComponent } from '../../shared/ui/icon.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';

@Component({
  selector: 'app-push-settings',
  imports: [PageHeaderComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Notificações push" subtitle="Receba os alertas do sininho no aparelho, mesmo com o site fechado" />

    <section class="card max-w-2xl space-y-4 p-4">
      @if (!push.supported) {
        <p class="rounded-lg bg-muted p-3 text-sm">Este navegador não suporta notificações push. No iPhone/iPad, abra o site no Safari, toque em Compartilhar e escolha "Adicionar à Tela de Início"; depois abra o app pelo ícone.</p>
      } @else {
        <div class="flex items-start gap-3">
          <span class="mt-0.5 text-muted-foreground"><ui-icon name="bell" [size]="20" /></span>
          <div class="min-w-0">
            <h2 class="text-sm font-semibold">Neste aparelho</h2>
            <p class="mt-1 text-sm text-muted-foreground" role="status">
              @if (push.subscribed()) { Notificações ativadas. Você receberá os alertas mesmo com o navegador fechado. }
              @else if (push.permission() === 'denied') { Bloqueadas pelo navegador. Libere as notificações deste site no cadeado da barra de endereço e tente de novo. }
              @else { Desativadas. Ative para o navegador pedir a permissão. }
            </p>
          </div>
        </div>

        <div class="flex flex-wrap gap-2">
          @if (push.subscribed()) {
            <button type="button" class="btn-outline" [disabled]="busy()" (click)="disable()">Desativar neste aparelho</button>
          } @else {
            <button type="button" class="btn-primary" [disabled]="busy() || push.permission() === 'denied'" (click)="enable()">Ativar notificações push</button>
          }
        </div>

        <div class="space-y-2 border-t border-border pt-4">
          <h2 class="text-sm font-semibold">Testar</h2>
          <p class="text-sm text-muted-foreground">A notificação chega em 10 segundos. Depois de clicar, você pode fechar o navegador para conferir que ela chega mesmo assim.</p>
          <button type="button" class="btn-primary" [disabled]="!push.subscribed() || busy() || countdown() > 0" (click)="test()">
            @if (countdown() > 0) { Chegando em {{ countdown() }}s... } @else { Enviar notificação de teste }
          </button>
        </div>
      }
    </section>

    <section class="card mt-4 max-w-2xl space-y-2 p-4">
      <h2 class="text-sm font-semibold">O que você recebe</h2>
      <ul class="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        <li>Contas vencidas e contas vencendo em breve</li>
        <li>Documentação de veículos a vencer (IPVA e licenciamento)</li>
        <li>Veículos parados em estoque</li>
        <li>Meta de vendas atingida</li>
      </ul>
      <p class="text-xs text-muted-foreground">São os mesmos alertas do sininho, de acordo com o seu perfil de acesso. Alertas novos chegam em até 5 minutos.</p>
    </section>
  `,
})
export class PushSettingsComponent implements OnInit, OnDestroy {
  protected readonly push = inject(PushService);
  private readonly toast = inject(ToastService);

  protected readonly busy = signal(false);
  protected readonly countdown = signal(0);
  private timer: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    void this.push.refresh();
  }

  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  protected async enable(): Promise<void> {
    this.busy.set(true);
    await this.toast.attempt(this.push.enable(), 'Notificações push ativadas.');
    this.busy.set(false);
  }

  protected async disable(): Promise<void> {
    this.busy.set(true);
    await this.toast.attempt(this.push.disable(), 'Notificações push desativadas neste aparelho.');
    this.busy.set(false);
  }

  protected async test(): Promise<void> {
    this.busy.set(true);
    const seconds = await this.toast.attempt(this.push.sendTest(), 'Teste agendado. Pode fechar o navegador.');
    this.busy.set(false);
    if (!seconds) return;

    this.countdown.set(seconds);
    this.timer = setInterval(() => {
      this.countdown.update((n) => n - 1);
      if (this.countdown() <= 0 && this.timer) clearInterval(this.timer);
    }, 1000);
  }
}
