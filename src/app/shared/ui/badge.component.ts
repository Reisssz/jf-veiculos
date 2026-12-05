import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import {
  ACCOUNT_STATUS_LABELS, NEGOTIATION_STATUS_LABELS, OS_STATUS_LABELS, SEVERITY_LABELS, VEHICLE_STATUS_LABELS,
} from '../../core/models/labels';

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

const TONE_CLASS: Record<Tone, string> = {
  neutral: 'bg-muted text-muted-foreground',
  success: 'bg-success/15 text-success',
  warning: 'bg-warning/15 text-warning',
  danger: 'bg-danger/15 text-danger',
  info: 'bg-primary/15 text-primary',
};

type Kind = 'vehicle' | 'negotiation' | 'account' | 'os' | 'severity' | 'commission';

const MAP: Record<Kind, Record<string, [string, Tone]>> = {
  vehicle: {
    available: [VEHICLE_STATUS_LABELS.available, 'success'],
    sold: [VEHICLE_STATUS_LABELS.sold, 'neutral'],
    in_preparation: [VEHICLE_STATUS_LABELS.in_preparation, 'warning'],
    reserved: [VEHICLE_STATUS_LABELS.reserved, 'info'],
    consignment: [VEHICLE_STATUS_LABELS.consignment, 'info'],
  },
  negotiation: {
    lead: [NEGOTIATION_STATUS_LABELS.lead, 'neutral'],
    visit: [NEGOTIATION_STATUS_LABELS.visit, 'info'],
    proposal: [NEGOTIATION_STATUS_LABELS.proposal, 'info'],
    negotiating: [NEGOTIATION_STATUS_LABELS.negotiating, 'warning'],
    won: [NEGOTIATION_STATUS_LABELS.won, 'success'],
    lost: [NEGOTIATION_STATUS_LABELS.lost, 'danger'],
    canceled: [NEGOTIATION_STATUS_LABELS.canceled, 'neutral'],
  },
  account: {
    pending: [ACCOUNT_STATUS_LABELS.pending, 'warning'],
    paid: [ACCOUNT_STATUS_LABELS.paid, 'success'],
    canceled: [ACCOUNT_STATUS_LABELS.canceled, 'neutral'],
    overdue: [ACCOUNT_STATUS_LABELS.overdue, 'danger'],
  },
  os: {
    open: [OS_STATUS_LABELS.open, 'info'],
    in_progress: [OS_STATUS_LABELS.in_progress, 'warning'],
    completed: [OS_STATUS_LABELS.completed, 'success'],
    canceled: [OS_STATUS_LABELS.canceled, 'neutral'],
  },
  severity: {
    minor: [SEVERITY_LABELS.minor, 'warning'],
    moderate: [SEVERITY_LABELS.moderate, 'warning'],
    severe: [SEVERITY_LABELS.severe, 'danger'],
  },
  commission: { pending: ['Pendente', 'warning'], paid: ['Paga', 'success'] },
};

@Component({
  selector: 'ui-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap" [class]="toneClass()"><ng-content /></span>`,
})
export class BadgeComponent {
  readonly tone = input<Tone>('neutral');
  protected readonly toneClass = computed(() => TONE_CLASS[this.tone()]);
}

@Component({
  selector: 'ui-status-badge',
  imports: [BadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-badge [tone]="entry()[1]">{{ entry()[0] }}</ui-badge>`,
})
export class StatusBadgeComponent {
  readonly kind = input.required<Kind>();
  readonly value = input.required<string>();
  protected readonly entry = computed<[string, Tone]>(() => MAP[this.kind()][this.value()] ?? [this.value(), 'neutral']);
}
