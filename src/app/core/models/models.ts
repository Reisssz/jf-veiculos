// Types mirror supabase/migrations (numeric columns arrive as numbers, dates as ISO strings)

export type AppRole = 'admin' | 'manager' | 'seller' | 'finance' | 'mechanic';
export type VehicleType = 'car' | 'motorcycle';
export type VehicleCondition = 'new' | 'semi_new' | 'used';
export type VehicleStatus = 'available' | 'sold' | 'in_preparation' | 'reserved' | 'consignment';
export type FuelType = 'gasoline' | 'ethanol' | 'flex' | 'diesel' | 'electric' | 'hybrid' | 'gnv';
export type TransmissionType = 'manual' | 'automatic' | 'cvt' | 'automated';
export type VehicleCostCategory = 'workshop' | 'documentation' | 'maintenance' | 'preparation' | 'commission' | 'tax' | 'other';
export type DamageSeverity = 'minor' | 'moderate' | 'severe';
export type DocumentType = 'crlv' | 'inspection_report' | 'invoice' | 'contract' | 'receipt' | 'other';
export type PersonType = 'individual' | 'company';
export type LeadSource = 'referral' | 'social_media' | 'website' | 'walk_in' | 'other';
export type InteractionType = 'call' | 'whatsapp' | 'email' | 'visit' | 'note' | 'task';
export type NegotiationStatus = 'lead' | 'visit' | 'proposal' | 'negotiating' | 'won' | 'lost' | 'canceled';
export type PaymentMethod = 'pix' | 'cash' | 'card' | 'boleto' | 'financing' | 'transfer';
export type AccountKind = 'payable' | 'receivable';
export type AccountStatus = 'pending' | 'paid' | 'canceled';
export type RecurrenceType = 'none' | 'weekly' | 'monthly' | 'yearly';
export type TxKind = 'income' | 'expense';
export type OsStatus = 'open' | 'in_progress' | 'completed' | 'canceled';
export type ServiceItemKind = 'part' | 'labor' | 'external';
export type CommissionStatus = 'pending' | 'paid';
export type TradeInDirection = 'customer_pays' | 'store_pays' | 'none';
export type NotificationKind = 'account_due' | 'account_overdue' | 'document_expiring' | 'stale_stock' | 'goal_reached' | 'info';

export interface Company {
  id: string;
  name: string;
  legal_name: string | null;
  cnpj: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  logo_url: string | null;
  default_commission_pct: number;
  tax_pct: number;
  stale_stock_days: number;
  document_alert_days: number;
}

export interface Profile {
  id: string;
  company_id: string;
  full_name: string;
  role: AppRole;
  phone: string | null;
  avatar_url: string | null;
  commission_pct: number | null;
  active: boolean;
  created_at: string;
}

export interface Vehicle {
  id: string;
  company_id: string;
  type: VehicleType;
  brand: string;
  model: string;
  version: string | null;
  year_manufacture: number | null;
  year_model: number | null;
  plate: string | null;
  chassis: string | null;
  renavam: string | null;
  color: string | null;
  fuel: FuelType | null;
  transmission: TransmissionType | null;
  mileage: number;
  condition: VehicleCondition;
  status: VehicleStatus;
  purchase_price: number;
  asking_price: number;
  sale_price: number | null;
  entry_date: string;
  sold_date: string | null;
  supplier: string | null;
  notes: string | null;
  ipva_due_date: string | null;
  licensing_due_date: string | null;
  created_at: string;
}

export interface VehicleFinancials extends Vehicle {
  workshop_cost: number;
  documentation_cost: number;
  maintenance_cost: number;
  preparation_cost: number;
  commission_cost: number;
  tax_cost: number;
  other_cost: number;
  costs_total: number;
  total_cost: number;
  invested_cost: number;
  gross_profit: number | null;
  net_profit: number | null;
  margin_pct: number | null;
  projected_profit: number;
  projected_margin_pct: number | null;
  days_in_stock: number;
  cover_thumb_path: string | null;
  cover_path: string | null;
}

export interface VehiclePhoto {
  id: string;
  vehicle_id: string;
  storage_path: string;
  thumb_path: string;
  is_cover: boolean;
  position: number;
}

export interface VehicleDamage {
  id: string;
  vehicle_id: string;
  photo_id: string | null;
  storage_path: string | null;
  thumb_path: string | null;
  description: string;
  severity: DamageSeverity;
  x_pct: number | null;
  y_pct: number | null;
  w_pct: number | null;
  h_pct: number | null;
  repair_estimate: number;
  repaired: boolean;
  created_at: string;
}

export interface VehicleDocument {
  id: string;
  vehicle_id: string;
  doc_type: DocumentType;
  name: string;
  storage_path: string;
  expires_on: string | null;
  created_at: string;
}

export interface VehicleCost {
  id: string;
  vehicle_id: string;
  category: VehicleCostCategory;
  description: string;
  amount: number;
  incurred_on: string;
  service_order_id: string | null;
  negotiation_id: string | null;
  transaction_id: string | null;
}

export interface VehicleStatusHistory {
  id: string;
  from_status: VehicleStatus | null;
  to_status: VehicleStatus;
  note: string | null;
  created_at: string;
  changed_by: string | null;
}

export interface Customer {
  id: string;
  person_type: PersonType;
  name: string;
  document: string | null;
  email: string | null;
  phone: string | null;
  zip_code: string | null;
  street: string | null;
  street_number: string | null;
  district: string | null;
  city: string | null;
  state: string | null;
  lead_source: LeadSource;
  notes: string | null;
  created_at: string;
}

export interface CustomerInteraction {
  id: string;
  customer_id: string;
  type: InteractionType;
  description: string;
  due_date: string | null;
  done: boolean;
  created_at: string;
}

export interface Negotiation {
  id: string;
  number: number;
  customer_id: string;
  vehicle_id: string;
  seller_id: string;
  status: NegotiationStatus;
  sale_price: number;
  down_payment: number;
  payment_method: PaymentMethod;
  installments: number;
  first_due_date: string | null;
  commission_pct: number | null;
  tax_pct: number | null;
  notes: string | null;
  lost_reason: string | null;
  closed_at: string | null;
  created_at: string;
  customer?: Pick<Customer, 'id' | 'name' | 'document' | 'phone' | 'email'> | null;
  vehicle?: Pick<Vehicle, 'id' | 'brand' | 'model' | 'version' | 'plate' | 'year_model' | 'asking_price' | 'chassis' | 'color'> | null;
  seller?: Pick<Profile, 'id' | 'full_name'> | null;
}

export interface TradeIn {
  id: string;
  negotiation_id: string;
  vehicle_id: string;
  assigned_value: number;
  difference_direction: TradeInDirection;
  difference_amount: number;
  vehicle?: Pick<Vehicle, 'id' | 'brand' | 'model' | 'plate' | 'year_model' | 'color' | 'mileage'> | null;
}

export interface TimelineEvent {
  id: string;
  event_type: string;
  description: string;
  created_at: string;
}

export interface NegotiationDocument {
  id: string;
  negotiation_id: string;
  name: string;
  storage_path: string;
  created_at: string;
}

export interface Commission {
  id: string;
  negotiation_id: string;
  seller_id: string;
  base_amount: number;
  pct: number;
  amount: number;
  status: CommissionStatus;
  paid_at: string | null;
  created_at: string;
  seller?: Pick<Profile, 'id' | 'full_name'> | null;
  negotiation?: { number: number; vehicle?: { brand: string; model: string; plate: string | null } | null } | null;
}

export interface ServiceOrder {
  id: string;
  number: number;
  vehicle_id: string;
  mechanic_id: string | null;
  description: string;
  status: OsStatus;
  total_cost: number;
  opened_at: string;
  completed_at: string | null;
  notes: string | null;
  vehicle?: Pick<Vehicle, 'id' | 'brand' | 'model' | 'plate'> | null;
  mechanic?: Pick<Profile, 'id' | 'full_name'> | null;
}

export interface ServiceItem {
  id: string;
  service_order_id: string;
  kind: ServiceItemKind;
  description: string;
  quantity: number;
  unit_cost: number;
  total: number;
  invoice_path: string | null;
}

export interface CostCenter {
  id: string;
  code: string;
  name: string;
  dre_group: 'vehicle' | 'operating';
}

export interface Category {
  id: string;
  name: string;
  kind: TxKind;
  color: string;
}

export interface FinancialAccount {
  id: string;
  kind: AccountKind;
  description: string;
  amount: number;
  due_date: string;
  status: AccountStatus;
  paid_at: string | null;
  paid_amount: number | null;
  payment_method: PaymentMethod | null;
  category_id: string | null;
  cost_center_id: string | null;
  vehicle_id: string | null;
  negotiation_id: string | null;
  customer_id: string | null;
  vehicle_cost_category: VehicleCostCategory | null;
  supplier: string | null;
  recurrence: RecurrenceType;
  installment_no: number | null;
  installments_total: number | null;
  notes: string | null;
  category?: Pick<Category, 'name' | 'color'> | null;
  cost_center?: Pick<CostCenter, 'name'> | null;
}

export interface FinancialTransaction {
  id: string;
  kind: TxKind;
  amount: number;
  occurred_on: string;
  description: string;
  payment_method: PaymentMethod | null;
  category_id: string | null;
  cost_center_id: string | null;
  account_id: string | null;
  vehicle_id: string | null;
  vehicle_cost_category: VehicleCostCategory | null;
  tags: string[];
  reconciled: boolean;
  category?: Pick<Category, 'name' | 'color'> | null;
  cost_center?: Pick<CostCenter, 'name'> | null;
}

export interface BankStatementLine {
  id: string;
  line_date: string;
  description: string;
  amount: number;
  hash: string;
  matched_transaction_id: string | null;
}

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string | null;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export interface AuditLog {
  id: number;
  user_id: string | null;
  table_name: string;
  record_id: string | null;
  action: string;
  old_data: unknown;
  new_data: unknown;
  ip_address: string | null;
  created_at: string;
}

export interface SalesGoal {
  id: string;
  seller_id: string | null;
  month: string;
  target_amount: number;
  target_units: number;
}

export interface DashboardKpis {
  stock_count: number;
  stock_asking_value: number;
  stock_equity: number;
  sold_month: number;
  revenue_month: number;
  vehicle_profit_month: number;
  operating_expenses_month: number;
  net_profit_month: number;
  avg_ticket: number;
  avg_turnover_days: number;
  payable_due: number;
  receivable_due: number;
  payable_overdue_count: number;
  receivable_overdue_count: number;
  stock_by_status: { status: VehicleStatus; count: number }[];
  revenue_by_month: { month: string; revenue: number; profit: number; units: number }[];
  top_vehicles: { id: string; label: string; net_profit: number; margin_pct: number }[];
  top_sellers: { seller_id: string; name: string; units: number; revenue: number }[];
  funnel: { stage: string; count: number }[];
}

export interface DreResult {
  units: number;
  revenue: number;
  cogs: number;
  gross_profit: number;
  vehicle_costs: Record<VehicleCostCategory, number>;
  vehicle_costs_total: number;
  operating_expenses: { name: string; amount: number }[];
  operating_expenses_total: number;
  net_profit: number;
  margin_pct: number;
}

export interface CashFlowRow {
  period: string;
  income: number;
  expense: number;
  balance: number;
}
