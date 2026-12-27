// ============================================
// Database Entity Types (from Supabase legacy schema)
// ============================================

export type DbId = string;

export interface DbItem {
  id: DbId;
  code: string;
  name: string;
  item_group_id?: DbId | null;
  base_uom_id?: DbId | null;
  reorder_point_qty?: number;
  standard_cost?: number;
  reference_price?: number;
  remarks?: string | null;
  is_active?: boolean;
  is_deleted?: boolean;
  units_per_pack?: number;
  pack_uom_id?: DbId | null;
  storage_condition?: string | null;
  track_lot?: boolean;
  track_expiry?: boolean;
  expiry_alert_days?: number;
  test_name?: string | null;
  description?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface DbItemGroup {
  id: DbId;
  name: string;
  is_active?: boolean;
  is_deleted?: boolean;
}

export interface DbUom {
  id: DbId;
  name: string;
  is_active?: boolean;
}

export interface DbVendor {
  id: DbId;
  name: string;
  tax_id?: string | null;
  contact_name?: string | null;
  phone?: string | null;
  address?: string | null;
  contact_phone?: string | null;
  company_phone?: string | null;
  is_active?: boolean;
}

export interface DbDepartment {
  id: DbId;
  code?: string | null;
  name: string;
  contact_name?: string | null;
  contact_phone?: string | null;
  is_active?: boolean;
}

export interface DbStaff {
  id: DbId;
  full_name: string;
  position?: string | null;
  duty?: string | null;
  department_id?: DbId | null;
  is_active?: boolean;
}

export interface DbWarehouse {
  id: DbId;
  name: string;
  is_active?: boolean;
}
export interface DbPurchaseOrder {
  id: DbId;
  vendor_id?: DbId | null;
  order_date?: string | null;
  purchase_number?: string | null;
  order_number?: string | null;
  remarks?: string | null;
  status?: string | null;
  has_receipts?: boolean;
  fiscal_year?: number | null;
  total_amount?: number;
  subtotal?: number;
  grand_total?: number;
  created_at?: string;
  updated_at?: string;
}

export interface DbPurchaseOrderLine {
  id: DbId;
  purchase_order_id?: DbId | null;
  item_id?: DbId | null;
  quantity?: number;
  base_qty?: number;
  pack_qty?: number;
  unit_price?: number;
  unit_cost?: number;
  line_total?: number;
  total_price?: number;
  amount?: number;
  unit?: string | null;
  pack_unit?: string | null;
  last_price?: number;
}

export interface DbReceipt {
  id: DbId;
  purchase_order_id?: DbId | null;
  vendor_id?: DbId | null;
  receipt_date?: string | null;
  receipt_number?: string | null;
  receipt_type?: string | null;
  total_amount?: number;
  net_amount?: number;
  grand_total?: number;
  remarks?: string | null;
  status?: string | null;
}

export interface DbReceiptLine {
  id: DbId;
  receipt_id?: DbId | null;
  item_id?: DbId | null;
  accepted_qty?: number;
  received_qty?: number;
  quantity?: number;
  unit_cost?: number;
  unit_price?: number;
  line_total?: number;
  total_cost?: number;
  amount?: number;
  expires_on?: string | null;
  expiry_date?: string | null;
}

export interface DbIssue {
  id: DbId;
  department_id?: DbId | null;
  issue_date?: string | null;
  issue_number?: string | null;
  status?: string | null;
  total_amount?: number;
  net_amount?: number;
  remarks?: string | null;
  purpose?: string | null;
  requested_by_staff_id?: DbId | null;
  warehouse_id?: DbId | null;
}

export interface DbIssueLine {
  id: DbId;
  issue_id?: DbId | null;
  item_id?: DbId | null;
  issued_qty?: number;
  approved_qty?: number;
  requested_qty?: number;
  quantity?: number;
  unit_cost?: number;
  unit_price?: number;
}

export interface DbInventoryBalance {
  item_id?: DbId | null;
  warehouse_id?: DbId | null;
  on_hand_qty?: number;
  reserved_qty?: number;
  available_qty?: number;
  average_unit_cost?: number;
  inventory_value?: number;
  last_movement_at?: string | null;
  updated_at?: string | null;
  updated_by?: DbId | null;
}

export interface DbStockMovement {
  id: DbId;
  item_id?: DbId | null;
  movement_type?: string | null;
  quantity_in?: number;
  quantity_out?: number;
  unit_cost?: number;
  movement_date?: string | null;
  reference_id?: DbId | null;
  source_id?: DbId | null;
  reference_number?: string | null;
  movement_number?: string | null;
  status?: string | null;
}

export interface DbStockOpeningBalance {
  id: DbId;
  item_id?: DbId | null;
  warehouse_id?: DbId | null;
  quantity?: number;
  unit_cost?: number;
  opening_date?: string | null;
  remarks?: string | null;
}

export interface DbRecordAuditLog {
  id: DbId;
  entity: string;
  record_id: string;
  record_label?: string | null;
  action: string;
  reason?: string | null;
  actor_email?: string | null;
  actor_name?: string | null;
  before_json?: unknown;
  after_json?: unknown;
  created_at?: string | null;
}

// ============================================
// App-Transformed Data Types (used in App state)
// ============================================

export interface AppItem {
  id: DbId;
  code: string;
  name: string;
  category: string;
  unit: string;
  reorder_level: number;
  reference_price: number;
  active: boolean;
  item_group_id?: DbId | null;
  base_uom_id?: DbId | null;
  standard_cost?: number;
  is_active?: boolean;
  is_deleted?: boolean;
  remarks?: string | null;
}

export interface AppPurchaseOrder {
  id: DbId;
  vendor_id?: DbId | null;
  order_date?: string | null;
  doc_no: string;
  purchase_number: string;
  vendor_name: string;
  vendor_tax_id: string;
  ordered_on?: string | null;
  note?: string | null;
  has_receipts: boolean;
  status?: string | null;
  fiscal_year?: number | null;
  total_amount?: number;
}

export interface AppReceipt {
  id: DbId;
  purchase_order_id?: DbId | null;
  receipt_date?: string | null;
  receipt_number?: string | null;
  doc_no: string;
  receipt_type_label: string;
  po_doc_no: string;
  vendor_name: string;
  net_total: number;
  received_on?: string | null;
  note?: string | null;
  vendor_id?: DbId | null;
  total_amount?: number;
  status?: string | null;
}

export interface AppIssue {
  id: DbId;
  department_id?: DbId | null;
  issue_date?: string | null;
  issue_number?: string | null;
  doc_no: string;
  department_name: string;
  requester_name: string;
  issued_on?: string | null;
  net_total: number;
  note?: string | null;
  status?: string | null;
}

export interface AppStockMovement {
  id: DbId;
  item_id?: DbId | null;
  movement_type?: string | null;
  kind: 'opening' | 'receipt' | 'issue' | 'waste' | 'adjustment';
  movement_date?: string | null;
  doc_no: string;
  qty_in: number;
  qty_out: number;
  unit_cost: number;
  reference_id?: DbId | null;
  source_id?: DbId | null;
}

export interface AppData {
  app_items: AppItem[];
  app_item_groups: DbItemGroup[];
  app_uoms: DbUom[];
  app_warehouses: DbWarehouse[];
  app_vendors: DbVendor[];
  app_departments: DbDepartment[];
  app_staff: DbStaff[];
  app_purchase_orders: AppPurchaseOrder[];
  app_purchase_order_lines: DbPurchaseOrderLine[];
  app_receipts: AppReceipt[];
  app_receipt_lines: DbReceiptLine[];
  app_issues: AppIssue[];
  app_issue_lines: DbIssueLine[];
  app_stock_balances: DbInventoryBalance[];
  app_stock_movements: AppStockMovement[];
  app_stock_opening_balances: DbStockOpeningBalance[];
  app_lots: Record<string, any>[];
  app_audit_logs: DbRecordAuditLog[];
}

// ============================================
// UI State Types
// ============================================

export type Page =
  | 'overview'
  | 'supplies'
  | 'vendors'
  | 'departments'
  | 'staff'
  | 'orders'
  | 'receipts'
  | 'issues'
  | 'stock'
  | 'stockcard'
  | 'purchase-plan'
  | 'monthly'
  | 'purchase-report'
  | 'issue-report'
  | 'plan-compare'
  | 'users';

export type ModalKind =
  | 'supplies'
  | 'vendors'
  | 'departments'
  | 'staff'
  | 'orders'
  | 'receipts'
  | 'issues'
  | 'opening'
  | null;

export type PrintKind = 'po' | 'issue' | 'receipt';

export interface PrintDoc {
  kind: PrintKind;
  row: Record<string, any>;
}

export interface IssueConfirmTarget {
  action: 'unapprove' | 'cancel' | 'reverse';
  row: Record<string, any>;
}

export interface DeleteTarget {
  page: Page;
  row: Record<string, any>;
}

export interface NoteTarget {
  page: Page;
  row: Record<string, any>;
}

export interface EditingRecord {
  page: Page;
  row: Record<string, any>;
}

// Legacy RPC result type
export interface LegacyRpcResult<T = unknown> {
  data: T | null;
  error: { message: string } | null;
}