import {
  AccountStatus, AppRole, DamageSeverity, DocumentType, FuelType, InteractionType, LeadSource, NegotiationStatus,
  OsStatus, PaymentMethod, RecurrenceType, ServiceItemKind, TransmissionType, VehicleCondition, VehicleCostCategory,
  VehicleStatus, VehicleType,
} from './models';

export interface Option<T extends string = string> {
  value: T;
  label: string;
}

const opts = <T extends string>(map: Record<T, string>): Option<T>[] =>
  (Object.entries(map) as [T, string][]).map(([value, label]) => ({ value, label }));

export const ROLE_LABELS: Record<AppRole, string> = {
  admin: 'Administrador', manager: 'Gerente', seller: 'Vendedor', finance: 'Financeiro', mechanic: 'Mecânico',
};
export const VEHICLE_TYPE_LABELS: Record<VehicleType, string> = { car: 'Carro', motorcycle: 'Moto' };
export const CONDITION_LABELS: Record<VehicleCondition, string> = { new: 'Novo', semi_new: 'Seminovo', used: 'Usado' };
export const VEHICLE_STATUS_LABELS: Record<VehicleStatus, string> = {
  available: 'Disponível', sold: 'Vendido', in_preparation: 'Em preparação', reserved: 'Reservado', consignment: 'Em consignação',
};
export const FUEL_LABELS: Record<FuelType, string> = {
  gasoline: 'Gasolina', ethanol: 'Etanol', flex: 'Flex', diesel: 'Diesel', electric: 'Elétrico', hybrid: 'Híbrido', gnv: 'GNV',
};
export const TRANSMISSION_LABELS: Record<TransmissionType, string> = {
  manual: 'Manual', automatic: 'Automático', cvt: 'CVT', automated: 'Automatizado',
};
export const COST_CATEGORY_LABELS: Record<VehicleCostCategory, string> = {
  workshop: 'Oficina', documentation: 'Documentação', maintenance: 'Manutenção', preparation: 'Preparação',
  commission: 'Comissão', tax: 'Impostos', other: 'Outros',
};
export const SEVERITY_LABELS: Record<DamageSeverity, string> = { minor: 'Leve', moderate: 'Moderada', severe: 'Grave' };
export const DOCUMENT_LABELS: Record<DocumentType, string> = {
  crlv: 'CRLV', inspection_report: 'Laudo cautelar', invoice: 'Nota fiscal', contract: 'Contrato', receipt: 'Comprovante', other: 'Outro',
};
export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  referral: 'Indicação', social_media: 'Redes sociais', website: 'Site', walk_in: 'Loja (walk-in)', other: 'Outro',
};
export const INTERACTION_LABELS: Record<InteractionType, string> = {
  call: 'Ligação', whatsapp: 'WhatsApp', email: 'E-mail', visit: 'Visita', note: 'Anotação', task: 'Tarefa',
};
export const NEGOTIATION_STATUS_LABELS: Record<NegotiationStatus, string> = {
  lead: 'Lead', visit: 'Visita', proposal: 'Proposta', negotiating: 'Em negociação', won: 'Vendida', lost: 'Perdida', canceled: 'Cancelada',
};
export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  pix: 'PIX', cash: 'Dinheiro', card: 'Cartão', boleto: 'Boleto', financing: 'Financiamento', transfer: 'Transferência',
};
export const ACCOUNT_STATUS_LABELS: Record<AccountStatus | 'overdue', string> = {
  pending: 'Pendente', paid: 'Pago', canceled: 'Cancelado', overdue: 'Vencido',
};
export const RECURRENCE_LABELS: Record<RecurrenceType, string> = { none: 'Não recorre', weekly: 'Semanal', monthly: 'Mensal', yearly: 'Anual' };
export const OS_STATUS_LABELS: Record<OsStatus, string> = {
  open: 'Aberta', in_progress: 'Em andamento', completed: 'Concluída', canceled: 'Cancelada',
};
export const SERVICE_ITEM_LABELS: Record<ServiceItemKind, string> = { part: 'Peça', labor: 'Mão de obra', external: 'Serviço externo' };

export const ROLE_OPTIONS = opts(ROLE_LABELS);
export const VEHICLE_TYPE_OPTIONS = opts(VEHICLE_TYPE_LABELS);
export const CONDITION_OPTIONS = opts(CONDITION_LABELS);
export const VEHICLE_STATUS_OPTIONS = opts(VEHICLE_STATUS_LABELS);
export const FUEL_OPTIONS = opts(FUEL_LABELS);
export const TRANSMISSION_OPTIONS = opts(TRANSMISSION_LABELS);
export const COST_CATEGORY_OPTIONS = opts(COST_CATEGORY_LABELS);
export const SEVERITY_OPTIONS = opts(SEVERITY_LABELS);
export const DOCUMENT_OPTIONS = opts(DOCUMENT_LABELS);
export const LEAD_SOURCE_OPTIONS = opts(LEAD_SOURCE_LABELS);
export const INTERACTION_OPTIONS = opts(INTERACTION_LABELS);
export const NEGOTIATION_STATUS_OPTIONS = opts(NEGOTIATION_STATUS_LABELS);
export const PAYMENT_OPTIONS = opts(PAYMENT_LABELS);
export const RECURRENCE_OPTIONS = opts(RECURRENCE_LABELS);
export const OS_STATUS_OPTIONS = opts(OS_STATUS_LABELS);
export const SERVICE_ITEM_OPTIONS = opts(SERVICE_ITEM_LABELS);
