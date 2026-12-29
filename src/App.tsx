import { useCallback, useContext, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Activity, AlertTriangle, ArrowDownLeft, ArrowDownToLine, Boxes, Building2, CalendarDays, Check, ClipboardList, FileBarChart2, FileText, FlaskConical, LayoutDashboard, LogIn, LogOut, Package, Plus, Printer, Search, ShieldCheck, ShoppingCart, Users, X, Pencil, Trash2 } from 'lucide-react';
import { UsersAdminPage } from './UsersAdmin';


import { AuthContext } from './AuthGate';
import { checkSupabase, supabase } from './lib/supabase';
import PurchasePrintModal from './PurchasePrint';
import PurchaseBundlePrint from './PurchaseBundlePrint';
import PurchaseBundlePrintV2 from './PurchaseBundlePrintV2';
import ReceiptPrint from './ReceiptPrint';
import RentalReceiptPrint from './RentalReceiptPrint';

import { printPurchaseOrderSlip } from './PurchaseOrderSlip';
import { AUDIT_LABEL, AuditHistoryPanel, AuditNote, ReasonDialog, latestAuditNote, logRecordAudit, recordLabel } from './AuditLog';
import type { AppData, Page, ModalKind, EditingRecord, PrintDoc } from './types';





// const isPosted = (r?: Row) => !!r && (!r.status || POSTED_STATUSES.includes(String(r.status).toUpperCase()));
const monthKeyOf = (d: unknown) => String(d ?? '').slice(0, 7);
// เดือนที่นับรายงาน: ใช้ period_month ของเอกสารก่อน ถ้าว่างใช้เดือนของวันที่
const periodKey = (doc: Record<string, unknown> | undefined, fallbackDate: unknown) =>
  /^\d{4}-(0[1-9]|1[0-2])$/.test(String(doc?.period_month ?? '')) ? String(doc?.period_month) : monthKeyOf(fallbackDate);
// ช่วงเดือนที่เลือกได้ภายในปีงบประมาณ พ.ศ. (ต.ค. ปี-544 ถึง ก.ย. ปี-543)
const fyMonthBounds = (fy: number) => fy > 0 ? { min: `${fy - 544}-10`, max: `${fy - 543}-09` } : { min: undefined, max: undefined };

type Row = Record<string, any>;

const nav: { key: Page; label: string; group: string; icon: typeof Package }[] = [
  { key: 'overview', label: 'ภาพรวม', group: 'ระบบ', icon: LayoutDashboard },
  { key: 'users', label: 'จัดการผู้ใช้/สิทธิ', group: 'ระบบ', icon: ShieldCheck },
  { key: 'supplies', label: 'รายการพัสดุ/น้ำยา', group: 'ข้อมูลพื้นฐาน', icon: FlaskConical },
  { key: 'vendors', label: 'บริษัทผู้ขาย', group: 'ข้อมูลพื้นฐาน', icon: Building2 },
  { key: 'departments', label: 'หน่วยงานเบิก', group: 'ข้อมูลพื้นฐาน', icon: Users },
  { key: 'staff', label: 'เจ้าหน้าที่', group: 'ข้อมูลพื้นฐาน', icon: ClipboardList },
  { key: 'orders', label: 'ใบสั่งซื้อ', group: 'จัดซื้อและคลัง', icon: ShoppingCart },
  { key: 'receipts', label: 'ใบรับเข้า', group: 'จัดซื้อและคลัง', icon: ArrowDownToLine },
  { key: 'issues', label: 'ใบเบิกจ่าย', group: 'จัดซื้อและคลัง', icon: ArrowDownLeft },
  { key: 'stock', label: 'ยอดคงคลัง / ยอดยกมา', group: 'จัดซื้อและคลัง', icon: Boxes },
  { key: 'stockcard', label: 'Stock Card', group: 'จัดซื้อและคลัง', icon: Activity },
  { key: 'purchase-plan', label: 'แผนจัดซื้อ', group: 'จัดซื้อและคลัง', icon: ClipboardList },
  { key: 'monthly', label: 'รายงานประจำเดือน', group: 'รายงาน', icon: CalendarDays },
  { key: 'purchase-report', label: 'รายงานจัดซื้อ', group: 'รายงาน', icon: FileBarChart2 },
  { key: 'issue-report', label: 'เบิกจ่ายตามหน่วยงาน', group: 'รายงาน', icon: Building2 },
  { key: 'plan-compare', label: 'เปรียบเทียบแผน-จัดซื้อ', group: 'รายงาน', icon: FileBarChart2 },
];
// หน้าที่ผู้เยี่ยมชม (ยังไม่ login) เปิดได้
const PUBLIC_PAGES: Page[] = [];
// หน้าที่สิทธิ User เปิดได้ (Admin เปิดได้ทุกหน้า)
const USER_PAGES: Page[] = ['issues', 'issue-report', 'stock'];
const titles: Record<Page, string> = { overview: 'ภาพรวมคลังพัสดุ', supplies: 'รายการพัสดุและน้ำยา', vendors: 'บริษัทผู้ขาย', departments: 'หน่วยงานเบิก', staff: 'เจ้าหน้าที่', orders: 'ใบสั่งซื้อ', receipts: 'ใบรับเข้าคลัง', issues: 'ใบเบิกจ่าย', stock: 'ยอดคงคลังและยอดยกมา', stockcard: 'Stock Card',  'plan-compare': 'เปรียบเทียบแผน-จัดซื้อ',  'purchase-plan': 'แผนจัดซื้อ', monthly: 'รายงานประจำเดือน', 'purchase-report': 'รายงานจัดซื้อ', 'issue-report': 'รายงานเบิกจ่ายแยกตามหน่วยงาน', users: 'จัดการผู้ใช้และสิทธิการใช้งาน' };
const today = () => new Date().toISOString().slice(0, 10);
const addDateDays = (value: string, days: number) => { if (!value) return ''; const date = new Date(value + 'T12:00:00'); date.setDate(date.getDate() + Number(days || 0)); return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0'); };
const fiscalYearFor = (value: string) => { if (!value) return ''; const date = new Date(value + 'T12:00:00'); return String(date.getFullYear() + 543 + (date.getMonth() >= 9 ? 1 : 0)); };
// แสดงทศนิยมอย่างน้อย 2 ตำแหน่ง และสูงสุด 3 ตำแหน่ง (เช่น 8,640.00 / 12.345)
// แสดงเงินเป็นทศนิยม 3 ตำแหน่งเสมอ (เช่น 8,640.000 / 12.345)

const receiptTypeLabel = (v: unknown) => {
  const s = String(v ?? '').toUpperCase();
  return s === 'HIRE' ? 'จ้าง' : s === 'RENT' ? 'เช่า' : 'ซื้อ';
};
const receiptTypeCode = (label: string) =>
  label === 'จ้าง' ? 'HIRE' : label === 'เช่า' ? 'RENT' : null;

const money = (value: unknown) => Number(value || 0).toLocaleString('th-TH', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const round3 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 1000) / 1000;
const fixPrice = (n: number) => Number(n || 0).toFixed(3);

const monthText = (key?: string | null) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(key ?? '')) ? new Date(`${key}-01T00:00:00`).toLocaleDateString('th-TH', { year: 'numeric', month: 'short' }) : '—';
const dateText = (value?: string | null) => value ? new Date(value.slice(0, 10) + 'T00:00:00').toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
const labelFor = (page: Page) => nav.find((item) => item.key === page)?.label ?? page;

const JOINT_INCLUDED_IN_PURCHASE = true; // จัดซื้อร่วมเป็นส่วนหนึ่งของรับเข้าจากซื้อทั้งหมด (ไม่บวกซ้ำ)


function App() {
  const auth = useContext(AuthContext);
  const [page, setPage] = useState<Page>('overview');
  const [menuOpen, setMenuOpen] = useState(false);
    // ↓↓↓ วางเพิ่มตรงนี้ ↓↓↓
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    const mq = window.matchMedia('(min-width: 901px)');
    const onMq = () => { if (mq.matches) setMenuOpen(false); };
    document.addEventListener('keydown', onKey);
    mq.addEventListener('change', onMq);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      mq.removeEventListener('change', onMq);
      document.body.style.overflow = '';
    };
  }, [menuOpen]);
  const [modal, setModal] = useState<ModalKind>(null);
  const [editingRecord,setEditingRecord]=useState<EditingRecord | null>(null);
  const [query, setQuery] = useState('');
  const [publicStock, setPublicStock] = useState<Row[]>([]);
  const [data, setData] = useState<AppData>({} as AppData);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('กำลังตรวจสอบการเชื่อมต่อ…');
  const [schemaReady, setSchemaReady] = useState(false);
  const [printDoc, setPrintDoc] = useState<PrintDoc | null>(null);
  const [purchasePrint, setPurchasePrint] = useState<Row | null>(null);
   const isAdmin = Boolean(auth?.isAdmin);
  const canAccess = useCallback((p: Page) =>
    !auth?.isLoggedIn ? PUBLIC_PAGES.includes(p) : isAdmin || USER_PAGES.includes(p),
  [auth?.isLoggedIn, isAdmin]);
  const activePage: Page = canAccess(page) ? page : (auth?.isLoggedIn && !isAdmin ? 'issues' : 'stock');


  const items = data.app_items ?? [];
  
  const [bundlePrint, setBundlePrint] = useState<Row | null>(null);
  const [bundlePrintV2Row, setBundlePrintV2Row] = useState<Row | null>(null);
  const [receiptPrintRow, setReceiptPrintRow] = useState<Row | null>(null);
  const [rentalPrintRow, setRentalPrintRow] = useState<Row | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<{ page: Page; row: Row } | null>(null);
  const [noteTarget, setNoteTarget] = useState<{ page: Page; row: Row } | null>(null);
  const [issueConfirmTarget, setIssueConfirmTarget] = useState<{ action: 'unapprove' | 'cancel' | 'reverse'; row: Row } | null>(null);
  const [auditReady, setAuditReady] = useState(true);


  const refresh = useCallback(async () => {
    setLoading(true);
    const status = await checkSupabase().catch(() => null);
    setMessage(status?.message ?? 'เชื่อมต่อ Supabase ไม่สำเร็จ');
    const pub = await supabase.from('legacy_public_stock').select('*').order('item_code').limit(1000);
    if (!pub.error) setPublicStock(pub.data ?? []);
    else {
      const fallback = await supabase.from('inventory_balances').select('item_id,warehouse_id,on_hand_qty,reserved_qty,available_qty,updated_at').order('item_id').limit(1000);
      setPublicStock((fallback.data ?? []).map((row) => ({ item_code: row.item_id, item_name: row.item_id, warehouse: row.warehouse_id, on_hand_qty: row.on_hand_qty, reserved_qty: row.reserved_qty, available_qty: row.available_qty, updated_at: row.updated_at })));
    }
    if (auth?.isLoggedIn) {
      const names = ['items','item_groups','uoms','vendors','departments','staff','warehouses','purchase_orders','purchase_order_lines','receipts','receipt_lines','issues','issue_lines','inventory_balances','stock_movements','stock_opening_balances','stock_lots','inventory_lots','item_lots','lots'];
      const results = await Promise.all(names.map((name) => supabase.from(name).select(name === 'inventory_balances' ? 'item_id,warehouse_id,on_hand_qty,reserved_qty,available_qty,updated_at' : '*').limit(5000)));
      const raw: Record<string, Row[]> = {};
      results.forEach((result, index) => { raw[names[index]] = result.error ? [] : result.data ?? []; });

    // ===== กรองข้อมูลสำหรับ User (กันซ้ำกับ RLS อีกชั้น) =====
      if (!auth?.isAdmin) {
      const dept = String(auth?.departmentId ?? '');
      raw.issues = raw.issues.filter((r) => String(r.department_id) === dept);
      const issueIds = new Set(raw.issues.map((r) => String(r.id)));
      raw.issue_lines = raw.issue_lines.filter((r) => issueIds.has(String(r.issue_id)));
      raw.departments = raw.departments.filter((r) => String(r.id) === dept);
      ['vendors', 'purchase_orders', 'purchase_order_lines', 'receipts', 'receipt_lines'].forEach((k) => { raw[k] = []; });
    }


      const byId = (rows: Row[]) => new Map(rows.map((row) => [String(row.id), row]));
      const groups = byId(raw.item_groups); const uoms = byId(raw.uoms); const vendors = byId(raw.vendors); const departments = byId(raw.departments); const staff = byId(raw.staff);
      const active = (row: Row) => row.is_deleted !== true && row.is_active !== false;
      const receiptPoIds = new Set(raw.receipts.filter(active).map((row)=>String(row.purchase_order_id??'')).filter(Boolean));
      const po = raw.purchase_orders.filter(active).map((row) => {
        const pnFromRemarks = String(row.remarks ?? '').match(/Purchase number ที่ระบุ:\s*([^\n]+)/)?.[1]?.trim() || '';
        const docNo = (pnFromRemarks && pnFromRemarks !== '—') ? pnFromRemarks : (row.purchase_number || row.order_number || row.id);
        return { ...row, has_receipts:receiptPoIds.has(String(row.id)), purchase_number: docNo, doc_no: docNo, vendor_name: vendors.get(String(row.vendor_id))?.name ?? '—', vendor_tax_id: String(vendors.get(String(row.vendor_id))?.tax_id ?? ''), ordered_on: row.order_date, note: row.remarks };
      });
      const poMap = byId(po);
      const poLinePriceByKey = new Map<string, number>();
      raw.purchase_order_lines.filter(active).forEach((l) => {
        const p = Number(l.unit_price ?? 0);
        if (p > 0) poLinePriceByKey.set(`${String(l.purchase_order_id ?? '')}|${String(l.item_id ?? '')}`, p);
      });
      const itemStdCostById = new Map(raw.items.map((it) => [String(it.id), Number(it.standard_cost ?? it.reference_price ?? 0)]));
      const receiptPoIdById = new Map(raw.receipts.map((r) => [String(r.id), String(r.purchase_order_id ?? '')]));
      const receiptNetFromLines = new Map<string, number>();
      raw.receipt_lines.filter(active).forEach((l) => {
        const recId = String(l.receipt_id ?? '');
        if (!recId) return;
        const qty = Number(l.accepted_qty ?? l.received_qty ?? l.quantity ?? 0);
        const poId = receiptPoIdById.get(recId) ?? '';
        const unitCost =
          Number(l.unit_cost ?? l.unit_price ?? 0) ||
          poLinePriceByKey.get(`${poId}|${String(l.item_id ?? '')}`) ||
          itemStdCostById.get(String(l.item_id ?? '')) ||
          0;
        const lineAmt = Number(l.line_total ?? l.total_cost ?? l.amount ?? 0) || qty * unitCost;
        receiptNetFromLines.set(recId, (receiptNetFromLines.get(recId) ?? 0) + lineAmt);
      });
      const receipts = raw.receipts.filter(active).map((row) => {
        const linkedPo = poMap.get(String(row.purchase_order_id ?? ''));
        const poFromMeta = String(row.remarks ?? '').match(/Order_number[ \t]*:[ \t]*([^\n]+)/)?.[1]?.trim() || '';
        const poDocNo = linkedPo?.doc_no || (poFromMeta && poFromMeta !== '—' ? poFromMeta : '—');
        const vName = vendors.get(String(row.vendor_id))?.name ?? linkedPo?.vendor_name ?? '—';
        const lineNet = receiptNetFromLines.get(String(row.id));
        const netTotal = lineNet !== undefined ? lineNet : Number(row.total_amount ?? row.net_amount ?? row.grand_total ?? 0);
        return {
    ...row,
    doc_no: row.receipt_number || row.id,

    receipt_type_label: receiptTypeLabel(row.receipt_type),

    po_doc_no: poDocNo,
    vendor_name: vName,
    net_total: round3(netTotal),
    received_on: row.receipt_date,
    note: row.remarks,
  };
});

      const rawPoDateById = new Map(raw.purchase_orders.map((p) => [String(p.id), String(p.order_date ?? p.created_at ?? '')]));
      const latestPoPackPrice = new Map<string, { price: number; date: string }>();
      raw.purchase_order_lines.filter(active).forEach((l) => {
        const itemId = String(l.item_id ?? '');
        const price = Number(l.unit_price ?? 0);
        if (!itemId || !(price > 0)) return;
        const dt = rawPoDateById.get(String(l.purchase_order_id ?? '')) ?? '';
        const cur = latestPoPackPrice.get(itemId);
        if (!cur || dt > cur.date) latestPoPackPrice.set(itemId, { price, date: dt });
      });
      // ราคาต่อชิ้น = ราคาต่อ pack / จำนวนชิ้นต่อ pack
      const itemPriceInfo = new Map(raw.items.map((it) => {
        const id = String(it.id);
        const remarks = String(it.remarks ?? '');
        const upp = Number(it.units_per_pack || 0) || Number(remarks.match(/จำนวนต่อแพ็ก:\s*([0-9.]+)/)?.[1] || 0) || 1;
        const packPrice =
          latestPoPackPrice.get(id)?.price ||
          Number(remarks.match(/ราคาต่อแพ็ก:\s*([0-9.]+)/)?.[1] || 0) ||
          Number(it.standard_cost ?? it.reference_price ?? 0) ||
          0;
        const piecePrice = upp > 0 ? packPrice / upp : packPrice;
        return [id, { upp, packPrice, piecePrice }];
      }));
      const pieceCostOf = (itemId: string, rawUnitCost: number) => {
        const info = itemPriceInfo.get(itemId);
        if (!info) return rawUnitCost || 0;
        if (rawUnitCost > 0) {
          // ถ้าราคาที่บันทึกมาเป็นราคาต่อ pack (เท่ากับ packPrice และมีมากกว่า 1 ชิ้น/pack) ให้หารด้วยจำนวนชิ้น/pack
          return info.upp > 1 && info.packPrice > 0 && Math.abs(rawUnitCost - info.packPrice) < 0.01
            ? rawUnitCost / info.upp
            : rawUnitCost;
        }
        return info.piecePrice;
      };
      const issueNetFromMovs = new Map<string, number>();
      raw.stock_movements.filter(active).forEach((m) => {
        const t = String(m.movement_type ?? '').toUpperCase();
        if (t.includes('OPENING') || t.includes('RECEIPT') || t.includes('WASTE') || t.includes('ADJUST')) return;
        const qOut = Number(m.quantity_out ?? 0);
        const qIn = Number(m.quantity_in ?? 0);
        const cost = pieceCostOf(String(m.item_id ?? ''), Number(m.unit_cost ?? 0));
        const refId = String(m.source_id || m.reference_id || '');
        if (refId) issueNetFromMovs.set(refId, (issueNetFromMovs.get(refId) ?? 0) + (qOut - qIn) * cost);
      });
      const issueNetFromLines = new Map<string, number>();
      raw.issue_lines.filter(active).forEach((l) => {
        const issId = String(l.issue_id ?? '');
        if (!issId) return;
        const qty = Number(l.issued_qty || l.approved_qty || l.requested_qty || l.quantity || 0);
        const cost = pieceCostOf(String(l.item_id ?? ''), Number(l.unit_cost ?? l.unit_price ?? 0));
        issueNetFromLines.set(issId, (issueNetFromLines.get(issId) ?? 0) + qty * cost);
      });
      const issues = raw.issues.filter(active).map((row) => {
        const idStr = String(row.id);
        const movNet = issueNetFromMovs.get(idStr);
        const lineNet = issueNetFromLines.get(idStr);
        const netTotal = movNet !== undefined ? movNet : (lineNet !== undefined ? lineNet : Number(row.total_amount ?? row.net_amount ?? 0));
        return { ...row, doc_no: row.issue_number || row.id, department_name: departments.get(String(row.department_id))?.name ?? '—', requester_name: staff.get(String(row.requested_by_staff_id))?.full_name ?? '—', issued_on: row.issue_date, net_total: round3(netTotal), note: row.remarks };
      });
      const movements = raw.stock_movements.filter(active).map((row) => {
        const kindRaw = String(row.movement_type ?? '').toUpperCase();
        const kind = kindRaw.includes('OPENING')
          ? 'opening'
          : kindRaw.includes('RECEIPT')
            ? 'receipt'
            : kindRaw.includes('WASTE')
              ? 'waste'
              : kindRaw.includes('ADJUST')
                ? 'adjustment'
                : 'issue';

        let qtyIn = Number(row.quantity_in ?? 0);
        const qtyOut = Number(row.quantity_out ?? 0);
        let unitCost = Number(row.unit_cost ?? 0);

        // แปลงเฉพาะรายการรับเข้าที่ unit_cost ถูกบันทึกมาเป็น "ราคาต่อ Pack" ตามใบสั่งซื้อเท่านั้น
        if (kind === 'receipt' && qtyIn > 0 && unitCost > 0) {
          const itemId = String(row.item_id ?? '');
          const info = itemPriceInfo.get(itemId);
          const upp = info?.upp ?? 1;
          if (upp > 1) {
            const refId = String(row.source_id || row.reference_id || '');
            const poId = receiptPoIdById.get(refId) ?? '';
            const poPackPrice =
              poLinePriceByKey.get(`${poId}|${itemId}`) ||
              latestPoPackPrice.get(itemId)?.price ||
              0;

            if (poPackPrice > 0 && Math.abs(unitCost - poPackPrice) < 0.01) {
              qtyIn = round3(qtyIn * upp);
              unitCost = round3(unitCost / upp);
            }
          }
        }

        return {
          ...row,
          movement_date: row.movement_date,
          doc_no: row.reference_number || row.movement_number,
          kind,
          qty_in: qtyIn,
          qty_out: qtyOut,
          unit_cost: unitCost,
        };
      });

      
      const auditRes = await supabase.from('record_audit_log').select('*').order('created_at', { ascending: false }).limit(2000);
      setAuditReady(!auditRes.error);
      const next: Record<string, Row[]> = {
        app_items: raw.items.filter(active).map((row) => ({ 
          ...row, 
          category: groups.get(String(row.item_group_id))?.name ?? '—', 
          unit: uoms.get(String(row.base_uom_id))?.name ?? '—', 
          reorder_level: row.reorder_point_qty, 
          reference_price: row.standard_cost, 
          active: row.is_active 
        })),
        app_item_groups: raw.item_groups.filter(active), app_uoms: raw.uoms.filter(active), app_warehouses: raw.warehouses.filter(active),
        app_vendors: raw.vendors.filter(active).map((row) => ({ ...row, phone: row.contact_phone || row.company_phone, active: row.is_active })),
        app_departments: raw.departments.filter(active).map((row) => ({ ...row, phone: row.contact_phone, active: row.is_active })),
        app_staff: raw.staff.filter(active).map((row) => ({ ...row, job_title: row.position, department_name: '', active: row.is_active })),
        app_purchase_orders: po,
        app_purchase_order_lines: raw.purchase_order_lines.filter(active).map((row) => ({ ...row, quantity: row.base_qty || row.quantity, pack_qty: row.quantity || row.base_qty })),
        app_receipts: receipts,
        app_receipt_lines: raw.receipt_lines.filter(active).map((row) => ({ ...row, quantity: row.accepted_qty ?? row.received_qty, expires_on: row.expiry_date })),
        app_issues: issues,
        app_issue_lines: raw.issue_lines.filter(active).map((row) => ({ ...row, quantity: row.issued_qty || row.approved_qty || row.requested_qty })),
        app_stock_balances: raw.inventory_balances,
        app_stock_movements: movements,
        app_stock_opening_balances: raw.stock_opening_balances.filter(active),
        app_lots: [...raw.stock_lots, ...raw.inventory_lots, ...raw.item_lots, ...raw.lots],
        app_audit_logs: auditRes.error ? [] : (auditRes.data ?? []),
      };
      setData(next as unknown as AppData);
      setSchemaReady(results.every((result) => !result.error));
      if (results.some((result) => result.error)) setMessage('ยังอ่านตารางเดิมได้ไม่ครบ ให้ติดตั้ง LEGACY_SCHEMA_SETUP.sql ก่อนใช้งานระบบ');
      else setMessage('อ่านข้อมูลจากตารางเดิมของคลังแล้ว');
    } else { setData({} as AppData); setSchemaReady(false); }
    setLoading(false);
    }, [auth?.isLoggedIn, auth?.isAdmin, auth?.departmentId]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { if (printDoc) document.title = `${printDoc.row.doc_no ?? 'เอกสาร'} · ${titles[printDoc.kind === 'po' ? 'orders' : printDoc.kind === 'issue' ? 'issues' : 'receipts']}`; else document.title = 'ระบบจัดซื้อและคลังพัสดุ'; }, [printDoc]);

  const filteredStock = useMemo(() => publicStock.filter((row) => `${row.item_code ?? ''} ${row.item_name ?? ''} ${row.warehouse ?? ''}`.toLowerCase().includes(query.toLowerCase())), [publicStock, query]);
  const go = (next: Page) => {
    setMenuOpen(false);
    if (!auth?.isLoggedIn && !PUBLIC_PAGES.includes(next)) { auth?.openLogin(); return; }
    if (!canAccess(next)) { window.alert('คุณไม่มีสิทธิเข้าถึงหน้านี้'); return; }
    setPage(next); setQuery(''); setPrintDoc(null);
  };

  const openCreate = (kind: ModalKind) => { if (!auth?.isLoggedIn) { auth?.openLogin(); return; } if (!schemaReady) { setMessage('กรุณาตรวจและรัน LEGACY_SCHEMA_SETUP.sql ก่อนสร้างข้อมูล'); return; } setModal(kind); };

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const get = (name: string) => String(form.get(name) ?? '').trim();
    const lineCount = Math.max(1, Number(get('line_count') || 1));
    const lines = Array.from({ length: lineCount }, (_, index) => ({
      item_id: get(`item_id_${index}`), quantity: Number(get(`quantity_${index}`)),
      unit_price: Number(get(`unit_price_${index}`) || 0), lot_no: get(`lot_no_${index}`) || null,
      expires_on: get(`expires_on_${index}`) || null,
    })).filter((line) => line.item_id);
    setBusy(true); setMessage('กำลังบันทึก…');
    try {
      let error: { message: string } | null = null;
      let newDocId: unknown = null;
      const setPeriodMonth = async (entity: 'issues' | 'receipts', err: unknown, id: unknown, month: string) => {
        if (err || !id || !month) return;
        const r = await supabase.rpc('legacy_set_period_month', { p_entity: entity, p_record_id: String(id), p_month: month });
        if (r.error) throw new Error(`บันทึกเอกสารแล้ว แต่ตั้งค่าเดือนไม่สำเร็จ: ${r.error.message}`);
      };
      if (modal === 'supplies') {
        const itemMeta = [
          get('test_name') ? `รายการทดสอบ: ${get('test_name')}` : '',
          get('pack_uom_id') ? `หน่วยบรรจุ: ${get('pack_uom_id')}` : '',
          get('units_per_pack') ? `จำนวนต่อแพ็ก: ${get('units_per_pack')}` : '',
          get('storage_condition') ? `การเก็บรักษา: ${get('storage_condition')}` : '',
          form.get('track_lot') ? 'ติดตาม Lot: ใช่' : '',
          form.get('track_expiry') ? 'ติดตามวันหมดอายุ: ใช่' : '',
          get('expiry_alert_days') ? `แจ้งเตือนก่อนหมดอายุ: ${get('expiry_alert_days')} วัน` : '',
          get('pack_price') ? `ราคาต่อแพ็ก: ${get('pack_price')}` : '',
          get('description') ? `หมายเหตุ: ${get('description')}` : ''
        ].filter(Boolean).join('\n');

        ({ error } = await supabase.rpc('legacy_create_item_v2', { 
          p_code: get('code'), 
          p_name: get('name'), 
          p_item_group_id: get('item_group_id') || null, 
          p_base_uom_id: get('base_uom_id'), 
          p_reorder_point_qty: Number(get('reorder_level') || 0), 
          p_reference_price: Number(get('reference_price') || 0), 
          p_remarks: itemMeta || null 
        }));
      }
      else if (modal === 'vendors') ({ error } = await supabase.rpc('legacy_create_vendor', { p_name: get('name'), p_tax_id: get('tax_id') || null, p_contact_name: get('contact_name') || null, p_phone: get('phone') || null, p_address: get('address') || null }));
      else if (modal === 'departments') ({ error } = await supabase.rpc('legacy_create_department', { p_code: get('code'), p_name: get('name'), p_contact_name: get('contact_name') || null, p_phone: get('phone') || null }));
      else if (modal === 'staff') ({ error } = await supabase.rpc('legacy_create_staff', { p_full_name: get('full_name'), p_position: get('job_title') || null, p_duty: get('duty') || null }));
      
      else if (modal === 'orders') {
        // ===== ตรวจรายการพัสดุซ้ำ =====
        const seen = new Set<string>();
        const dupIds = new Set<string>();
        lines.forEach((l) => {
          const id = String(l.item_id);
          if (seen.has(id)) dupIds.add(id);
          seen.add(id);
        });
        if (dupIds.size > 0) {
          const dupNames = items
            .filter((x) => dupIds.has(String(x.id)))
            .map((x) => `${x.code} · ${x.name}`)
            .join('\n');
          alert(`มีรายการพัสดุซ้ำกันในใบสั่งซื้อ กรุณารวมไว้ในแถวเดียว หรือแยกรหัสพัสดุ:\n${dupNames}`);
          return;
        }
        // ===== จบส่วนตรวจซ้ำ =====

        const metadata = [`Year ที่ระบุ: ${get('fiscal_year_preview')}`, `Purchase number ที่ระบุ: ${get('purchase_number_preview')}`, `รหัสโครงการ: ${get('project_code') || '—'}`, `ระยะเวลาส่งมอบ: ${get('delivery_days')} วัน`, `กำหนดส่งมอบ: ${get('expected_delivery_date')}`].join('\n');
        ({ error } = await supabase.rpc('legacy_create_purchase_order', { p_vendor_id: get('vendor_id'), p_ordered_on: get('doc_date'), p_note: [get('note'), metadata].filter(Boolean).join('\n\n'), p_lines: lines }));
      }

      else if (modal === 'receipts') { const receiptBillNumber = get('receipt_bill_number'); if (!receiptBillNumber) throw new Error('กรุณาระบุเลขที่บิล'); const receiptLines = Array.from({ length: Math.max(1, Number(get('line_count') || 1)) }, (_, index) => ({ item_id: get(`receipt_item_id_${index}`), lot_no: get(`receipt_lot_no_${index}`) || null, expires_on: get(`receipt_expires_on_${index}`) || null, quantity: Number(get(`receipt_quantity_${index}`)) || 0 })).filter((line) => line.item_id); const selectedPo = (data.app_purchase_orders ?? []).find((o) => String(o.id) === get('purchase_order_id')); const receiptOrderLabel = selectedPo ? String(selectedPo.doc_no ?? selectedPo.purchase_number ?? (selectedPo as Row).order_number ?? '') : get('receipt_order_search'); const receiptMetadata = [`Order_number: ${receiptOrderLabel}`, `Bill number: ${receiptBillNumber}`, `เลขโครงการ พศ.: ${get('receipt_fiscal_year')}`, `เลขที่: ${get('receipt_number')}`].join('\n'); ({ data: newDocId, error } = await supabase.rpc('legacy_record_receipt', { p_purchase_order_id: get('purchase_order_id') || null, p_warehouse_id: get('warehouse_id'), p_received_on: get('doc_date'), p_note: [get('note'), receiptMetadata].filter(Boolean).join('\n\n') || null, p_lines: receiptLines })); await setPeriodMonth('receipts', error, newDocId, get('receipt_month'));
        const receiptType = get('receipt_type');
        if (!error && newDocId && receiptType && receiptType !== 'ซื้อ') {
          const { error: typeErr } = await supabase.rpc('legacy_set_receipt_type', {
            p_receipt_id: String(newDocId),
            p_receipt_type: receiptTypeCode(receiptType), // 'HIRE' หรือ 'RENT'
          });
          if (typeErr) {
            window.alert(`บันทึกใบรับเข้าแล้ว (ห้ามบันทึกซ้ำ) แต่บันทึกประเภท "${receiptType}" ไม่สำเร็จ: ${typeErr.message}`);
          }
        }
      }

      
      else if (modal === 'issues') {
        const issueLines = Array.from({ length: lineCount }, (_, index) => ({
          item_id: get(`issue_item_id_${index}`),
          quantity: Number(get(`issue_quantity_${index}`) || 0)
        })).filter((line) => line.item_id);

        // ===== ตรวจรายการพัสดุซ้ำ =====
        const seen = new Set<string>();
        const dupIds = new Set<string>();
        issueLines.forEach((l) => {
          const id = String(l.item_id);
          if (seen.has(id)) dupIds.add(id);
          seen.add(id);
        });
        if (dupIds.size > 0) {
          const dupNames = items
            .filter((x) => dupIds.has(String(x.id)))
            .map((x) => `${x.code} · ${x.name}`)
            .join('\n');
          alert(`มีรายการพัสดุซ้ำกัน กรุณารวมจำนวนไว้ในแถวเดียว:\n${dupNames}`);
          return;
        }
        // ===== จบส่วนตรวจซ้ำ =====

        const meta = [`ปีงบประมาณ: ${get('issue_fiscal_year')}`, `รหัสงานเบิก: ${get('issue_project_code') || '—'}`].join('\n');
        ({ data: newDocId, error } = await supabase.rpc('legacy_create_issue_draft', {
          p_department_id: get('department_id'),
          p_warehouse_id: get('warehouse_id'),
          p_requested_by_staff_id: get('requested_by_staff_id'),
          p_issue_date: get('doc_date'),
          p_purpose: [get('issue_purpose'), meta].filter(Boolean).join('\n\n') || null,
          p_lines: issueLines
        }));
        await setPeriodMonth('issues', error, newDocId, get('issue_month'));
      }


      else if (modal === 'opening') ({ error } = await supabase.rpc('legacy_record_opening', { p_item_id: lines[0]?.item_id, p_warehouse_id: get('warehouse_id'), p_opening_date: get('doc_date'), p_quantity: lines[0]?.quantity, p_unit_cost: Number(get('unit_cost') || 0), p_remarks: get('note') || null }));
      if (error) throw new Error(error.message);
      setModal(null); setMessage('บันทึกข้อมูลสำเร็จ'); await refresh();
    } catch (e) { setMessage(e instanceof Error ? `บันทึกไม่สำเร็จ: ${e.message}` : 'บันทึกไม่สำเร็จ'); }
    finally { setBusy(false); }
  }
  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!editingRecord) return;
    const form = new FormData(event.currentTarget); const get=(name:string)=>String(form.get(name)??'').trim();
    const {page,row}=editingRecord;
    const tableByPage:Partial<Record<Page,string>>={supplies:'items',vendors:'vendors',departments:'departments',staff:'staff',orders:'purchase_orders',receipts:'receipts',issues:'issues'};
    const table=tableByPage[page]; if(!table)return;
    let values:Row={};
    if(page==='supplies') {
      const itemMeta = [
        get('test_name') ? `รายการทดสอบ: ${get('test_name')}` : '',
        get('pack_uom_id') ? `หน่วยบรรจุ: ${get('pack_uom_id')}` : '',
        get('units_per_pack') ? `จำนวนต่อแพ็ก: ${get('units_per_pack')}` : '',
        get('storage_condition') ? `การเก็บรักษา: ${get('storage_condition')}` : '',
        form.get('track_lot') ? 'ติดตาม Lot: ใช่' : '',
        form.get('track_expiry') ? 'ติดตามวันหมดอายุ: ใช่' : '',
        get('expiry_alert_days') ? `แจ้งเตือนก่อนหมดอายุ: ${get('expiry_alert_days')} วัน` : '',
        get('pack_price') ? `ราคาต่อแพ็ก: ${get('pack_price')}` : '',
        get('description') ? `หมายเหตุ: ${get('description')}` : ''
      ].filter(Boolean).join('\n');

      values = {
        code: get('code'),
        name: get('name'),
        standard_cost: String(Number(get('reference_price') || 0)),
        reorder_point_qty: Number(get('reorder_level') || 0),
        item_group_id: get('item_group_id') || null,
        base_uom_id: get('base_uom_id') || null,
        remarks: itemMeta || null
      };
    }
    if(page==='vendors') values={name:get('name'),tax_id:get('tax_id')||null,contact_name:get('contact_name')||null,contact_phone:get('phone')||null,address:get('address')||null};
    if(page==='departments') values={code:get('code'),name:get('name'),contact_name:get('contact_name')||null,contact_phone:get('phone')||null};
    if(page==='staff') values={full_name:get('full_name'),position:get('job_title')||null,duty:get('duty')||null};
    if(page==='orders') {
      const cleanRemarks = get('remarks')
        .split('\n')
        .filter((line) => !/^(Year ที่ระบุ|Purchase number ที่ระบุ|รหัสโครงการ|ระยะเวลาส่งมอบ|กำหนดส่งมอบ)\s*:/.test(line.trim()))
        .join('\n')
        .trim();
      const metadata = [`Year ที่ระบุ: ${get('fiscal_year_preview')}`, `Purchase number ที่ระบุ: ${get('purchase_number_preview')}`, `รหัสโครงการ: ${get('project_code') || '—'}`, `ระยะเวลาส่งมอบ: ${get('delivery_days')} วัน`, `กำหนดส่งมอบ: ${get('expected_delivery_date')}`].join('\n');
      values={
        vendor_id:get('vendor_id'),
        order_date:get('doc_date'),
        remarks:[cleanRemarks,metadata].filter(Boolean).join('\n\n')||null
      };
    }
    if(page==='receipts') {
      // แก้ได้เฉพาะส่วนหัว (วันที่รับ / เลขที่บิล / หมายเหตุ) — ไม่แตะรายการสินค้า คลัง หรือใบสั่งซื้อ
      const cleanReceiptRemarks = get('remarks')
        .split('\n')
        .filter((line) => !/^(Order_number|Bill number|เลขโครงการ พศ\.|เลขที่|เดือน)\s*:/.test(line.trim()))
        .join('\n')
        .trim();
      const originalOrderNumber = (row.po_doc_no && row.po_doc_no !== '—' ? String(row.po_doc_no) : (String(row.remarks??row.note??'').match(/Order_number[ \t]*:[ \t]*([^\n]+)/)?.[1] ?? get('receipt_order_search'))).trim();
      const receiptMetadata = [`Order_number: ${originalOrderNumber}`, `Bill number: ${get('receipt_bill_number') || '—'}`, `เลขโครงการ พศ.: ${get('receipt_fiscal_year')}`, get('receipt_month') ? `เดือน: ${get('receipt_month')}` : ''].filter(Boolean).join('\n');
      values={receipt_date:get('doc_date'),remarks:[cleanReceiptRemarks,receiptMetadata].filter(Boolean).join('\n\n')||null};
    }
    if(page==='issues') values={department_id:get('department_id'),warehouse_id:get('warehouse_id'),requested_by_staff_id:get('requested_by_staff_id'),issue_date:get('doc_date'),purpose:get('purpose')||null,remarks:get('purpose')||null};
    setBusy(true);setMessage('กำลังบันทึกการแก้ไข…');
    try {
      if(page==='receipts') {
        const {error: receiptError} = await supabase.rpc('legacy_update_receipt_header',{p_receipt_id:String(row.id),p_receipt_date:String(values.receipt_date??''),p_remarks:(values.remarks as string|null)??null});
        if(receiptError) throw receiptError;

        const newType = get('receipt_type');
        if (newType && newType !== receiptTypeLabel(row.receipt_type)) {
          const { error: typeError } = await supabase.rpc('legacy_set_receipt_type', {
            p_receipt_id: String(row.id),
            p_receipt_type: receiptTypeCode(newType),
          });
          if (typeError) throw typeError;
        }



        if(get('receipt_month')) {
          const {error: pmError} = await supabase.rpc('legacy_set_period_month', {p_entity:'receipts', p_record_id:String(row.id), p_month:get('receipt_month')});
          if(pmError) throw pmError;
        }
        setEditingRecord(null);setMessage('แก้ไขข้อมูลสำเร็จ');await refresh();
        return;
      }
      const {error: headError} = await supabase.rpc('legacy_update_record',{p_entity:page,p_record_id:String(row.id),p_values:values});
      if(headError) throw headError;
           if (page === 'issues') {
        if (get('issue_month')) {
          const { error: pmError } = await supabase.rpc('legacy_set_period_month', {
            p_entity: 'issues',
            p_record_id: String(row.id),
            p_month: get('issue_month'),
          });
          if (pmError) throw pmError;
        }
        const issueLineCount = Math.max(0, Number(get('issue_line_count') || 0));
        const newIssueLines = Array.from({ length: issueLineCount }, (_, index) => ({
          item_id: get(`issue_item_id_${index}`),
          quantity: Number(get(`issue_quantity_${index}`) || 0),
        })).filter((line) => line.item_id && line.quantity > 0);

        const { error: repIssueErr } = await supabase.rpc('legacy_replace_issue_lines', {
          p_issue_id: String(row.id),
          p_lines: newIssueLines,
        });
        if (repIssueErr) throw repIssueErr;
      }

      if (page === 'orders') {
        const lineCount = Math.max(1, Number(get('line_count') || 1));
        const newLines = Array.from({ length: lineCount }, (_, index) => ({
          item_id: get(`item_id_${index}`),
          quantity: Number(get(`quantity_${index}`) || 0),
          unit_price: round3(Number(get(`unit_price_${index}`) || 0))
        })).filter((line) => line.item_id);

        // ===== ตรวจรายการพัสดุซ้ำ =====
        const seen = new Set<string>();
        const dupIds = new Set<string>();
        newLines.forEach((l) => {
          const id = String(l.item_id);
          if (seen.has(id)) dupIds.add(id);
          seen.add(id);
        });
        if (dupIds.size > 0) {
          const dupNames = items
            .filter((x) => dupIds.has(String(x.id)))
            .map((x) => `${x.code} · ${x.name}`)
            .join('\n');
          alert(`มีรายการพัสดุซ้ำกันในใบสั่งซื้อ กรุณารวมไว้ในแถวเดียว หรือแยกรหัสพัสดุ:\n${dupNames}`);
          return;
        }
        // ===== จบส่วนตรวจซ้ำ =====

        const orderTotal = round3(newLines.reduce((sum, line) => sum + round3(line.quantity * line.unit_price), 0));


        const {error: delError} = await supabase.from('purchase_order_lines').delete().eq('purchase_order_id', String(row.id));
        if(delError) throw delError;
        const sampleLine = (data.app_purchase_order_lines ?? [])[0] ?? {};
        const unitsPerPackOf = (itemId: string) => {
          const old = (data.app_purchase_order_lines ?? []).find((l) => String(l.purchase_order_id) === String(row.id) && String(l.item_id) === itemId);
          const oldPack = Number(old?.pack_qty ?? 0), oldBase = Number(old?.quantity ?? 0);
          if (oldPack > 0 && oldBase > 0) return oldBase / oldPack;
          return Number((items.find((x) => String(x.id) === itemId) as Row | undefined)?.units_per_pack || 1);
        };
        if(newLines.length > 0) {
          const {error: insError} = await supabase.from('purchase_order_lines').insert(
            newLines.map(line => {
              const lineTotal = round3(line.quantity * line.unit_price);
              const rec: Row = {
                id: (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16); })),
                purchase_order_id: String(row.id),
                item_id: line.item_id,
                quantity: line.quantity,
                unit_price: line.unit_price,
                base_qty: line.quantity * unitsPerPackOf(line.item_id)
              };
              if ('line_total' in sampleLine) rec.line_total = lineTotal;
              if ('total_price' in sampleLine) rec.total_price = lineTotal;
              if ('amount' in sampleLine) rec.amount = lineTotal;
              return rec;
            })
          );
          if(insError) throw insError;
        }
        const poPatch: Row = {};
        if ('purchase_number' in row && get('purchase_number_preview')) poPatch.purchase_number = get('purchase_number_preview');
        if ('fiscal_year' in row && get('fiscal_year_preview')) poPatch.fiscal_year = Number(get('fiscal_year_preview'));
        if ('total_amount' in row) poPatch.total_amount = orderTotal;
        if ('subtotal' in row) poPatch.subtotal = orderTotal;
        if ('grand_total' in row) poPatch.grand_total = orderTotal;
        if (Object.keys(poPatch).length > 0) {
          const {error: poUpdError} = await supabase.from('purchase_orders').update(poPatch).eq('id', String(row.id));
          if (poUpdError) console.warn('purchase_orders direct update skipped:', poUpdError.message);
        }
      }
      setEditingRecord(null);setMessage('แก้ไขข้อมูลสำเร็จ');await refresh();
    }
    catch(e){const msg=e instanceof Error?e.message:(e&&typeof e==='object'&&'message' in e?String((e as {message?:unknown}).message):'');setEditingRecord(null);setMessage(msg?`แก้ไขไม่สำเร็จ: ${msg}`:'แก้ไขไม่สำเร็จ');console.error('saveEdit error:', e);} finally{setBusy(false);}
  }
  async function deleteRecord(page:Page,row:Row) {
    const tableByPage:Partial<Record<Page,string>>={supplies:'items',vendors:'vendors',departments:'departments',staff:'staff',orders:'purchase_orders',receipts:'receipts',issues:'issues'};
    const table=tableByPage[page];if(!table)return;
    if((page==='orders'&&(row.status!=='DRAFT'||row.has_receipts))||(page==='receipts'&&row.status==='POSTED')||(page==='issues'&&row.status!=='DRAFT')){setMessage('เอกสารนี้ลงรายการหรือเชื่อมโยงธุรกรรมแล้ว จึงไม่สามารถลบได้');return;}
    setDeleteTarget({page,row}); // เปิดกล่องให้ระบุเหตุผลก่อนลบ
  }
  async function performDelete(reason:string) {
    if(!deleteTarget)return;
    const {page,row}=deleteTarget;
    setBusy(true);setMessage('กำลังลบข้อมูล…');
    try {
      const {error}=await supabase.rpc('legacy_soft_delete_record',{p_entity:page,p_record_id:String(row.id)});
      if(error)throw new Error(error.message);
      const logErr=await logRecordAudit({entity:page,recordId:String(row.id),label:recordLabel(row),action:'DELETE',reason});
      setMessage(logErr?`ลบข้อมูลสำเร็จ แต่บันทึกเหตุผลไม่สำเร็จ: ${logErr} (ตรวจว่ารัน RECORD_AUDIT_LOG.sql แล้ว)`:'ลบข้อมูลสำเร็จ (บันทึกเหตุผลและเก็บประวัติไว้แล้ว)');
      await refresh();
    }
    catch(e){setMessage(e instanceof Error?`ลบไม่สำเร็จ: ${e.message}`:'ลบไม่สำเร็จ');}finally{setDeleteTarget(null);setBusy(false);}
  }
  // ใส่เหตุผลให้เอกสารที่ถูกยกเลิก/กลับรายการ (สถานะ CANCELLED / REVERSED) แต่ยังไม่มีความเห็น
  async function saveAuditNote(reason:string) {
    if(!noteTarget)return;
    const {page,row}=noteTarget;
    setBusy(true);
    const logErr=await logRecordAudit({entity:page,recordId:String(row.id),label:recordLabel(row),action:String(row.status).toUpperCase()==='REVERSED'?'REVERSE':'CANCEL',reason});
    setMessage(logErr?`บันทึกเหตุผลไม่สำเร็จ: ${logErr}`:'บันทึกเหตุผลแล้ว');
    setNoteTarget(null);setBusy(false);
    if(!logErr)await refresh();
  }
  async function issueAction(action: 'approve'|'post', issueId: string) {
    setBusy(true); setMessage(action === 'approve' ? 'กำลังอนุมัติใบเบิก…' : 'กำลังจ่ายของและปรับยอดคลัง…');
    try {
      const { error } = await supabase.rpc(action === 'approve' ? 'legacy_approve_issue' : 'legacy_post_issue', { p_issue_id: issueId });
      if (error) throw new Error(error.message);
      setMessage(action === 'approve' ? 'อนุมัติใบเบิกแล้ว ยอดคลังยังไม่เปลี่ยน' : 'จ่ายของสำเร็จและปรับยอดคลังแล้ว');
      await refresh();
    } catch (e) { setMessage(e instanceof Error ? `ทำรายการไม่สำเร็จ: ${e.message}` : 'ทำรายการไม่สำเร็จ'); }
    finally { setBusy(false); }
  }
  async function performIssueStatusChange(reason: string) {
    if (!issueConfirmTarget) return;
    const { action, row } = issueConfirmTarget;
    const rpcByAction = {
      unapprove: 'legacy_unapprove_issue',
      cancel: 'legacy_cancel_issue',
      reverse: 'legacy_reverse_issue',
    } as const;
    const msgByAction = {
      unapprove: 'ย้อนใบเบิกกลับเป็นฉบับร่างแล้ว สามารถแก้ไขหรือลบได้',
      cancel: 'ยกเลิกใบเบิกเรียบร้อยแล้ว',
      reverse: 'กลับรายการและคืนยอดคลังเรียบร้อยแล้ว',
    } as const;
    setBusy(true);
    setMessage('กำลังดำเนินการ…');
    try {
      const { error } = await supabase.rpc(rpcByAction[action], {
        p_issue_id: String(row.id),
        p_reason: reason,
      });
      if (error) throw new Error(error.message);
      if (action === 'cancel' || action === 'reverse') {
        await logRecordAudit({
          entity: 'issues',
          recordId: String(row.id),
          label: recordLabel(row),
          action: action === 'reverse' ? 'REVERSE' : 'CANCEL',
          reason,
        });
      }
      setMessage(msgByAction[action]);
      await refresh();
    } catch (e) {
      setMessage(e instanceof Error ? 'ทำรายการไม่สำเร็จ: ' + e.message : 'ทำรายการไม่สำเร็จ');
    } finally {
      setIssueConfirmTarget(null);
      setBusy(false);
    }
  }
    const groupNames = [...new Set(nav.filter((entry) => canAccess(entry.key)).map((entry) => entry.group))];
  const filteredRows = (key: keyof AppData) => ((data[key] ?? []) as Row[]).filter((row) => JSON.stringify(row).toLowerCase().includes(query.toLowerCase()));
  const purchaseLines = data.app_purchase_order_lines ?? [];
  const poDateById = new Map((data.app_purchase_orders ?? []).map((p)=>[String(p.id), p.order_date ?? p.ordered_on ?? (p as Row).created_at ?? '']));
  const purchasePriceByItem = new Map<string,{price:number;date:string}>();
  (data.app_purchase_order_lines ?? []).forEach((line)=>{
    const itemId = String(line.item_id ?? '');
    if (!itemId) return;
    const price = Number(line.unit_price ?? 0);
    if (!price) return;
    const date = String(line.purchase_order_id ?? '') ? (poDateById.get(String(line.purchase_order_id)) ?? '') : '';
    const cur = purchasePriceByItem.get(itemId);
    if (!cur || date > cur.date) purchasePriceByItem.set(itemId,{price,date});
  });
  const purchasePriceOf = (itemId: unknown) => { const c = purchasePriceByItem.get(String(itemId ?? '')); return c ? c.price : null; };
  const issueLines = data.app_issue_lines ?? [];
  const receiptLines = data.app_receipt_lines ?? [];

  return <div className="app-shell">
    <style>{`@media print { .sidebar,.topbar,.page-heading,.connection-banner,.notice,.no-print,.app-footer { display:none!important } .main-area { margin:0!important } .page-content { padding:0!important;max-width:none!important } .print-sheet { display:block!important;border:0!important;box-shadow:none!important;max-width:none!important;margin:0!important;padding:20mm!important } body { background:#fff!important } } .simple-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:18px}.simple-head h2{margin:0;font-size:18px}.simple-actions{display:flex;gap:8px;flex-wrap:wrap}.action-btn{border:1px solid #dce4df;background:#fff;border-radius:9px;padding:9px 12px;cursor:pointer;font-weight:600;color:#174f3d}.action-primary{background:#196b50;color:#fff;border-color:#196b50}.data-table{width:100%;border-collapse:collapse;table-layout:fixed}.data-table.doc-table{table-layout:auto;width:100%}.data-table.doc-table th,.data-table.doc-table td{white-space:nowrap;padding:11px 12px}.data-table.doc-table td.doc-col-fit{width:1%}.data-table.doc-table td.doc-col-flex{white-space:normal;min-width:180px}.data-table.doc-table td.doc-col-actions{width:1%;white-space:nowrap}.data-table.doc-table td.doc-col-actions .doc-action-group{display:inline-flex;align-items:center;gap:10px;flex-wrap:nowrap}.data-table.doc-table td.doc-col-actions button{display:inline-flex;align-items:center;gap:4px;padding:3px 4px;white-space:nowrap}.data-table th,.data-table td{padding:11px 10px;border-bottom:1px solid #e9eeea;text-align:left;font-size:15px;line-height:1.5;vertical-align:top}.data-table th{color:#65746b;background:#f7f9f7;font-weight:650;font-size:14px}.data-table td button{border:0;background:none;color:#196b50;cursor:pointer}.form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.form-grid label{display:flex;flex-direction:column;gap:6px;font-size:13px;color:#43534a}.form-grid input,.form-grid select,.form-grid textarea{padding:10px;border:1px solid #d4ded7;border-radius:8px;font:inherit;background:#fff}.form-grid .wide{grid-column:1/-1}.small-note{font-size:12px;color:#6a776f}.empty-row{text-align:center;color:#728078;padding:28px!important}@media print{.modal-backdrop{position:static!important;background:#fff!important;padding:0!important}.modal{max-width:none!important;width:100%!important;max-height:none!important;overflow:visible!important;box-shadow:none!important;border:0!important}} .print-sheet{background:white;color:#111;padding:30px;max-width:820px;margin:0 auto;font-family:'Sarabun',Arial,sans-serif}.print-sheet h2,.print-sheet h3{text-align:center}.print-sheet .signatures{display:flex;justify-content:space-around;text-align:center;margin-top:60px;gap:20px}.print-sheet .signatures>div{min-width:180px}.status-chip{display:inline-block;padding:3px 8px;border-radius:20px;background:#eef4ef;font-size:11px;color:#35634d}
    /* Stock Card & Monthly Report Styles */
    .receipt-summary{border:1px solid #cfe8df;border-radius:12px;padding:18px;background:#f4fbf7;margin-bottom:18px;line-height:1.6}
    .receipt-summary strong{color:#0f6658;font-size:20px}
    .stock-card-group{overflow-x:auto;border:1px solid #d8e9e2;border-radius:12px;margin-top:14px}
    .stock-table{width:100%;border-collapse:collapse;font-size:16px;margin:0;background:#fff}
    .stock-table th,.stock-table td{border:1px solid #d8e9e2;padding:12px 14px;text-align:left;vertical-align:middle;line-height:1.55}
    .stock-table th{background:#e7f4ee;font-weight:750;color:#0f6658;white-space:nowrap;font-size:16px}
    .stock-table .num{text-align:right;white-space:nowrap;font-size:16px}
    .stock-type-opening{color:#7a4e00;font-weight:700}
    .stock-type-in{color:#003f8f!important;font-weight:800!important}
    .stock-type-out{color:#8e2323;font-weight:800}
    .stock-type-waste{color:#b54747;font-weight:800}
    .stock-type-adj{color:#854d0e;font-weight:800}
    .stock-type-cancelled{color:#9aa5a1;font-weight:700}
    .stock-row-cancelled td{background:#f1f3f2!important;color:#68736f!important}
    .stock-card-article{border:1px solid #d8e9e2;border-radius:14px;padding:22px;background:#fff;box-shadow:0 3px 12px rgba(19,75,61,0.035);margin-bottom:22px}
    .stock-card-top{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:12px}
    .stock-card-code{font-size:18px;color:#16806e;font-weight:800}
    .stock-card-name{font-size:22px;font-weight:850;margin:4px 0;color:#173f39}
    .stock-card-net{font-size:17px;color:#087f5b;font-weight:850;background:#e6f5ef;padding:8px 16px;border-radius:10px;border:1px solid #cce9df}
    .stock-card-meta{font-size:15px;color:#5c716b;margin-bottom:14px}
    .stock-toolbar{display:flex;gap:16px;align-items:center;flex-wrap:wrap;margin:16px 0 18px}
    .supplies-form-grid label { font-weight: 600; color: #1e293b; font-size: 13.5px; }
    .supplies-form-grid input, .supplies-form-grid select, .supplies-form-grid textarea { border-color: #cbd5e1; border-radius: 8px; padding: 9px 12px; }
    .checkbox-label { display: flex; flex-direction: row !important; align-items: center; gap: 8px; font-weight: 600; color: #1e293b; cursor: pointer; }
    .checkbox-label input[type="checkbox"] { width: 17px; height: 17px; cursor: pointer; }
    .modal:has(input[name="receipt_bill_number"]) :is(input,select,textarea){color:#003f8f!important;-webkit-text-fill-color:#003f8f;background-color:#ffffff!important;font-size:16px!important;font-weight:900}
    /* Monthly Report Panel */
    .monthly-panel{background:#fff;border:1px solid #d8e9e2;border-radius:15px;padding:22px;box-shadow:0 8px 24px rgba(19,75,61,.05)}
    .monthly-filter-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 18px}
    @media (max-width:760px){.monthly-filter-grid{grid-template-columns:1fr}}
    .monthly-field{display:flex;flex-direction:column;gap:6px}
    .monthly-label{font-size:15.5px;font-weight:800;color:#173f39}
    .monthly-select{width:100%;border:1px solid #c8ddd5;border-radius:9px;padding:10px 12px;background:#fff;font-size:16px;color:#003f8f;font-weight:700;outline:none;transition:border-color .15s ease,box-shadow .15s ease}
    .monthly-select:focus{border-color:#73b9a8;box-shadow:0 0 0 3px rgba(22,128,110,.1)}
    .monthly-actions{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:16px}
    .monthly-btn-run{border:0;border-radius:9px;padding:10px 16px;cursor:pointer;font-weight:800;font-size:14.5px;background:#16806e;color:#fff;box-shadow:0 4px 10px rgba(22,128,110,.14)}
    .monthly-btn-run:hover{background:#0f6658}
    .monthly-btn-actual{border:0;border-radius:9px;padding:10px 16px;cursor:pointer;font-weight:800;font-size:14.5px;background:#e9f4f0;color:#0f6658}
    .monthly-btn-actual:hover{background:#d9ede6}
    .monthly-meta-line{margin:16px 0 10px;color:#000080;font-size:15px;font-weight:500}
    .monthly-table-wrap{overflow-x:auto;border:1px solid #d8e9e2;border-radius:8px}
    .monthly-table{width:100%;border-collapse:collapse;font-size:15px;background:#fff;min-width:920px}
    .monthly-table th,.monthly-table td{border:1px solid #d8e9e2;padding:9px 11px;text-align:left;vertical-align:middle}
    .monthly-table th{background:#e7f4ee;font-weight:800;color:#0f6658;white-space:nowrap}
    .ir-banner{background:#eaf5f0;border:1px solid #cfe6dc;border-radius:8px;padding:14px 16px;margin-bottom:22px;font-weight:700;font-size:17px;color:#0f4f44}
    .ir-sheet{margin-top:22px;border:1px dashed #b8d8cb;border-radius:8px;padding:14px}
    .ir-meta{text-align:center;color:#000080;font-size:19px;font-weight:600;margin:6px 0 14px}
    .ir-table-wrap{overflow-x:auto}
    .ir-table{width:100%;border-collapse:collapse;font-size:18.5px;line-height:1.5;color:#000080}
    .ir-table th,.ir-table td{border:1px solid #cfe3da;padding:12px 14px;white-space:nowrap;text-align:left;vertical-align:middle}
    .ir-table th{background:#e7f4ee;color:#0f6658;font-weight:800;font-size:1ุ6px}
    .ir-table td.wrap{white-space:normal;min-width:340px}
    .ir-table th,.ir-table td{font-size:16px!important;line-height:1.5!important}
    .ir-table tbody tr:nth-child(even){background:#f7fbf9}
    .ir-table tbody tr:hover{background:#e9f4f0}
    .ir-table .num{text-align:right;font-variant-numeric:tabular-nums}
    .monthly-table .num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
    .page-content:has(.purchase-report-panel){width:100%;max-width:none;padding-left:12px;padding-right:12px}
.page-content:has([data-page="receipts"]){width:100%;max-width:none;padding-left:12px;padding-right:12px}
[data-page="receipts"] .data-table.doc-table{width:100%;min-width:0;table-layout:fixed}
[data-page="receipts"] .data-table.doc-table th,[data-page="receipts"] .data-table.doc-table td{width:auto;min-width:0;padding:8px 6px;font-size:13px;white-space:normal;overflow-wrap:anywhere}
[data-page="receipts"] .doc-action-group{display:flex;flex-wrap:wrap;gap:4px}
[data-page="issues"] .data-table.doc-table td.doc-col-actions button.act-open{background:#47556914;border:1px solid #47556966;color:#475569;border-radius:7px;padding:4px 9px;font-weight:600}
[data-page="issues"] .data-table.doc-table td.doc-col-actions button.act-approve{background:#15803d;border:1px solid #15803d;color:#fff;border-radius:7px;padding:4px 9px;font-weight:600}
[data-page="issues"] .data-table.doc-table td.doc-col-actions button.act-post{background:#c2410c;border:1px solid #c2410c;color:#fff;border-radius:7px;padding:4px 9px;font-weight:600}
[data-page="issues"] .data-table.doc-table td.doc-col-actions button.act-unapprove{background:#a1620714;border:1px solid #a1620766;color:#a16207;border-radius:7px;padding:4px 9px;font-weight:600}
[data-page="issues"] .data-table.doc-table td.doc-col-actions button.act-cancel{background:#b91c1c14;border:1px solid #b91c1c66;color:#b91c1c;border-radius:7px;padding:4px 9px;font-weight:600}
[data-page="issues"] .data-table.doc-table td.doc-col-actions button.act-reverse{background:#7e22ce14;border:1px solid #7e22ce66;color:#7e22ce;border-radius:7px;padding:4px 9px;font-weight:600}
[data-page="issues"] .data-table.doc-table td.doc-col-actions button.act-edit{background:#0f766e14;border:1px solid #0f766e66;color:#0f766e;border-radius:7px;padding:4px 9px;font-weight:600}
[data-page="issues"] .data-table.doc-table td.doc-col-actions button.act-delete{background:#b91c1c14;border:1px solid #b91c1c66;color:#b91c1c;border-radius:7px;padding:4px 9px;font-weight:600}
[data-page="issues"] .doc-action-group button:disabled{opacity:.4;cursor:not-allowed}
.rtype{font-weight:700}
.rtype-BUY{color:#1d4ed8}
.rtype-HIRE{color:#7e22ce}
.rtype-RENT{color:#c2410c}
[data-page="orders"] .data-table.doc-table td.doc-col-actions button.act-p1{background:#1d4ed814;border:1px solid #1d4ed866;color:#1d4ed8;border-radius:7px;padding:4px 9px;font-weight:600}
[data-page="orders"] .data-table.doc-table td.doc-col-actions button.act-p2{background:#7e22ce14;border:1px solid #7e22ce66;color:#7e22ce;border-radius:7px;padding:4px 9px;font-weight:600}
[data-page="orders"] .data-table.doc-table td.doc-col-actions button.act-p3{background:#c2410c14;border:1px solid #c2410c66;color:#c2410c;border-radius:7px;padding:4px 9px;font-weight:600}
[data-page="orders"] .data-table.doc-table td.doc-col-actions button.act-p4{background:#0f766e14;border:1px solid #0f766e66;color:#0f766e;border-radius:7px;padding:4px 9px;font-weight:600}
.po-edit-table td input[type="number"]{font-size:15px!important;font-variant-numeric:tabular-nums}
.menu-toggle,.mobile-scrim{display:none}

@media screen and (max-width:768px){
  .menu-toggle{display:grid;place-items:center;flex:none;width:40px;height:40px;margin-right:8px;font-size:20px;background:#fff;border:1px solid #dce4df;border-radius:9px;color:#174f3d;cursor:pointer}
  .mobile-scrim{display:block;position:fixed;inset:0;border:0;background:rgba(15,23,42,.45);z-index:90}
  .sidebar{position:fixed!important;top:0;bottom:0;left:0;width:260px!important;min-width:0!important;height:100dvh!important;padding-left:14px!important;padding-right:14px!important;z-index:100!important;transform:translateX(-105%)!important;visibility:hidden;transition:transform .2s ease,visibility .2s}
  .sidebar.open{transform:translateX(0)!important;visibility:visible}
  .topbar .breadcrumbs{flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
  .topbar .breadcrumbs span,.topbar .global-search{display:none}
  .table-wrap,.purchase-order-lines{overflow-x:auto;max-width:100%;-webkit-overflow-scrolling:touch}
  .po-edit-table{min-width:640px}
  .modal-backdrop{padding:8px!important}
  .modal{width:100%!important;max-width:100%!important;max-height:94dvh;overflow:auto}
  .modal .form-grid{grid-template-columns:minmax(0,1fr)!important}
  .modal .form-grid>*{grid-column:1/-1!important;min-width:0}
  .modal input,.modal select,.modal textarea{font-size:16px!important}
}
@media(max-width:900px){[data-page="receipts"] .data-table.doc-table{min-width:900px}}
.purchase-report-panel{padding:14px}
.monthly-table.purchase-table{width:100%;min-width:0;table-layout:fixed}
.monthly-table.purchase-table th,.monthly-table.purchase-table td{padding:6px 4px;font-size:12px;line-height:1.4;white-space:normal;overflow-wrap:anywhere;vertical-align:top}
.monthly-table.purchase-table th{font-size:11.5px;text-align:center;vertical-align:middle;overflow-wrap:break-word}
.monthly-table.purchase-table td.num{white-space:nowrap;overflow-wrap:normal}
@media(max-width:900px){.monthly-table.purchase-table{min-width:1000px}}
@media print{.monthly-table.purchase-table{min-width:0}.monthly-table.purchase-table th,.monthly-table.purchase-table td{font-size:8px;padding:3px 2px}}
    .audit-note{white-space:normal;max-width:300px;margin-top:4px;padding:4px 8px;border-radius:8px;background:#fff4e5;border:1px solid #f3d9a8;color:#7a4e00;font-size:12.5px;line-height:1.4;display:block}
    .audit-note small{color:#9a7a3a}
    .audit-add{margin-top:4px;border:1px dashed #d8b46a!important;background:#fffaf0!important;color:#8a5a00!important;border-radius:8px;padding:3px 8px!important;font-size:12.5px;cursor:pointer;display:inline-flex;align-items:center;gap:4px}
    /* ปรับตารางในหน้าพิมพ์ (DocumentModal / print-sheet) ให้ข้อความพอดี อ่านได้ */
    .print-sheet table.data-table{width:100%!important;table-layout:auto!important}
    .print-sheet table.data-table th,.print-sheet table.data-table td{
      white-space:normal!important;
      word-break:break-word!important;
      overflow-wrap:anywhere!important;
      vertical-align:top!important;
    }
    .print-sheet table.data-table td:nth-child(2){min-width:220px!important}
    .print-sheet table.data-table th{font-size:14px!important;padding:8px 10px!important}
    .print-sheet table.data-table td{font-size:14px!important;padding:7px 10px!important}
     

      /* ===== ใบเบิก: ขยายฟอนต์ช่องรายการพัสดุ + จำนวน ===== */
      .issue-line-table .searchable-select input[type="text"] {
        font-size: 16px !important;
        height: 42px;
        padding: 8px 36px 8px 12px;
        box-sizing: border-box;
      }
      .issue-line-table .searchable-select input[type="text"]::placeholder {
        font-size: 16px;
      }
      .issue-line-table .searchable-select-icon svg {
        width: 18px;
        height: 18px;
      }
      /* รายการในดรอปดาวน์ (ทับค่า fontSize:13 ที่เขียนไว้ในโค้ด) */
      .issue-line-table .searchable-select-options button,
      .issue-line-table .searchable-select-empty {
        font-size: 16px !important;
        padding: 10px 12px !important;
      }

      /* ช่องจำนวน */
      .issue-line-table input[type="number"] {
        font-size: 16px !important;
        font-weight: 600;
        height: 42px;
        box-sizing: border-box;
      }

          /* ===== ใบเบิก: ปรับสีตัวอักษร ===== */

    /* 1) ชื่อหัวข้อแต่ละช่อง (เลขที่ใบเบิก, ปีงบประมาณ, หน่วยงานผู้เบิก ...) */
    .issue-form-grid label{
      color:#1e3a2f!important;
      font-weight:600;
    }

    /* 2) ข้อความที่พิมพ์หรือเลือกในช่องกรอก */
    .issue-form-grid input,
    .issue-form-grid select,
    .issue-form-grid textarea{
      color:#1d4ed8!important;
    }

    /* 3) ข้อความจาง ๆ ในช่องว่าง (placeholder) */
    .issue-form-grid input::placeholder,
    .issue-form-grid textarea::placeholder,
    .issue-line-table input::placeholder{
      color:#9aa5a0!important;
    }

    /* 4) หัวตารางรายการเบิก (#, รายการพัสดุ, หน่วยนับ, จำนวน, คำสั่ง) */
    .issue-line-table th{
      color:#14532d!important;
      font-weight:700;
    }

    /* 5) ข้อมูลในตาราง (เลขลำดับ, หน่วยนับ) */
    .issue-line-table td{
      color:#1f2937!important;
    }

    /* 6) ช่องพิมพ์รหัส/ชื่อพัสดุ และช่องจำนวน */
    .issue-line-table td:nth-child(2) input{color:#1d4ed8!important}
    .issue-line-table td:nth-child(4) input[type="number"]{color:#1d4ed8!important}


    /* 7) ปุ่ม "ลบ" */
    .issue-line-table td:last-child button{
      color:#dc2626!important;
    }

        /* ===== ใบเบิก: ขยายคอลัมน์รายการพัสดุ ===== */
    .issue-line-table{
      table-layout:fixed;
      width:100%;
    }
    /* # */
    .issue-line-table th:nth-child(1),
    .issue-line-table td:nth-child(1){width:44px!important}
    /* รายการพัสดุ: ไม่กำหนดความกว้าง ให้ใช้พื้นที่ที่เหลือทั้งหมด */
    .issue-line-table th:nth-child(2),
    .issue-line-table td:nth-child(2){width:auto!important}
    /* หน่วยนับ */
    .issue-line-table th:nth-child(3),
    .issue-line-table td:nth-child(3){width:120px!important;text-align:center}
    /* จำนวน */
    .issue-line-table th:nth-child(4),
    .issue-line-table td:nth-child(4){width:120px!important}
    /* คำสั่ง */
    .issue-line-table th:nth-child(5),
    .issue-line-table td:nth-child(5){width:64px!important;text-align:center}

    /* ให้ช่องค้นหาเต็มความกว้างคอลัมน์ */
    .issue-line-table td:nth-child(2) input{width:100%!important}

    /* ชื่อพัสดุยาว ๆ ในดรอปดาวน์ให้ขึ้นบรรทัดใหม่แทนการถูกตัด */
    .issue-line-table .searchable-select-options button,
    .issue-line-table .searchable-select-options li{
      white-space:normal!important;
      line-height:1.45;
      text-align:left;
    }

        /* ===== หน้ายอดคงคลัง: จัดความกว้างคอลัมน์ ===== */
    .stock-list-table{table-layout:fixed;width:100%}

.stock-list-table{table-layout:fixed;width:100%}
.stock-list-table th:nth-child(1),.stock-list-table td:nth-child(1){width:auto}
.stock-list-table th:nth-child(2),.stock-list-table td:nth-child(2){width:110px}
.stock-list-table th:nth-child(3),.stock-list-table td:nth-child(3){width:80px}
.stock-list-table th:nth-child(4),.stock-list-table td:nth-child(4){width:95px}
.stock-list-table th:nth-child(5),.stock-list-table td:nth-child(5){width:100px}
.stock-list-table th:nth-child(6),.stock-list-table td:nth-child(6){width:115px}
.stock-list-table th:nth-child(2),.stock-list-table td:nth-child(2),
.stock-list-table th:nth-child(4),.stock-list-table td:nth-child(4),
.stock-list-table th:nth-child(5),.stock-list-table td:nth-child(5){text-align:right}
    

    /* กันข้อความทุกช่องล้นไปทับช่องข้าง ๆ */
    .stock-list-table td{overflow:hidden;vertical-align:middle}
    .stock-type-filter{display:inline-flex;align-items:center;gap:10px;white-space:nowrap;font-size:17px!important;font-weight:700;color:#0f4c3d}
    .stock-type-filter select{padding:8px 14px;border:1px solid #d8e9e2;border-radius:8px;background:#fff;font-family:inherit;font-size:17px!important;font-weight:600;min-width:130px}

    /* มือถือ: ให้เห็น รายการพัสดุ + คงเหลือ ในจอเดียว คอลัมน์อื่นปัดดูได้ */
    @media screen and (max-width:768px){
      .stock-list-table{width:560px!important;min-width:560px!important}
      .stock-list-table th,.stock-list-table td{padding:8px 6px!important;font-size:13px!important}
      .stock-list-table th:nth-child(1),.stock-list-table td:nth-child(1){width:160px!important;min-width:0!important;white-space:normal!important;overflow-wrap:anywhere}
      .stock-list-table th:nth-child(2),.stock-list-table td:nth-child(2){width:90px!important}
      .stock-list-table th:nth-child(3),.stock-list-table td:nth-child(3){width:60px!important}
      .stock-list-table th:nth-child(4),.stock-list-table td:nth-child(4){width:60px!important}
      .stock-list-table th:nth-child(5),.stock-list-table td:nth-child(5){width:90px!important}
      .stock-list-table th:nth-child(6),.stock-list-table td:nth-child(6){width:100px!important}
    }

    .app-shell { display: flex; min-height: 100vh; width: 100%; }
    .sidebar { width: 260px; min-width: 260px; background: #134b3d; color: #fff; display: flex; flex-direction: column; position: sticky; top: 0; height: 100vh; overflow-y: auto; z-index: 100; }
    .main-area { flex: 1; display: flex; flex-direction: column; min-width: 0; margin-left: 0 !important; padding-left: 0 !important; width: auto !important; background: #f4f7f5; }
    .topbar { display: flex; align-items: center; justify-content: space-between; padding: 14px 24px; background: #fff; border-bottom: 1px solid #e2e8e4; position: sticky; top: 0; z-index: 50; }
    .page-content { padding: 24px; flex: 1; }
    .sidebar-bottom { margin-top: auto; padding: 16px; border-top: 1px solid rgba(255,255,255,0.1); }
    .profile-row { display: flex; align-items: center; gap: 10px; width: 100%; background: rgba(255,255,255,0.06); border: 0; border-radius: 10px; padding: 10px; color: #fff; cursor: pointer; text-align: left; }
    .profile-row:hover { background: rgba(255,255,255,0.12); }
    .avatar { width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; font-weight: 700; background: #e0a115; color: #fff; }
    .profile-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .profile-copy strong { font-size: 13.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .profile-copy span { font-size: 11.5px; opacity: 0.8; }
    .auth-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.5);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 9999;
      padding: 16px;
    }
    .auth-card {
      background: #fff;
      border-radius: 16px;
      padding: 28px;
      width: 100%;
      max-width: 440px;
      box-shadow: 0 20px 40px rgba(0, 0, 0, 0.2);
      position: relative;
    }
    .auth-close {
      position: absolute;
      top: 16px;
      right: 16px;
      border: 0;
      background: #f1f5f9;
      width: 32px;
      height: 32px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      cursor: pointer;
      color: #64748b;
    }
    .auth-close:hover {
      background: #e2e8f0;
      color: #0f172a;
    }
    .auth-tabs {
      display: flex;
      gap: 8px;
      background: #f1f5f9;
      padding: 4px;
      border-radius: 10px;
      margin-bottom: 20px;
    }
    .auth-tabs button {
      flex: 1;
      border: 0;
      background: transparent;
      padding: 8px;
      border-radius: 8px;
      cursor: pointer;
      font-weight: 600;
      color: #64748b;
    }
    .auth-tabs button.active {
      background: #fff;
      color: #0f172a;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
    }
    .auth-form {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .auth-form label {
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 13.5px;
      font-weight: 600;
      color: #334155;
    }
    .auth-form input, .auth-form select {
      padding: 10px 12px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      font: inherit;
      color: #0f172a;
      outline: none;
    }
    .auth-form input:focus, .auth-form select:focus {
      border-color: #134b3d;
      box-shadow: 0 0 0 3px rgba(19, 75, 61, 0.12);
    }
    .auth-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
    }
    .auth-muted {
      font-size: 12.5px;
      color: #64748b;
      margin: 2px 0;
    }
    .auth-error {
      background: #fee2e2;
      color: #b91c1c;
      padding: 10px 12px;
      border-radius: 8px;
      font-size: 13px;
    }
    .auth-submit {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      width: 100%;
      padding: 11px;
      border: 0;
      border-radius: 8px;
      background: #134b3d;
      color: #fff;
      font-weight: 650;
      cursor: pointer;
      margin-top: 6px;
    }
    .auth-submit:hover {
      background: #0f3d31;
    }

          /* ===== ฟอร์มสร้างใบสั่งซื้อ: ข้อความในช่องกรอก ===== */
      .purchase-order-form-grid input,
      .purchase-order-form-grid select,
      .purchase-order-form-grid textarea,
      .purchase-order-form-grid input[readonly],
      .purchase-order-form-grid input[type="date"],
      .purchase-order-form-grid input[type="number"] {
        color: #003f8f !important;
        -webkit-text-fill-color: #003f8f;
        background-color: #ffffff !important;
        font-size: 16px !important;
        font-weight: 700;
      }

      /* placeholder ให้ยังดูเป็นข้อความตัวอย่าง (ไม่หนา/สีอ่อน) */
      .purchase-order-form-grid input::placeholder,
      .purchase-order-form-grid textarea::placeholder {
        color: #8a9bb3 !important;
        -webkit-text-fill-color: #8a9bb3;
        font-weight: 400;
        opacity: 1;
      }

      /* ส่วนวันที่ (วัน/เดือน/ปี) ใน Chrome/Edge */
      .purchase-order-form-grid input[type="date"]::-webkit-datetime-edit,
      .purchase-order-form-grid input[type="date"]::-webkit-datetime-edit-fields-wrapper {
        color: #003f8f;
        -webkit-text-fill-color: #003f8f;
        font-weight: 700;
      }

      /* กันพื้นเหลืองตอน browser autofill */
      .purchase-order-form-grid input:-webkit-autofill,
      .purchase-order-form-grid input:-webkit-autofill:hover,
      .purchase-order-form-grid input:-webkit-autofill:focus {
        -webkit-text-fill-color: #003f8f;
        -webkit-box-shadow: 0 0 0 1000px #ffffff inset !important;
        box-shadow: 0 0 0 1000px #ffffff inset !important;
      }
            .purchase-order-form-grid input[readonly] {
      background-color: #f3f6fa !important;
      cursor: not-allowed;
}


    `}</style>
       
          
    
    
    
    {menuOpen && <button type="button" className="mobile-scrim scrim" aria-label="ปิดเมนู" onClick={() => setMenuOpen(false)}/>}
    <aside className={`sidebar ${menuOpen ? 'open sidebar-open' : ''}`}><div className="brand-row"><div className="brand-mark"><FlaskConical size={20}/></div><div className="brand-copy"><strong>LAB<span>STOCK</span></strong><small>SUPPLY & INVENTORY</small></div></div><div className="org-select"><div className="org-emblem">ศ</div><div><strong>ระบบจัดซื้อและคลังพัสดุ</strong><small>Supabase · เชื่อมข้อมูลจริง</small></div></div><nav className="side-nav">{groupNames.map((group) => <div className="nav-section" key={group}><span className="nav-heading">{group}</span>{nav.filter((item) => item.group === group && canAccess(item.key)
).map((item) => <button className={`nav-item ${activePage === item.key ? 'active' : ''}`} key={item.key} onClick={() => go(item.key)}><item.icon size={17}/><span>{item.label}</span></button>)}</div>)}</nav><div className="sidebar-bottom"><button className="profile-row" onClick={() => auth?.isLoggedIn ? void auth.signOut() : auth?.openLogin()}><div className="avatar avatar-dark">{auth?.isLoggedIn ? auth.userEmail.slice(0,1).toUpperCase() : 'ผ'}</div><div className="profile-copy"><strong>{auth?.isLoggedIn ? auth.userEmail : 'ผู้เยี่ยมชม'}</strong><span>{auth?.isLoggedIn ? `${isAdmin ? 'Admin' : 'User'} · ออกจากระบบ` : 'เข้าสู่ระบบเพื่อทำรายการ'}</span>
</div>{auth?.isLoggedIn ? <LogOut size={16}/> : <LogIn size={16}/>}</button></div></aside>
    <main className="main-area"><header className="topbar"><button type="button" className="menu-toggle mobile-menu-button" aria-label="เปิดเมนู" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>☰</button><div className="breadcrumbs"><span>ระบบจัดซื้อและคลัง</span><span> / </span><strong>{auth?.isLoggedIn ? labelFor(activePage) : 'เข้าสู่ระบบ'}</strong></div><div className="top-actions"><label className="global-search"><Search size={16}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหารายการ..."/></label><button className="button button-outline small-button" onClick={() => auth?.isLoggedIn ? void auth.signOut() : auth?.openLogin()}>{auth?.isLoggedIn ? <LogOut size={14}/> : <LogIn size={14}/>} {auth?.isLoggedIn ? 'ออกจากระบบ' : 'เข้าสู่ระบบ'}</button></div></header>
      <div className="page-content">{!auth?.isLoggedIn ? <article className="card data-card" style={{textAlign:'center',padding:40}}><h2>กรุณาเข้าสู่ระบบ</h2><p>เข้าสู่ระบบเพื่อใช้งานระบบจัดซื้อและคลังพัสดุ</p><button className="button button-primary" onClick={() => auth?.openLogin()}><LogIn size={16}/>เข้าสู่ระบบ</button></article> : <><div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-dot"/> คลังพัสดุ / {labelFor(activePage)}</div><h1>{titles[activePage]}</h1><p>ข้อมูลจาก Supabase · การรับเข้าและเบิกจ่ายบันทึกยอดคลังเป็นธุรกรรมเดียวกัน</p></div><div className="heading-actions">{activePage === 'supplies' && <button className="button button-primary" onClick={() => openCreate('supplies')}><Plus size={16}/>เพิ่มรายการ</button>}{activePage === 'vendors' && <button className="button button-primary" onClick={() => openCreate('vendors')}><Plus size={16}/>เพิ่มผู้ขาย</button>}{activePage === 'departments' && <button className="button button-primary" onClick={() => openCreate('departments')}><Plus size={16}/>เพิ่มหน่วยงาน</button>}{activePage === 'staff' && <button className="button button-primary" onClick={() => openCreate('staff')}><Plus size={16}/>เพิ่มเจ้าหน้าที่</button>}{activePage === 'orders' && <button className="button button-primary" onClick={() => openCreate('orders')}><Plus size={16}/>สร้างใบสั่งซื้อ</button>}{activePage === 'receipts' && <button className="button button-primary" onClick={() => openCreate('receipts')}><Plus size={16}/>บันทึกรับเข้า</button>}{activePage === 'issues' && <button className="button button-primary" style={{background:'#1d4ed8',borderColor:'#1d4ed8',color:'#fff'}} onClick={() => openCreate('issues')}><Plus size={16}/>สร้างใบเบิก</button>}{activePage === 'stock' && isAdmin && <button
 className="button button-primary" onClick={() => openCreate('opening')}><Plus size={16}/>บันทึกยอดยกมา</button>}<button className="button button-outline small-button" onClick={() => window.print()}><Printer size={15}/>พิมพ์ / PDF</button></div></div>
      <div className={`connection-banner ${loading ? 'checking' : schemaReady || !auth?.isLoggedIn ? 'ready' : 'permission'}`}><div className="connection-symbol">{loading ? <Activity size={16}/> : schemaReady || !auth?.isLoggedIn ? <Check size={16}/> : <AlertTriangle size={16}/>}</div><div className="connection-copy"><strong>{loading ? 'กำลังโหลดข้อมูล' : schemaReady ? 'เชื่อมต่อระบบจัดซื้อและคลังแล้ว' : auth?.isLoggedIn ? 'ต้องติดตั้ง schema ระบบงานก่อน' : 'ข้อมูลคลังสาธารณะ'}</strong><span>{message}</span></div><button onClick={() => void refresh()}>รีเฟรช</button></div>
      {!schemaReady && auth?.isLoggedIn && <div className="notice" style={{background:'#fff7e8',border:'1px solid #f1d5a5',borderRadius:10,padding:12,margin:'12px 0',fontSize:13}}><AlertTriangle size={15}/> เปิดไฟล์ <code>LEGACY_SCHEMA_SETUP.sql</code> (ตรวจสอบก่อน) แล้วรันใน Supabase → SQL Editor เพื่อเปิดสิทธิ์อ่านและติดตั้ง RPC บนตารางเดิมก่อนใช้ปุ่มบันทึก</div>}
      {activePage === 'users' && isAdmin && <UsersAdminPage />}

      {activePage === 'overview' && <Overview data={data as unknown as Record<string, Row[]>} stock={publicStock} loading={loading} go={go}/>}
      {activePage === 'stock' && <StockPage rows={filteredStock} items={data.app_items ?? []} receipts={data.app_receipts ?? []} receiptLines={data.app_receipt_lines ?? []} authenticated={isAdmin} onOpening={() => openCreate('opening')} />}
      {activePage === 'supplies' && <MasterPage page="supplies" rows={filteredRows('app_items').map((row)=>({...row,purchase_price:purchasePriceOf(row.id)}))} onPrint={() => window.print()} onEdit={(row)=>setEditingRecord({page:'supplies',row})} onDelete={(row)=>void deleteRecord('supplies',row)} busy={busy}/>}
      {activePage === 'vendors' && <MasterPage page="vendors" rows={filteredRows('app_vendors')} onPrint={() => window.print()} onEdit={(row)=>setEditingRecord({page:'vendors',row})} onDelete={(row)=>void deleteRecord('vendors',row)} busy={busy}/>}
      {activePage === 'departments' && <MasterPage page="departments" rows={filteredRows('app_departments')} onPrint={() => window.print()} onEdit={(row)=>setEditingRecord({page:'departments',row})} onDelete={(row)=>void deleteRecord('departments',row)} busy={busy}/>}
      {activePage === 'staff' && <MasterPage page="staff" rows={filteredRows('app_staff')} onPrint={() => window.print()} onEdit={(row)=>setEditingRecord({page:'staff',row})} onDelete={(row)=>void deleteRecord('staff',row)} busy={busy}/>}
      {activePage === 'orders' && <DocumentTable page="orders" rows={filteredRows('app_purchase_orders').map((row)=>({...row,net_total:purchaseLines.filter((l)=>String(l.purchase_order_id)===String(row.id)).reduce((sum,l)=>sum+Number(l.pack_qty??l.quantity??0)*Number(l.unit_price??0),0)}))} onOpen={(row) => setPrintDoc({kind:'po',row})} onPrintOrder={(row) => printPurchaseOrderSlip(row, purchaseLines, items, data.app_vendors ?? [])} onPrintPurchase={(row) => setPurchasePrint(row)} onPrintBundle={(row) => setBundlePrint(row)} onPrintBundleV2={(row) => setBundlePrintV2Row(row)} onPrint={() => window.print()} onEdit={(row)=>setEditingRecord({page:'orders',row})} onDelete={(row)=>void deleteRecord('orders',row)} auditLogs={data.app_audit_logs ?? []} onAuditNote={(row)=>setNoteTarget({page:'orders',row})}/>}
      {activePage === 'receipts' && <DocumentTable page="receipts" rows={filteredRows('app_receipts')} onOpen={(row) => setPrintDoc({kind:'receipt',row})} onPrintReceipt={(row) => setReceiptPrintRow(row)} onPrintRentalReceipt={(row) => setRentalPrintRow(row)} onPrint={() => window.print()} onEdit={(row)=>setEditingRecord({page:'receipts',row})} onDelete={(row)=>void deleteRecord('receipts',row)} auditLogs={data.app_audit_logs ?? []} onAuditNote={(row)=>setNoteTarget({page:'receipts',row})}/>}
      {activePage === 'issues' && <DocumentTable page="issues" rows={filteredRows('app_issues')} onOpen={(row) => setPrintDoc({kind:'issue',row})} onPrint={() => window.print()} onIssueAction={issueAction} onIssueStatusAction={(action, row) => setIssueConfirmTarget({ action, row })} onEdit={(row)=>setEditingRecord({page:'issues',row})} onDelete={(row)=>void deleteRecord('issues',row)} auditLogs={data.app_audit_logs ?? []} onAuditNote={(row)=>setNoteTarget({page:'issues',row})} busy={busy}/>}
      {['supplies','vendors','departments','staff','orders','receipts','issues'].includes(activePage) && <AuditHistoryPanel entity={activePage} logs={data.app_audit_logs ?? []} ready={auditReady}/>}
      {activePage === 'stockcard' && <StockCardView movements={data.app_stock_movements ?? []} items={items} receipts={data.app_receipts ?? []} issues={data.app_issues ?? []} uoms={data.app_uoms ?? []} auditLogs={data.app_audit_logs ?? []} />}
      {activePage === 'purchase-plan' && <PurchasePlanView />}
      {activePage === 'monthly' && <MonthlyReport data={data as unknown as Record<string, Row[]>} />}
      {activePage === 'purchase-report' && <PurchaseReport orders={filteredRows('app_purchase_orders')} vendors={data.app_vendors ?? []} items={items} groups={data.app_item_groups ?? []} lines={purchaseLines} receipts={data.app_receipts ?? []}/>}
      {activePage === 'plan-compare' && <PlanCompareView receipts={data.app_receipts ?? []} receiptLines={data.app_receipt_lines ?? []} poLines={data.app_purchase_order_lines ?? []} items={data.app_items ?? []} />}
      {activePage === 'issue-report' && <IssueReport issues={data.app_issues ?? []} issueLines={data.app_issue_lines ?? []} movements={data.app_stock_movements ?? []} items={items} departments={data.app_departments ?? []} lots={data.app_lots ?? []}/>}
      </>}</div><footer className="app-footer"><span>LABSTOCK · ระบบจัดซื้อและคลังพัสดุ</span><span>บัญชีและสิทธิ์ควบคุมโดย Supabase</span></footer>
    </main>
    {modal && <EntryModal kind={modal} items={items} vendors={data.app_vendors ?? []} departments={data.app_departments ?? []} staff={data.app_staff ?? []} groups={data.app_item_groups ?? []} uoms={data.app_uoms ?? []} warehouses={data.app_warehouses ?? []} orders={data.app_purchase_orders ?? []} purchaseOrderLines={data.app_purchase_order_lines ?? []} issues={data.app_issues ?? []} onClose={() => setModal(null)} onSubmit={save} busy={busy}/>}
    {printDoc && <DocumentModal kind={printDoc.kind} row={printDoc.row} items={items} lines={printDoc.kind === 'po' ? purchaseLines : printDoc.kind === 'issue' ? issueLines : receiptLines} onClose={() => setPrintDoc(null)} onPurchasePrint={printDoc.kind === 'po' ? () => { setPurchasePrint(printDoc.row); setPrintDoc(null); } : undefined} onBundlePrint={printDoc.kind === 'po' ? () => { setBundlePrint(printDoc.row); setPrintDoc(null); } : undefined} onBundlePrintV2={printDoc.kind === 'po' ? () => { setBundlePrintV2Row(printDoc.row); setPrintDoc(null); } : undefined} onReceiptPrint={printDoc.kind === 'receipt' ? () => { setReceiptPrintRow(printDoc.row); setPrintDoc(null); } : undefined}/>}
    {purchasePrint && <PurchasePrintModal row={purchasePrint} lines={purchaseLines} items={items} vendors={data.app_vendors ?? []} staff={data.app_staff ?? []} onClose={() => setPurchasePrint(null)}/>}
    {bundlePrint && <PurchaseBundlePrint row={bundlePrint} lines={purchaseLines} items={items} vendors={data.app_vendors ?? []} staff={data.app_staff ?? []} onClose={() => setBundlePrint(null)}/>}
    {bundlePrintV2Row && <PurchaseBundlePrintV2 row={bundlePrintV2Row} lines={purchaseLines} items={items} vendors={data.app_vendors ?? []} staff={data.app_staff ?? []} onClose={() => setBundlePrintV2Row(null)}/>}
    {receiptPrintRow && <ReceiptPrint row={receiptPrintRow} receiptLines={receiptLines} orders={data.app_purchase_orders ?? []} poLines={purchaseLines} items={items} vendors={data.app_vendors ?? []} staff={data.app_staff ?? []} onClose={() => setReceiptPrintRow(null)}/>}
    {rentalPrintRow && (
     <RentalReceiptPrint
    row={rentalPrintRow}
    receiptLines={receiptLines}
    orders={data.app_purchase_orders ?? []}
    poLines={purchaseLines}
    items={items}
    vendors={data.app_vendors ?? []}
    staff={data.app_staff ?? []}
    onClose={() => setRentalPrintRow(null)}
  />
)}    
    {deleteTarget && <ReasonDialog title="ลบรายการ" subtitle={`${labelFor(deleteTarget.page)} · ${recordLabel(deleteTarget.row)}`} hint="รายการจะถูกซ่อนจากระบบและเก็บประวัติไว้ · ต้องระบุเหตุผลทุกครั้ง" confirmLabel="ยืนยันลบ" danger busy={busy} onConfirm={(reason)=>void performDelete(reason)} onClose={()=>setDeleteTarget(null)}/>}
    {noteTarget && <ReasonDialog title={String(noteTarget.row.status).toUpperCase()==='REVERSED'?'เหตุผลที่กลับรายการ':'เหตุผลที่ยกเลิก'} subtitle={`${labelFor(noteTarget.page)} · ${recordLabel(noteTarget.row)}`} hint="ความเห็นนี้จะแสดงใต้สถานะของเอกสารและในประวัติการลบ/ยกเลิก" confirmLabel="บันทึกเหตุผล" busy={busy} onConfirm={(reason)=>void saveAuditNote(reason)} onClose={()=>setNoteTarget(null)}/>}
    {issueConfirmTarget && <ReasonDialog title={issueConfirmTarget.action === 'unapprove' ? 'ย้อนใบเบิกกลับเป็นฉบับร่าง' : issueConfirmTarget.action === 'cancel' ? 'ยกเลิกใบเบิกจ่าย' : 'กลับรายการใบเบิกจ่าย (คืนยอดคลัง)'} subtitle={'ใบเบิกจ่าย · ' + recordLabel(issueConfirmTarget.row)} hint={issueConfirmTarget.action === 'unapprove' ? 'สถานะจะกลับเป็น DRAFT เพื่อแก้ไขหรือลบได้ (ยอดคลังยังไม่เปลี่ยนแปลง)' : issueConfirmTarget.action === 'cancel' ? 'ใบเบิกจะเปลี่ยนเป็นสถานะยกเลิก และไม่สามารถจ่ายของได้อีก' : 'ระบบจะคืนยอดคงคลัง คืนยอด Lot และบันทึกรายการกลับรายการใน Stock Card โดยอัตโนมัติ'} confirmLabel={issueConfirmTarget.action === 'unapprove' ? 'ยืนยันย้อนเป็นร่าง' : issueConfirmTarget.action === 'cancel' ? 'ยืนยันยกเลิก' : 'ยืนยันกลับรายการ'} danger={issueConfirmTarget.action !== 'unapprove'} busy={busy} onConfirm={(reason) => void performIssueStatusChange(reason)} onClose={() => setIssueConfirmTarget(null)}/>}
    {editingRecord && <EditRecordModal record={editingRecord} items={items} purchaseOrderLines={purchaseLines} receiptLines={receiptLines} issueLines={issueLines} groups={data.app_item_groups ?? []} vendors={data.app_vendors ?? []} departments={data.app_departments ?? []} staff={data.app_staff ?? []} warehouses={data.app_warehouses ?? []} uoms={data.app_uoms ?? []} onClose={() => setEditingRecord(null)} onSubmit={saveEdit} busy={busy}/>}
  </div>;
}

function Overview({ data, stock, loading, go }: { data: Record<string, Row[]>; stock: Row[]; loading: boolean; go: (page: Page) => void }) {
  const cards = [{ label: 'รายการพัสดุ', value: data.app_items?.length ?? 0, icon: Package }, { label: 'ใบสั่งซื้อ', value: data.app_purchase_orders?.length ?? 0, icon: ShoppingCart }, { label: 'ใบรับเข้า', value: data.app_receipts?.length ?? 0, icon: ArrowDownToLine }, { label: 'ใบเบิกจ่าย', value: data.app_issues?.length ?? 0, icon: ArrowDownLeft }];
  return <><section className="metric-grid">{cards.map(({label,value,icon:Icon}) => <article className="metric-card" key={label}><div className="metric-top"><span>{label}</span><span className="metric-icon green"><Icon size={18}/></span></div><div className="metric-value">{loading ? '…' : value.toLocaleString('th-TH')}</div><div className="metric-foot"><span/>ข้อมูลจากฐานข้อมูล</div></article>)}</section><section className="dashboard-grid lower-row"><article className="card data-card"><div className="card-heading"><div><div className="section-kicker">คงคลัง</div><h2>รายการที่มีข้อมูลพร้อมใช้งาน</h2><p>แสดงรหัส รายการ และจำนวนคงเหลือ</p></div><button className="button button-tiny" onClick={() => go('stock')}>ดูทั้งหมด</button></div><div className="table-wrap"><table className="data-table"><thead><tr><th>รหัส</th><th>รายการ</th><th>คงเหลือ</th><th>หน่วย</th></tr></thead><tbody>{stock.slice(0,6).map((row,i)=><tr key={`${row.item_code}-${i}`}><td>{row.item_code}</td><td>{row.item_name}</td><td>{Number(row.on_hand_qty??row.available_qty??0).toLocaleString('th-TH')}</td><td>{row.unit??'—'}</td></tr>)}{stock.length===0&&<tr><td colSpan={4} className="empty-row">ยังไม่มีข้อมูลคลังที่อ่านได้</td></tr>}</tbody></table></div></article><article className="card alerts-card"><div className="card-heading"><div><div className="section-kicker">ทางลัด</div><h2>ทำรายการ</h2><p>เอกสารและข้อมูลพื้นฐาน</p></div></div><div className="simple-actions" style={{display:'grid'}}>{[['orders','สร้างใบสั่งซื้อ'],['receipts','บันทึกรับเข้า'],['issues','สร้างใบเบิก'],['stockcard','ดู Stock Card']].map(([key,label])=><button className="action-btn" key={key} onClick={()=>go(key as Page)}>{label} →</button>)}</div></article></section></>;
}

type StockSortKey = 'name' | 'qty';
const stockName = (r: Row) => String(r.item_name ?? r.item_code ?? '');
const stockOnHand = (r: Row) => Number(r.on_hand_qty ?? r.available_qty ?? 0);


function StockPage({ rows: allRows, items, receipts, receiptLines, authenticated, onOpening }: { rows: Row[]; items: Row[]; receipts: Row[]; receiptLines: Row[]; authenticated: boolean; onOpening: () => void }) {
  const [typeFilter, setTypeFilter] = useState('');
  const [search, setSearch] = useState('');

  // ประเภทรับของแต่ละรายการ (จากใบรับเข้าที่ลงคลังแล้ว) อ้างได้ทั้งรหัส ชื่อ และ id
  const typesByKey = useMemo(() => {
    const receiptById = new Map(receipts.map((r) => [String(r.id), r]));
    const byItemId = new Map<string, Set<string>>();
    receiptLines.forEach((l) => {
      const rec = receiptById.get(String(l.receipt_id));
      if (!rec || !isPosted(rec)) return;
      const k = String(l.item_id);
      if (!byItemId.has(k)) byItemId.set(k, new Set());
      byItemId.get(k)!.add(receiptTypeOf(rec.receipt_type));
    });
    const map = new Map<string, Set<string>>(byItemId);
    items.forEach((item) => {
      const types = byItemId.get(String(item.id));
      if (!types) return;
      [item.code, item.name].forEach((k) => { if (k) map.set(String(k), types); });
    });
    return map;
  }, [items, receipts, receiptLines]);

  // รายการที่ไม่มีใบรับเข้า (เช่น มีแต่ยอดยกมา) นับเป็น "ซื้อ" เหมือนรายงานประจำเดือน
  const canFilterType = receipts.length > 0;
  const rows = useMemo(() => allRows.filter((row) => {
    if (search && !`${row.item_code ?? ''} ${row.item_name ?? ''} ${row.warehouse ?? ''}`.toLowerCase().includes(search)) return false;
    if (!typeFilter || !canFilterType) return true;
    const types = typesByKey.get(String(row.item_code)) ?? typesByKey.get(String(row.item_name));
    return types ? types.has(typeFilter) : typeFilter === 'ซื้อ';
  }), [allRows, search, typeFilter, canFilterType, typesByKey]);

  const [sortKey, setSortKey] = useState<StockSortKey>('name');
  const [sortAsc, setSortAsc] = useState(true);

  const sortedRows = useMemo(() => {
    const list = [...rows];
    list.sort((a, b) => {
      const cmp = sortKey === 'name'
        ? stockName(a).localeCompare(stockName(b), 'th')
        : stockOnHand(a) - stockOnHand(b);
      return sortAsc ? cmp : -cmp;
    });
    return list;
  }, [rows, sortKey, sortAsc]);

  const toggleSort = (key: StockSortKey) => {
    if (key === sortKey) setSortAsc((v) => !v);
    else { setSortKey(key); setSortAsc(key === 'name'); }
  };
  const ariaSort = (key: StockSortKey) =>
    sortKey !== key ? 'none' : sortAsc ? 'ascending' : 'descending';
  const arrow = (key: StockSortKey) =>
    sortKey !== key ? '↕' : sortAsc ? '▲' : '▼';

  const total = rows.reduce((sum,row)=>sum+Number(row.on_hand_qty??row.available_qty??0),0);
  return <><section className="stock-summary"><div><span>ยอดคงเหลือรวม</span><strong>{total.toLocaleString('th-TH')}</strong><small>รวมทุกแถวที่อ่านได้</small></div><div><span>รายการในคลัง</span><strong>{rows.length}</strong><small>ข้อมูลที่ไม่ระบุตัวบุคคล</small></div><div><span>ขอบเขตข้อมูล</span><strong>ไม่รวมต้นทุน</strong><small>ข้อมูลผู้บันทึกไม่เปิดสาธารณะ</small></div><div><span>สิทธิ์</span><strong>{authenticated?'บัญชีล็อกอิน':'สาธารณะ'}</strong><small>ตามนโยบาย Supabase</small></div></section><article className="card data-card"><div className="card-heading"><div><div className="section-kicker">คงคลังปัจจุบัน</div><h2>ยอดแยกตามรายการและคลัง</h2><p>ยอดจาก legacy_public_stock หรือข้อมูลยอดคงคลังเดิม</p></div>{authenticated&&<button className="action-btn action-primary" onClick={onOpening}><Plus size={14}/>ยอดยกมา</button>}</div><div className="table-toolbar"><label className="table-search"><Search size={15}/><input placeholder="ค้นหารหัส ชื่อ หรือคลัง..." value={search} onChange={(e)=>setSearch(e.target.value.toLowerCase())}/></label>{canFilterType&&<label className="stock-type-filter">ประเภทรับ <select value={typeFilter} onChange={(e)=>setTypeFilter(e.target.value)}><option value="">ทั้งหมด</option>{RECEIPT_TYPES.map((t)=><option key={t} value={t}>{t}</option>)}</select></label>}<button className="action-btn" onClick={()=>window.print()}><Printer size={14}/>พิมพ์ / PDF</button></div><div className="table-wrap"><table className="data-table stock-list-table">
  <thead>
    <tr>
      <th aria-sort={ariaSort('name')}>
        <button type="button" className="sort-btn" onClick={() => toggleSort('name')}>
          รายการพัสดุ <span className="sort-icon">{arrow('name')}</span>
        </button>
      </th>
      <th aria-sort={ariaSort('qty')}>
        <button type="button" className="sort-btn" onClick={() => toggleSort('qty')}>
          คงเหลือ <span className="sort-icon">{arrow('qty')}</span>
        </button>
      </th>
      <th>หน่วย</th>
      <th>จอง</th>
      <th>พร้อมจ่าย</th>
      <th>ปรับปรุง</th>
    </tr>
  </thead>
  <tbody>
    {sortedRows.map((row, i) => (
      <tr data-stock-row data-search={`${row.item_code ?? ''} ${row.item_name ?? ''} ${row.warehouse ?? ''}`.toLowerCase()} key={`${row.item_code}-${row.warehouse}-${i}`}>

        <td><strong>{row.item_name ?? row.item_code ?? '—'}</strong></td>
        <td>{stockOnHand(row).toLocaleString('th-TH')}</td>
        <td>{row.unit ?? '—'}</td>
        <td>{Number(row.reserved_qty ?? 0).toLocaleString('th-TH')}</td>
        <td>{Number(row.available_qty ?? row.on_hand_qty ?? 0).toLocaleString('th-TH')}</td>
        <td>{row.updated_at ? new Date(row.updated_at).toLocaleDateString('th-TH') : '—'}</td>
      </tr>
    ))}
    {sortedRows.length === 0 && (
      <tr>
        <td colSpan={6} className="empty-row">ไม่พบข้อมูลคลังที่เปิดเผยได้...</td>
      </tr>
    )}
  </tbody>
</table></div></article></>;
}

function MasterPage({ page, rows, onPrint, onEdit, onDelete, busy=false }: { page: 'supplies'|'vendors'|'departments'|'staff'; rows: Row[]; onPrint: () => void; onEdit:(row:Row)=>void; onDelete:(row:Row)=>void; busy?:boolean }) {
  const [tableQuery, setTableQuery] = useState('');
  const visibleRows = rows.filter((r)=>JSON.stringify(r).toLowerCase().includes(tableQuery.toLowerCase()));
  const keys: Record<typeof page,string[]> = { supplies:['code','name','category','unit','units_per_pack','purchase_price','reference_price'], vendors:['name','contact_name','phone','tax_id'], departments:['code','name','contact_name','phone'], staff:['full_name','job_title','department_name'] };
  const headers: Record<typeof page,string[]> = { supplies:['รหัส','รายการพัสดุ/น้ำยา','หมวดหมู่','หน่วย(pack)','จำนวนชิ้น/pack','ราคาซื้อจริง (/pack)','ราคามาตรฐาน (บาท)'], vendors:['บริษัท','ผู้ติดต่อ','โทรศัพท์','เลขผู้เสียภาษี'], departments:['รหัส','หน่วยงาน','ผู้ประสานงาน','โทรศัพท์'], staff:['ชื่อเจ้าหน้าที่','ตำแหน่ง','หน่วยงาน'] };
  return <article className="card data-card" data-page={page}><div className="card-heading"><div><div className="section-kicker">ข้อมูลพื้นฐาน</div><h2>{titles[page]}</h2><p>ข้อมูลนี้จัดเก็บใน Supabase และใช้กับเอกสารธุรกรรม</p></div><button className="action-btn" onClick={onPrint}><Printer size={14}/>พิมพ์</button></div><div className="table-toolbar supplies-toolbar"><span className="supplies-toolbar-label">ค้นหา:</span><input className="supplies-toolbar-input" placeholder={page==='supplies'?'ค้นหารายการพัสดุ/น้ำยา...':page==='vendors'?'ค้นหาบริษัทผู้ขาย...':page==='departments'?'ค้นหาหน่วยงานเบิก...':'ค้นหาเจ้าหน้าที่...'} value={tableQuery} onChange={(e)=>setTableQuery(e.target.value)}/></div>
<div className="table-wrap"><table className="data-table"><thead><tr>{headers[page].map((x)=><th key={x}>{x}</th>)}<th>สถานะ</th><th>คำสั่ง</th></tr></thead><tbody>{visibleRows.map((row,i)=><tr key={row.id??i}>{keys[page].map((key)=>{const v=row[key];return <td key={key}>{key==='units_per_pack'?String(Number(v||1)):key==='reference_price'||key==='purchase_price'?(v!=null?money(v):'—'):v??'—'}</td>})}<td><span className="status-chip">{row.active===false?'ปิดใช้งาน':'ใช้งาน'}</span></td><td className="row-actions"><button type="button" disabled={busy} onClick={()=>onEdit(row)}><Pencil size={13}/>แก้ไข</button><button type="button" disabled={busy} className="danger-action" onClick={()=>onDelete(row)}><Trash2 size={13}/>ลบ</button></td></tr>)}{visibleRows.length===0&&<tr><td className="empty-row" colSpan={headers[page].length+2}>ยังไม่มีข้อมูลที่ตรงกับคำค้นหา</td></tr>}</tbody></table></div><div className="table-pagination"><span>{visibleRows.length} รายการ</span></div></article>;
}

function DocumentTable({ page, rows, onOpen, onPrintOrder, onPrintPurchase, onPrintBundle, onPrintBundleV2, onPrintReceipt, onPrintRentalReceipt, onPrint, onIssueAction, onIssueStatusAction, onEdit, onDelete, auditLogs, onAuditNote, busy=false }: { auditLogs?:Row[]; onAuditNote?:(row:Row)=>void; page:'orders'|'receipts'|'issues'; rows:Row[]; onOpen:(row:Row)=>void; onPrintOrder?:(row:Row)=>void; onPrintPurchase?:(row:Row)=>void; onPrintBundle?:(row:Row)=>void; onPrintBundleV2?:(row:Row)=>void; onPrintReceipt?:(row:Row)=>void; onPrintRentalReceipt?:(row:Row)=>void; onPrint:()=>void; onEdit:(row:Row)=>void; onDelete:(row:Row)=>void; onIssueAction?:(action:'approve'|'post',id:string)=>void; onIssueStatusAction?:(action:'unapprove'|'cancel'|'reverse',row:Row)=>void; busy?:boolean }){
  const fields: Record<typeof page,{keys:string[];headers:string[]}> = { orders:{keys:['doc_no','vendor_name','ordered_on','net_total','status'],headers:['เลขที่ใบสั่งซื้อ','ผู้ขาย','วันที่','ยอดเงินรวม','สถานะ']}, receipts:{
  keys:['receipt_type_label','period_month','po_doc_no','vendor_name','net_total','received_on','status'],
  headers:['ประเภทการรับ','เดือน','เลขที่ใบสั่งซื้อ','ผู้ขาย/อ้างอิง','ยอดรวม','วันที่รับ','สถานะ']
}

, issues:{keys:['doc_no','period_month','issued_on','department_name','requester_name','net_total','status'],headers:['เลขที่ใบเบิก','เดือน *','วันที่','หน่วยงาน','ผู้ขอเบิก','ยอดสุทธิ','สถานะ']} };
  const statusLabel=(value:string)=>({DRAFT:'ร่าง',APPROVED:'อนุมัติแล้ว',POSTED:'ลงรายการแล้ว',CANCELLED:'ยกเลิก',REVERSED:'กลับรายการ'} as Record<string,string>)[value]??value;
  const [tableQuery, setTableQuery] = useState('');
  const [docSort, setDocSort] = useState<{key:string;dir:'asc'|'desc'}>({key:'doc_no',dir:'desc'});
  const sortableKeys: Record<typeof page,string[]> = { orders:['doc_no','ordered_on'], receipts:['receipt_type_label','period_month','po_doc_no','received_on'], issues:['doc_no'] };
  const sortValue = (r:Row,key:string) => key==='period_month' ? periodKey(r,page==='receipts'?r.received_on:r.issued_on) : String(r[key]??'');
  const toggleSort = (key:string) => setDocSort((prev)=>({key,dir:prev.key===key&&prev.dir==='asc'?'desc':'asc'}));
  const visibleRows = rows.filter((r)=>JSON.stringify(r).toLowerCase().includes(tableQuery.toLowerCase())).sort((a,b)=>{const c=sortValue(a,docSort.key).localeCompare(sortValue(b,docSort.key),'th',{numeric:true})||String(a.doc_no??'').localeCompare(String(b.doc_no??''),'th',{numeric:true});return docSort.dir==='asc'?c:-c;});
  return <article className="card data-card" data-page={page}><div className="card-heading"><div><div className="section-kicker">ทะเบียนเอกสาร</div><h2>{titles[page]}</h2><p>{page==='issues'?'ใบเบิกสร้างเป็นร่าง ไม่ตัดยอดจนกดจ่ายของ':'เลือกพิมพ์เอกสาร หรือบันทึก PDF จากหน้าต่างพิมพ์'}</p></div><button className="action-btn" onClick={onPrint}><Printer size={14}/>พิมพ์รายการ</button></div><div className="table-toolbar supplies-toolbar" style={{marginTop:10,marginBottom:8}}><span className="supplies-toolbar-label">ค้นหา:</span><input className="supplies-toolbar-input" placeholder={`ค้นหา${titles[page]}...`} value={tableQuery} onChange={(e)=>setTableQuery(e.target.value)}/></div><div className="table-wrap"><table className="data-table doc-table">{page==='receipts'&&<colgroup>{[7,8,11,19,10,9,10,26].map((w,i)=><col key={i} style={{width:`${w}%`}}/>)}</colgroup>}<thead><tr>{fields[page].headers.map((h,idx)=>{const k=fields[page].keys[idx];const style=k==='net_total'?{textAlign:'right' as const}:undefined;return sortableKeys[page].includes(k)?<th key={h} style={{...style,cursor:'pointer',userSelect:'none'}} title="คลิกเพื่อสลับการเรียงลำดับ" aria-sort={docSort.key===k?(docSort.dir==='asc'?'ascending':'descending'):'none'} onClick={()=>toggleSort(k)}>{h} {docSort.key===k?(docSort.dir==='asc'?'▲':'▼'):'↕'}</th>:<th key={h} style={style}>{h}</th>;})}<th>คำสั่ง</th></tr></thead><tbody>{visibleRows.map((row,i)=><tr key={row.id??i}>{fields[page].keys.map((key)=>{const isFlex=key==='department_name'||key==='requester_name'||key==='vendor_name';return <td key={key} className={isFlex?'doc-col-flex':'doc-col-fit'} style={key==='net_total'?{textAlign:'right',fontVariantNumeric:'tabular-nums',fontWeight:600}:undefined}>{key==='period_month'?monthText(periodKey(row,page==='receipts'?row.received_on:row.issued_on)):key.endsWith('_on')||key.endsWith('_date')?dateText(row[key]):key==='net_total'?money(row[key]):key==='status'?<>{statusLabel(String(row[key]??''))}<AuditNote logs={auditLogs} entity={page} row={row} onAdd={onAuditNote}/></>:key==='receipt_type_label'?<span className={`rtype rtype-${receiptTypeCode(String(row[key]??''))??'BUY'}`}>{String(row[key]??'—')}</span>:row[key]??'—'}</td>;})}<td className="doc-col-actions"><div className="doc-action-group"><button className="act-open" onClick={()=>onOpen(row)}><FileText size={14}/> {page==='issues'?'เปิด / พิมพ์':'เปิด'}</button>{page==='orders'&&<><button className="act-p1" onClick={()=>onPrintOrder?.(row)}><Printer size={14}/> พิมพ์ใบสั่งซื้อ</button><button className="act-p2" onClick={()=>onPrintPurchase?.(row)}><Printer size={14}/> พิมพ์แบบจัดจ้าง</button><button className="act-p3" onClick={()=>onPrintBundle?.(row)}><Printer size={14}/> พิมพ์ใบจัดซื้อ</button><button className="act-p4" onClick={()=>onPrintBundleV2?.(row)}><Printer size={14}/> พิมพ์ใบจัดซื้อVer2</button></>}{page==='receipts'&&<button onClick={()=>onPrintReceipt?.(row)}><Printer size={14}/> พิมพ์ใบตรวจรับ</button>}{page==='receipts'&&<button onClick={()=>onPrintRentalReceipt?.(row)}><Printer size={14}/> พิมพ์ตรวจรับเช่า</button>}{page==='issues'&&row.status==='DRAFT'&&<button className="act-approve" disabled={busy} onClick={()=>onIssueAction?.('approve',String(row.id))}>อนุมัติ</button>}{page==='issues'&&row.status==='APPROVED'&&<><button className="act-post" disabled={busy} onClick={()=>onIssueAction?.('post',String(row.id))}>จ่ายของ</button><button className="act-unapprove" disabled={busy} onClick={()=>onIssueStatusAction?.('unapprove',row)}>ย้อนเป็นร่าง</button><button disabled={busy} className="act-cancel" onClick={()=>onIssueStatusAction?.('cancel',row)}>ยกเลิก</button></>}{page==='issues'&&row.status==='POSTED'&&<button disabled={busy} className="act-reverse" onClick={()=>onIssueStatusAction?.('reverse',row)}>กลับรายการ</button>}<button disabled={busy||(page==='issues'&&row.status!=='DRAFT')||(page==='orders'&&(row.status!=='DRAFT'||row.has_receipts))} title={page==='issues'&&row.status!=='DRAFT'?'แก้ไขได้เฉพาะฉบับร่าง':page==='orders'&&row.status!=='DRAFT'?'แก้ไขได้เฉพาะฉบับร่าง':page==='orders'&&row.has_receipts?'ใบสั่งซื้อที่มีใบรับเข้าเชื่อมโยงแก้ไขไม่ได้':page==='receipts'?'แก้ไขวันที่รับ เลขที่บิล และหมายเหตุ (รายการสินค้าแก้ไขไม่ได้)':''} className="act-edit" onClick={()=>onEdit(row)}><Pencil size={13}/>แก้ไข</button><button className="danger-action act-delete" disabled={busy||(page==='issues'&&row.status!=='DRAFT')||(page==='orders'&&(row.status!=='DRAFT'||row.has_receipts))||(page==='receipts'&&row.status==='POSTED')} title={page==='orders'&&row.has_receipts?'ใบสั่งซื้อมีใบรับเข้าที่เชื่อมโยงแล้ว':page==='receipts'&&row.status==='POSTED'?'เอกสารรับเข้าที่ลงคลังแล้วลบไม่ได้':page==='issues'&&row.status!=='DRAFT'?'ลบได้เฉพาะฉบับร่าง':''} onClick={()=>onDelete(row)}><Trash2 size={13}/>ลบ</button></div></td></tr>)}{visibleRows.length===0&&<tr><td colSpan={fields[page].headers.length+1} className="empty-row">ยังไม่มีเอกสารที่ตรงกับคำค้นหา</td></tr>}</tbody></table></div><div className="table-pagination"><span>{visibleRows.length} เอกสาร</span></div></article>;
}

/* ---------------- แผนจัดซื้อ ---------------- */
const PLAN_QUARTERS = ['ไตรมาสที่ 1 (ต.ค.-ธ.ค.)', 'ไตรมาสที่ 2 (ม.ค.-มี.ค.)', 'ไตรมาสที่ 3 (เม.ย.-มิ.ย.)', 'ไตรมาสที่ 4 (ก.ค.-ก.ย.)', 'รวมทั้งสิ้น'];
const PLAN_TOTAL = 5; // quarter = 5 คือแถว "รวมทั้งสิ้น"
const baht = (v: unknown) => Number(v || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function PurchasePlanView() {
  const [plans, setPlans] = useState<Row[]>([]);
  const [yearFilter, setYearFilter] = useState(fiscalYearFor(today()));
  const [form, setForm] = useState<{ id?: string; fiscal_year: string; quarter: number; item_count: string; total_amount: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    const res = await supabase.from('purchase_plans').select('*').order('fiscal_year').order('quarter');
    if (res.error) setMessage('โหลดแผนจัดซื้อไม่สำเร็จ: ' + res.error.message);
    else setPlans((res.data ?? []) as unknown as Row[]);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const rowsOf = (fy: string) => plans.filter((p) => String(p.fiscal_year) === fy);
  const quarterSum = (fy: string) => rowsOf(fy).filter((p) => Number(p.quarter) < PLAN_TOTAL).reduce((sum, p) => sum + Math.round(Number(p.total_amount) * 100), 0) / 100;
  const visible = rowsOf(yearFilter);
  const years = Array.from(new Set([yearFilter, fiscalYearFor(today()), String(Number(fiscalYearFor(today())) + 1), ...plans.map((p) => String(p.fiscal_year))])).sort();

  const openNew = () => { setMessage(''); setForm({ fiscal_year: yearFilter, quarter: 1, item_count: '', total_amount: '' }); };
  const changeQuarter = (quarter: number) => setForm((f) => f && ({ ...f, quarter, total_amount: quarter === PLAN_TOTAL ? quarterSum(f.fiscal_year).toFixed(2) : f.total_amount }));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!form) return;
    const payload = { fiscal_year: Number(form.fiscal_year), quarter: form.quarter, item_count: Number(form.item_count), total_amount: Number(form.total_amount) };
    const duplicate = rowsOf(form.fiscal_year).find((p) => Number(p.quarter) === form.quarter && String(p.id) !== form.id);
    if (duplicate) { setMessage(`มีแผน ${PLAN_QUARTERS[form.quarter - 1]} ปี ${form.fiscal_year} แล้ว กรุณากดแก้ไขรายการเดิม`); return; }
    setSaving(true);
    const res = form.id
      ? await supabase.from('purchase_plans').update(payload).eq('id', form.id).select()
      : await supabase.from('purchase_plans').insert(payload).select();
    setSaving(false);
    if (res.error || !res.data?.length) { setMessage('บันทึกไม่สำเร็จ: ' + (res.error?.message ?? 'ไม่มีสิทธิแก้ไขข้อมูล')); return; }
    setYearFilter(form.fiscal_year); setForm(null); setMessage('');
    await load();
  };

  const remove = async (row: Row) => {
    if (!window.confirm(`ลบแผน ${PLAN_QUARTERS[Number(row.quarter) - 1]} ปี ${row.fiscal_year}?`)) return;
    const res = await supabase.from('purchase_plans').delete().eq('id', String(row.id)).select();
    if (res.error || !res.data?.length) setMessage('ลบไม่สำเร็จ: ' + (res.error?.message ?? 'ไม่มีสิทธิลบข้อมูล'));
    else await load();
  };

  return <article className="card data-card">
    <div className="card-heading"><div><h2>แผนจัดซื้อ</h2><p>บันทึกแผนรายไตรมาสตามปีงบประมาณ</p></div><button type="button" className="action-btn action-primary" onClick={openNew}><Plus size={14}/>สร้างแผนจัดซื้อ</button></div>
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '10px 0' }}>ปีงบประมาณ:
      <select className="action-btn" value={yearFilter} onChange={(e) => setYearFilter(e.target.value)}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
    </div>
    {message && <p role="alert" style={{ color: '#b42318' }}>{message}</p>}
    {form && <form onSubmit={save} style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'end', padding: 12, border: '1px solid #e2e8e4', borderRadius: 8, marginBottom: 12 }}>
      <label>ปีงบประมาณ<br/><input className="action-btn" type="number" min="2500" max="2700" required value={form.fiscal_year} onChange={(e) => setForm({ ...form, fiscal_year: e.target.value, total_amount: form.quarter === PLAN_TOTAL ? quarterSum(e.target.value).toFixed(2) : form.total_amount })}/></label>
      <label>ไตรมาส<br/><select className="action-btn" value={form.quarter} onChange={(e) => changeQuarter(Number(e.target.value))}>{PLAN_QUARTERS.map((q, i) => <option key={q} value={i + 1}>{q}</option>)}</select></label>
      <label>จำนวนรายการ<br/><input className="action-btn" type="number" min="0" step="1" required value={form.item_count} onChange={(e) => setForm({ ...form, item_count: e.target.value })}/></label>
      <label>ยอดซื้อทั้งหมด (บาท)<br/><input className="action-btn" type="number" min="0" step="0.01" required value={form.total_amount} onChange={(e) => setForm({ ...form, total_amount: e.target.value })}/></label>
      <button type="submit" className="action-btn action-primary" disabled={saving}>{saving ? 'กำลังบันทึก…' : 'บันทึกแผน'}</button>
      <button type="button" className="action-btn" onClick={() => { setForm(null); setMessage(''); }}>ยกเลิก</button>
    </form>}
    <div className="table-wrap"><table className="data-table">
      <thead><tr><th>ปีงบประมาณ</th><th>ไตรมาส</th><th style={{ textAlign: 'right' }}>จำนวนรายการ</th><th style={{ textAlign: 'right' }}>ยอดซื้อทั้งหมด (บาท)</th><th>คำสั่ง</th></tr></thead>
      <tbody>{visible.map((row) => { const isTotal = Number(row.quarter) === PLAN_TOTAL; const mismatch = isTotal && Math.abs(Number(row.total_amount) - quarterSum(yearFilter)) > 0.005;
        return <tr key={String(row.id)} style={isTotal ? { fontWeight: 700 } : undefined}>
          <td>{String(row.fiscal_year)}</td><td>{PLAN_QUARTERS[Number(row.quarter) - 1]}</td>
          <td style={{ textAlign: 'right' }}>{Number(row.item_count).toLocaleString('th-TH')}</td>
          <td style={{ textAlign: 'right' }}>{baht(row.total_amount)}{mismatch && <div style={{ color: '#b42318', fontSize: 12 }}>ผลรวม 4 ไตรมาส = {baht(quarterSum(yearFilter))}</div>}</td>
          <td><button type="button" className="action-btn" onClick={() => { setMessage(''); setForm({ id: String(row.id), fiscal_year: String(row.fiscal_year), quarter: Number(row.quarter), item_count: String(row.item_count), total_amount: String(row.total_amount) }); }}><Pencil size={13}/>แก้ไข</button> <button type="button" className="action-btn" onClick={() => void remove(row)}><Trash2 size={13}/>ลบ</button></td>
        </tr>; })}
        {visible.length === 0 && <tr><td colSpan={5} className="empty-row">ยังไม่มีแผนจัดซื้อปี {yearFilter} กด “สร้างแผนจัดซื้อ” เพื่อเริ่มต้น</td></tr>}
      </tbody>
    </table></div>
  </article>;
}

/* ---------------- เปรียบเทียบแผน-จัดซื้อจริง ---------------- */
const ACTUAL_LABELS = ['จัดซื้อไตรมาส 1 (ตุลาคม-พฤศจิกายน-ธันวาคม)', 'จัดซื้อไตรมาส 2 (มกราคม-กุมภาพันธ์-มีนาคม)', 'จัดซื้อไตรมาส 3 (เมษายน-พฤษภาคม-มิถุนายน)', 'จัดซื้อไตรมาส 4 (กรกฎาคม-สิงหาคม-กันยายน)', 'จัดซื้อทั้งหมด'];

function PlanCompareView({ receipts, receiptLines, poLines, items }: { receipts: Row[]; receiptLines: Row[]; poLines: Row[]; items: Row[] }) {
  const [year, setYear] = useState(fiscalYearFor(today()));
  const [plans, setPlans] = useState<Row[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    void supabase.from('purchase_plans').select('*').then((res) => {
      if (res.error) setError('โหลดแผนจัดซื้อไม่สำเร็จ: ' + res.error.message);
      else setPlans((res.data ?? []) as unknown as Row[]);
    });
  }, []);

  // ยอดจริง: สูตรเดียวกับคอลัมน์ "รับเข้าจากซื้อทั้งหมด" ในรายงานประจำเดือน (ประเภท ซื้อ ทุกคลัง รวมจัดซื้อร่วม)
  const actual = useMemo(() => {
    const receiptById = new Map(receipts.map((r) => [String(r.id), r]));
    const poPrice = new Map(poLines.map((l) => [`${l.purchase_order_id}|${l.item_id}`, Number(l.unit_price || 0)]));
    const itemById = new Map(items.map((it) => [String(it.id), it]));
    const buckets = Array.from({ length: 5 }, () => ({ items: new Set<string>(), amount: 0 }));
    let noPrice = 0;
    receiptLines.forEach((line) => {
      const rec = receiptById.get(String(line.receipt_id));
      if (!rec || !isPosted(rec) || receiptTypeOf(rec.receipt_type) !== 'ซื้อ') return;
      const [y, m] = periodKey(rec, rec.receipt_date ?? rec.received_on ?? rec.doc_date).split('-').map(Number);
      if (!y || !m || String(y + 543 + (m >= 10 ? 1 : 0)) !== year) return;
      const qty = Number(line.accepted_qty ?? line.received_qty ?? line.quantity ?? 0);
      if (!(qty > 0)) return;
      const item = itemById.get(String(line.item_id));
      // ลำดับราคา: ใบรับเข้า → ใบสั่งซื้อ → ราคาอ้างอิงของรายการ
      const price = [line.unit_cost, line.unit_price, poPrice.get(`${rec.purchase_order_id}|${line.item_id}`), item?.reference_price, item?.standard_cost].map(Number).find((v) => v > 0) ?? 0;
      if (!price) noPrice += 1;
      [buckets[Math.floor(((m + 2) % 12) / 3)], buckets[4]].forEach((b) => { b.items.add(String(line.item_id)); b.amount += qty * price; });
    });
    return { buckets, noPrice };
  }, [receipts, receiptLines, poLines, items, year]);

  const yearPlans = plans.filter((p) => String(p.fiscal_year) === year);
  const planOf = (q: number) => {
    const saved = yearPlans.find((p) => Number(p.quarter) === q);
    if (saved) return { count: Number(saved.item_count), amount: Number(saved.total_amount) };
    const quarters = yearPlans.filter((p) => Number(p.quarter) < PLAN_TOTAL);
    return q === PLAN_TOTAL && quarters.length ? { count: null, amount: quarters.reduce((sum, p) => sum + Number(p.total_amount), 0) } : null;
  };

  const analyse = (index: number) => {
    const plan = planOf(index + 1);
    const real = actual.buckets[index];
    if (!plan) return 'ยังไม่มีแผน';
    if (!real.items.size) return 'ยังไม่มีการรับเข้า';
    const diff = Math.round((real.amount - plan.amount) * 100) / 100;
    const amountText = diff === 0 ? 'ยอดซื้อตรงตามแผน' : `${diff > 0 ? 'สูง' : 'ต่ำ'}กว่าแผน ${baht(Math.abs(diff))} บาท`;
    const percent = plan.amount > 0 ? ` (ซื้อจริง ${(real.amount / plan.amount * 100).toFixed(2)}% ของแผน)` : '';
    const countDiff = plan.count === null ? 0 : real.items.size - plan.count;
    return amountText + percent + (countDiff ? `, รายการ${countDiff > 0 ? 'มาก' : 'น้อย'}กว่าแผน ${Math.abs(countDiff)}` : '');
  };

  // พิมพ์เฉพาะตาราง (A4 แนวนอน) พร้อมสีหัวตาราง
  const printTable = () => {
    const table = document.getElementById('plan-compare-table');
    if (!table) return;
    printHtmlInFrame(`<!doctype html><html lang="th"><head><meta charset="utf-8"/><title>เปรียบเทียบแผน-จัดซื้อจริง ปี ${year}</title><style>
      @page { size: A4 landscape; margin: 10mm; }
      * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      body { font-family: 'Sarabun', 'TH Sarabun New', Tahoma, sans-serif; font-size: 12px; }
      h2 { text-align: center; font-size: 17px; }
      table { width: 100%; border-collapse: collapse; }
      th, td { border: 1px solid #555; padding: 6px 8px; text-align: left; }
      th { background: #0f4c3a; color: #fff; }
      </style></head><body><h2>เปรียบเทียบ แผน-จัดซื้อจริง ปีงบประมาณ ${year} (ประเภทการซื้อ: ซื้อ)</h2>${table.outerHTML}</body></html>`);
  };

  const currentFy = Number(fiscalYearFor(today()));
  const years = Array.from(new Set([year, ...[-2, -1, 0, 1].map((d) => String(currentFy + d)), ...plans.map((p) => String(p.fiscal_year))])).sort();
  const right = { textAlign: 'right' as const };

  return <article className="card data-card">
    <div className="card-heading"><div><h2>เปรียบเทียบ แผน-จัดซื้อจริง ปี {year}</h2><p>ยอดจัดซื้อจริงคำนวณจากใบรับเข้าที่ลงคลังแล้ว</p></div><button type="button" className="action-btn" onClick={printTable}><Printer size={14}/>พิมพ์</button></div>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, margin: '10px 0' }}>
      <label>ปีงบประมาณ: <select className="action-btn" value={year} onChange={(e) => setYear(e.target.value)}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
      <span style={{ alignSelf: 'center' }}>ประเภทการซื้อ: ซื้อ</span>
    </div>
    {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
    {actual.noPrice > 0 && <p role="alert" style={{ color: '#b42318' }}>มีรายการรับเข้า {actual.noPrice} บรรทัดที่ไม่พบราคา ยอดซื้อจริงอาจต่ำกว่าความเป็นจริง</p>}
    <PlanDashboard plan={[1, 2, 3, 4, 5].map((q) => planOf(q)?.amount ?? null)} actual={actual.buckets.map((b) => b.amount)} />
    <div className="table-wrap"><table id="plan-compare-table" className="data-table">
      <thead><tr>{['ปีงบประมาณ', 'ไตรมาส', 'จำนวนรายการทั้งหมด', 'รวมซื้อทั้งหมด (บาท)', 'ผลวิเคราะห์'].map((h, i) => <th key={h} style={{ background: '#0f4c3a', color: '#fff', textAlign: i === 2 || i === 3 ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
      <tbody>{ACTUAL_LABELS.flatMap((label, i) => { const plan = planOf(i + 1); const real = actual.buckets[i]; const bold = i === 4 ? { fontWeight: 700 } : undefined;
        return [
          <tr key={`plan-${i}`} style={bold}><td>{year}</td><td>{PLAN_QUARTERS[i]}</td><td style={right}>{plan?.count?.toLocaleString('th-TH') ?? '—'}</td><td style={right}>{plan ? baht(plan.amount) : '—'}</td><td></td></tr>,
          <tr key={`real-${i}`} style={{ ...bold, background: '#f3f8f5' }}><td>{year}</td><td>{label}</td><td style={right}>{real.items.size.toLocaleString('th-TH')}</td><td style={right}>{baht(real.amount)}</td><td style={{ whiteSpace: 'normal', minWidth: 220 }}>{analyse(i)}</td></tr>,
        ]; })}</tbody>
    </table></div>
  </article>;
}

function PlanDashboard({ plan, actual }: { plan: (number | null)[]; actual: number[] }) {
  // ลำดับ 0-3 = ไตรมาส 1-4, ลำดับ 4 = ทั้งปี
  const yearPlan = plan[4];
  const yearActual = actual[4];
  const used = yearPlan ? yearActual / yearPlan * 100 : null;
  const left = yearPlan === null ? null : yearPlan - yearActual;
  const max = Math.max(1, ...plan.slice(0, 4).map((v) => v ?? 0), ...actual.slice(0, 4));
  const cards = [
    { label: 'แผนจัดซื้อทั้งปี', value: yearPlan === null ? '—' : baht(yearPlan), unit: 'บาท', bg: 'linear-gradient(135deg,#0f4c3a,#1d7a5f)' },
    { label: 'ซื้อจริงสะสม', value: baht(yearActual), unit: 'บาท', bg: 'linear-gradient(135deg,#1e3a8a,#3b6fd4)' },
    { label: left !== null && left < 0 ? 'ซื้อเกินแผน' : 'คงเหลือตามแผน', value: left === null ? '—' : baht(Math.abs(left)), unit: 'บาท', bg: left !== null && left < 0 ? 'linear-gradient(135deg,#991b1b,#dc4a4a)' : 'linear-gradient(135deg,#92580a,#d18b1f)' },
    { label: 'ใช้ไปของแผนทั้งปี', value: used === null ? '—' : used.toFixed(2) + '%', unit: '', bg: 'linear-gradient(135deg,#4c1d95,#7c4ddb)' },
  ];
  const bar = (value: number, color: string, title: string) => <div title={`${title} ${baht(value)} บาท`} style={{ width: 34, height: `${value / max * 100}%`, background: color, borderRadius: '6px 6px 0 0' }} />;

  return <div style={{ marginBottom: 16 }}>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 12 }}>
      {cards.map((c) => <div key={c.label} style={{ background: c.bg, color: '#fff', borderRadius: 14, padding: '14px 18px', boxShadow: '0 6px 16px rgba(0,0,0,.12)' }}>
        <div style={{ fontSize: 13, opacity: .9 }}>{c.label}</div>
        <div style={{ fontSize: 24, fontWeight: 700 }}>{c.value}</div>
        <div style={{ fontSize: 12, opacity: .8 }}>{c.unit || '\u00a0'}</div>
      </div>)}
    </div>
    <div style={{ marginTop: 12, border: '1px solid #e2e8e4', borderRadius: 14, padding: 16 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, fontWeight: 700 }}>
        <span>แผน vs ซื้อจริง รายไตรมาส</span>
        <span style={{ fontSize: 12 }}><span style={{ color: '#9cc9b8' }}>■</span> แผน&nbsp;&nbsp;<span style={{ color: '#0f4c3a' }}>■</span> ซื้อจริง&nbsp;&nbsp;<span style={{ color: '#dc4a4a' }}>■</span> ซื้อจริงเกินแผน</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 8, marginTop: 12 }}>
        {[0, 1, 2, 3].map((i) => { const p = plan[i]; const over = p !== null && actual[i] > p;
          return <div key={i} style={{ textAlign: 'center' }}>
            <div style={{ height: 180, display: 'flex', justifyContent: 'center', alignItems: 'flex-end', gap: 6, borderBottom: '2px solid #e2e8e4' }}>
              {bar(p ?? 0, '#9cc9b8', 'แผน')}{bar(actual[i], over ? '#dc4a4a' : '#0f4c3a', 'ซื้อจริง')}
            </div>
            <div style={{ fontWeight: 700, marginTop: 6 }}>ไตรมาส {i + 1}</div>
            <div style={{ fontSize: 12, color: over ? '#b42318' : '#4b5b55' }}>{actual[i] === 0 ? 'ยังไม่มีการรับเข้า' : p ? `${(actual[i] / p * 100).toFixed(1)}% ของแผน` : 'ยังไม่มีแผน'}</div>
          </div>; })}
      </div>
    </div>
  </div>;
}

/* ---------------- Stock Card print helpers ---------------- */
const escHtml = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]);
const THAI_MONTH_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const shortThaiDate = (value?: unknown) => {
  const m = String(value ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${Number(m[3])} ${THAI_MONTH_SHORT[Number(m[2]) - 1]}${Number(m[1]) + 543}` : '';
};
// รายการเคลื่อนไหวที่ถูกยกเลิก/กลับรายการ (แสดงสีเทา และต่อท้ายประเภทว่า "(ยกเลิก)")
const isCancelledMovement = (row: Row) => {
  const t = String(row.movement_type ?? '').toUpperCase();
  const st = String(row.status ?? '').toUpperCase();
  return /REVERS|CANCEL|VOID/.test(t) || ['CANCELLED', 'REVERSED', 'VOIDED'].includes(st) || row.is_reversal === true || row.is_cancelled === true;
};

// ใบเบิก/ใบรับที่ถูก "กลับรายการ" หรือ "ยกเลิก" (ดูจากความเห็นล่าสุดใน Audit log) — ใช้ต่อท้ายประเภทว่า "(ยกเลิก)" ด้วย
const isCancelledNote = (note?: string) => /^\s*(กลับรายการ|ยกเลิก)/.test(String(note ?? ''));

// พิมพ์ HTML ที่สร้างเองผ่าน iframe ซ่อน — ไม่พึ่ง CSS ของหน้าแอป จึงพิมพ์ได้เฉพาะ Stock Card ตามรูปแบบที่กำหนด
const printHtmlInFrame = (html: string) => {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:297mm;height:210mm;border:0';
  document.body.appendChild(frame);
  const win = frame.contentWindow;
  const doc = frame.contentDocument;
  if (!win || !doc) { frame.remove(); alert('เบราว์เซอร์นี้ไม่รองรับการพิมพ์จากหน้าเว็บ'); return; }
  doc.open(); doc.write(html); doc.close();
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    win.focus();
    win.print();
    setTimeout(() => frame.remove(), 60000);
  };
  const trigger = () => { void ((doc as any).fonts?.ready ?? Promise.resolve()).then(go, go); };
  if (doc.readyState === 'complete') trigger(); else win.addEventListener('load', trigger);
  setTimeout(go, 3500);
};

function buildStockCardPrintHtml({ cards, fiscalYear, displayMode, uoms, receipts, issues, auditNote }: {
  cards: { item: Row; rows: Row[] }[]; fiscalYear: string; displayMode: 'PIECES' | 'MIXED'; uoms: Row[]; receipts: Row[]; issues: Row[]; auditNote?: (entity: string, id: string) => string;
}) {
  const uomMap = new Map(uoms.map((u) => [String(u.id), u]));
  // รูปแบบหน่วยตามรูปตัวอย่าง: "PACK — แพ็ก" (รหัสหน่วย — ชื่อหน่วย)
  const uomText = (u: Row | undefined, fallback: string) => {
    if (!u) return fallback;
    const code = String(u.code ?? '').trim();
    const name = String(u.name ?? '').trim();
    if (code && name && code.toUpperCase() !== name.toUpperCase()) return `${code.toUpperCase()} — ${name}`;
    return name || code || fallback;
  };
  const n2 = (v: number) => v.toLocaleString('th-TH', { maximumFractionDigits: 2 });

  const cardHtml = ({ item, rows }: { item: Row; rows: Row[] }) => {
    const upp = Number(item.units_per_pack || 1);
    const baseLabel = uomText(uomMap.get(String(item.base_uom_id)), String(item.unit ?? 'ชิ้น'));
    const packLabel = uomText(uomMap.get(String(item.pack_uom_id)), 'Pack');
    const fmt = (qty: number) => {
      if (displayMode === 'MIXED' && upp > 1 && isFinite(qty)) {
        const packs = Math.floor((qty + 0.000001) / upp);
        const rem = qty - packs * upp;
        if (packs > 0 && Math.abs(rem) < 0.000001) return `${n2(packs)} ${packLabel}`;
        if (packs > 0) return `${n2(packs)} ${packLabel} (เศษ ${n2(rem)} ${baseLabel})`;
      }
      return `${n2(qty)} ${baseLabel}`;
    };
    const net = rows.reduce((s, r) => s + Number(r.qty_in ?? 0) - Number(r.qty_out ?? 0), 0);
    let running = 0;
    const body = rows.map((row) => {
      const qtyIn = Number(row.qty_in || 0);
      const qtyOut = Number(row.qty_out || 0);
      running += qtyIn - qtyOut;
      const t = String(row.movement_type ?? row.kind ?? '').toUpperCase();
      const isOpening = t.includes('OPENING');
      const isReceipt = t.includes('RECEIPT');
      const isWaste = t.includes('WASTE');
      const isAdj = t.includes('ADJUST');
      const cancelled = isCancelledMovement(row);
      const docNote = !isOpening && !isWaste && !isAdj ? (auditNote?.(isReceipt ? 'receipts' : 'issues', String(row.source_id || row.reference_id || '')) ?? '') : '';
      const typeLabel = (isOpening ? 'ยอดยกมา' : isReceipt ? 'รับเข้า' : isWaste ? 'WASTE' : isAdj ? 'ปรับยอด' : 'จ่ายออก') + (cancelled || isCancelledNote(docNote) ? ' (ยกเลิก)' : '');
      const refKey = String(row.source_id || row.reference_id || '');
      const ref: string[] = [];
      if (isReceipt) {
        const rec = receipts.find((r) => String(r.id) === refKey);
        const remarks = String(rec?.remarks ?? row.remarks ?? '');
        const billRaw = rec?.bill_number || rec?.invoice_number || remarks.match(/Bill number:\s*([^\n]+)/)?.[1]?.trim();
        const bill = billRaw && billRaw !== '—' ? String(billRaw) : '';
        const billDate = shortThaiDate(rec?.invoice_date || rec?.bill_date || rec?.receipt_date);
        ref.push(`เลขใบรับเข้า: ${rec?.doc_no ?? row.doc_no ?? '-'}`);
        ref.push(`Bill number: ${bill || '-'}${bill && billDate ? ` ลงวันที่ ${billDate}` : ''}`);
        ref.push(`บริษัท: ${rec?.vendor_name ?? '-'}`);
        const nt = auditNote?.('receipts', refKey); if (nt) ref.push(`ความเห็น: ${nt}`);
      } else if (isOpening) {
        if (row.remarks) ref.push(String(row.remarks));
      } else if (isWaste || isAdj) {
        if (row.doc_no) ref.push(String(row.doc_no));
        if (row.remarks) ref.push(String(row.remarks));
      } else {
        const iss = issues.find((i) => String(i.id) === refKey);
        ref.push(`เลขใบเบิก: ${iss?.doc_no ?? row.doc_no ?? '-'}`);
        ref.push(`หน่วยงานเบิก: ${iss?.department_name ?? '-'}`);
        const nt = auditNote?.('issues', refKey); if (nt) ref.push(`ความเห็น: ${nt}`);
      }
      const price = (isOpening || isReceipt) && Number(row.unit_cost) > 0 ? `${money(Number(row.unit_cost) * upp)} บาท/Pack` : '-';
      return `<tr class="${cancelled ? 'cx' : ''}">
<td>${escHtml(dateText(String(row.movement_date ?? row.created_at ?? '')))}</td>
<td>${escHtml(row.movement_number || row.doc_no || '-')}</td>
<td class="b">${escHtml(typeLabel)}</td>
<td>${escHtml(row.lot_no || 'No-lot')}</td>
<td class="num">${qtyIn > 0 ? escHtml(fmt(qtyIn)) : '-'}</td>
<td class="num">${qtyOut > 0 ? escHtml(fmt(qtyOut)) : '-'}</td>
<td class="num b">${escHtml(fmt(running))}</td>
<td class="num" style="white-space:nowrap">${escHtml(price)}</td>
<td>${ref.length ? ref.map(escHtml).join('<br/>') : '-'}</td></tr>`;
    }).join('');
    return `<section class="card">
<div class="top"><div class="code">${escHtml(item.code ?? '—')}</div><div class="net"> ${escHtml(fmt(net))}</div></div>
<div class="name">${escHtml(item.name)}</div>
<div class="meta">Stock Card ปีงบประมาณ ${escHtml(fiscalYear)} · ${rows.length} รายการเคลื่อนไหว · ยอดเริ่มต้นจากยอดยกมา · รายการสีเทาคือรายการยกเลิก</div>
<table><thead><tr><th style="width:9%">วันที่</th><th style="width:10%">เลขที่เคลื่อนไหว</th><th style="width:9%">ประเภท</th><th style="width:9%">Lot</th><th class="num" style="width:10%">รับเข้า</th><th class="num" style="width:10%">จ่ายออก</th><th class="num" style="width:11%">คงเหลือสะสม</th><th class="num" style="width:12%">ราคาต่อ Pack</th><th style="width:20%">เอกสารอ้างอิง</th></tr></thead><tbody>${body}</tbody></table>
</section>`;
  };

  const css = `@page{size:A4 landscape;margin:10mm}
*{box-sizing:border-box}
html,body{margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:'Sarabun','Noto Sans Thai','Leelawadee UI',Tahoma,Arial,sans-serif;color:#000;font-size:9pt;line-height:1.3}
.card{break-after:page;page-break-after:always}
.card:last-child{break-after:auto;page-break-after:auto}
.top{display:flex;justify-content:space-between;align-items:baseline}
.code{font-size:12pt;font-weight:700}
.net{font-size:11pt;font-weight:700;color:transparent}
.name{font-size:16pt;font-weight:700;margin:2px 0 3px}
.meta{font-size:9.5pt;margin-bottom:6px}
table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:8.5pt}
thead{display:table-header-group}
tr{break-inside:avoid;page-break-inside:avoid}
th,td{border:.6px solid #555;padding:2px 5px;vertical-align:top;overflow-wrap:anywhere;text-align:left}
th{font-weight:700}
.num{text-align:right}
.b{font-weight:700}
tr.cx td{background:#eceeed;color:#777}`;
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"/><title>Stock Card ปีงบประมาณ ${escHtml(fiscalYear)}</title>
<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap" rel="stylesheet"/>
<style>${css}</style></head><body>${cards.map(cardHtml).join('\n')}</body></html>`;
}

/* ---------------- Stock Card Component ---------------- */
function StockCardView({ movements, items, receipts, issues, uoms = [], auditLogs = [] }: { movements: Row[]; items: Row[]; receipts: Row[]; issues: Row[]; uoms?: Row[]; auditLogs?: Row[] }) {
  const noteOf = (entity: string, id: string) => { const n = latestAuditNote(auditLogs, entity, id); return n ? `${AUDIT_LABEL[n.action] ?? n.action}: ${n.reason}` : ''; };
  const currentYear = Number(fiscalYearFor(today()));
  const [fiscalYear, setFiscalYear] = useState<string>(String(currentYear));
  const [displayMode, setDisplayMode] = useState<'PIECES' | 'MIXED'>('PIECES');
  const [filterItemId, setFilterItemId] = useState<string>('');
  const [itemSearch, setItemSearch] = useState('');
  const [selectedCards, setSelectedCards] = useState<Record<string, boolean>>({});

  const years: number[] = [];
  for (let y = currentYear - 5; y <= currentYear + 1; y++) years.push(y);

  const groupedMovements = useMemo(() => {
    const map: Record<string, Row[]> = {};
    movements.forEach((row) => {
      const rowFy = String(row.fiscal_year || (row.movement_date ? fiscalYearFor(row.movement_date) : ''));
      if (rowFy === fiscalYear) {
        const id = String(row.item_id);
        if (!map[id]) map[id] = [];
        map[id].push(row);
      }
    });

    Object.keys(map).forEach((id) => {
      map[id].sort((a, b) => String(a.movement_date ?? '').localeCompare(String(b.movement_date ?? '')) || String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')));
    });

    return map;
  }, [movements, fiscalYear]);

  const targetItems = useMemo(() => {
    return items.filter((item) => {
      if (filterItemId && String(item.id) !== filterItemId) return false;
      if (itemSearch && !String(item.code ?? '').toLowerCase().includes(itemSearch.toLowerCase()) && !String(item.name ?? '').toLowerCase().includes(itemSearch.toLowerCase())) return false;
      return Boolean(groupedMovements[String(item.id)]?.length);
    });
  }, [items, filterItemId, itemSearch, groupedMovements]);

  const toggleSelectCard = (itemId: string) => {
    setSelectedCards((prev) => ({ ...prev, [itemId]: !prev[itemId] }));
  };

  const printCards = (mode: 'ALL' | 'SELECTED') => {
    const list = mode === 'SELECTED' ? targetItems.filter((it) => selectedCards[String(it.id)]) : targetItems;
    if (mode === 'SELECTED' && list.length === 0) {
      alert('กรุณาติ๊กเลือกรายการ Stock Card อย่างน้อย 1 รายการเพื่อพิมพ์');
      return;
    }
    if (list.length === 0) {
      alert(`ไม่มีรายการ Stock Card ให้พิมพ์ในปีงบประมาณ ${fiscalYear}`);
      return;
    }
    printHtmlInFrame(buildStockCardPrintHtml({
      cards: list.map((item) => ({ item, rows: groupedMovements[String(item.id)] ?? [] })),
      fiscalYear, displayMode, uoms, receipts, issues, auditNote: noteOf,
    }));
  };

  const formatQty = (qty: number, item: Row) => {
    const unitsPerPack = Number(item.units_per_pack || 1);
    const baseUom = item.unit || 'ชิ้น';
    const packUom = item.pack_unit || 'Pack';
    if (displayMode === 'MIXED' && unitsPerPack > 1 && isFinite(qty)) {
      const packs = Math.floor((qty + 0.000001) / unitsPerPack);
      const rem = qty - packs * unitsPerPack;
      if (packs > 0 && Math.abs(rem) < 0.000001) return `${packs.toLocaleString('th-TH')} ${packUom}`;
      if (packs > 0) return `${packs.toLocaleString('th-TH')} ${packUom} (เศษ ${rem.toLocaleString('th-TH')} ${baseUom})`;
    }
    return `${qty.toLocaleString('th-TH')} ${baseUom}`;
  };

  return (
    <div className="stock-card-container">
      <div className="receipt-summary">
        <strong>Stock Card ตามปีงบประมาณ</strong>
        <div className="small-note" style={{ marginTop: 4, fontSize: 14 }}>
          ยอดสะสมเริ่มจากยอดยกมาที่โพสต์ของปีงบประมาณที่เลือก แล้วคำนวณรับเข้า จ่ายออก WASTE และปรับออกภายในปีเดียวกัน
        </div>
        <div className="stock-toolbar">
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, fontWeight: 650 }}>
            ปีงบประมาณ พ.ศ.:
            <select className="action-btn" style={{ fontSize: 15 }} value={fiscalYear} onChange={(e) => setFiscalYear(e.target.value)}>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, fontWeight: 650 }}>
            รูปแบบการแสดงยอด:
            <select className="action-btn" style={{ fontSize: 15 }} value={displayMode} onChange={(e) => setDisplayMode(e.target.value as 'PIECES' | 'MIXED')}>
              <option value="PIECES">ชิ้นล้วน (หน่วยฐาน)</option>
              <option value="MIXED">กล่อง/แพ็ก + เศษชิ้น</option>
            </select>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, fontWeight: 650 }}>
            ค้นหารายการ:
            <input className="supplies-toolbar-input" placeholder="ค้นหารหัสหรือชื่อรายการ..." value={itemSearch} onChange={(e) => setItemSearch(e.target.value)}/>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, fontWeight: 650 }}>
            กรองตามรายการ:
            <select className="action-btn" style={{ fontSize: 15 }} value={filterItemId} onChange={(e) => setFilterItemId(e.target.value)}>
              <option value="">ทุกรายการ</option>
              {items.map((it) => <option key={it.id} value={it.id}>{it.code} · {it.name}</option>)}
            </select>
          </label>
        </div>
      </div>

      <div className="simple-actions no-print" style={{ marginBottom: 16 }}>
        <button type="button" className="action-btn action-primary" onClick={() => printCards('ALL')}><Printer size={16}/> พิมพ์ Stock Card ทั้งหมด (A4 แนวนอน)</button>
        <button type="button" className="action-btn" onClick={() => printCards('SELECTED')}><Printer size={16}/> พิมพ์เฉพาะรายการที่เลือก</button>
        <span className="small-note" style={{ alignSelf: 'center', fontSize: 14 }}>ติ๊กเลือกรายการที่ต้องการพิมพ์ · แยกหน้ารายการละ 1 หน้าเมื่อสั่งพิมพ์</span>
      </div>

      {targetItems.length === 0 ? (
        <div className="empty-row" style={{ padding: 40, border: '1px dashed #d8e9e2', borderRadius: 12, background: '#fff', fontSize: 16 }}>
          ยังไม่มีรายการเคลื่อนไหว Stock Card ในปีงบประมาณ {fiscalYear}
          <div className="small-note" style={{ marginTop: 6, fontSize: 14 }}>กรุณาตรวจสอบว่ามียอดยกมาที่บันทึกแล้ว หรือมีรายการรับเข้า/เบิกจ่ายในปีนี้</div>
        </div>
      ) : (
        targetItems.map((item) => {
          const itemMovements = groupedMovements[String(item.id)] ?? [];
          let running = 0;
          const net = itemMovements.reduce((sum, row) => sum + Number(row.qty_in ?? 0) - Number(row.qty_out ?? 0), 0);
          const isSelected = Boolean(selectedCards[String(item.id)]);

          return (
            <article key={item.id} className={`stock-card-article ${isSelected ? 'stock-card-selected' : ''}`}>
              <div className="stock-card-top">
                <div>
                  <label className="no-print" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 14.5, marginBottom: 6, cursor: 'pointer', color: '#16806e', fontWeight: 700 }}>
                    <input type="checkbox" style={{ transform: 'scale(1.15)' }} checked={isSelected} onChange={() => toggleSelectCard(String(item.id))} />
                    เลือกรายการนี้สำหรับพิมพ์
                  </label>
                  <div className="stock-card-code">{item.code ?? '—'}</div>
                  <div className="stock-card-name">{item.name}</div>
                </div>
                <div className="stock-card-net">
                  ยอดสุทธิ {formatQty(net, item)}
                </div>
              </div>
              <div className="stock-card-meta">
                Stock Card ปีงบประมาณ {fiscalYear} · {itemMovements.length} รายการเคลื่อนไหว · หน่วยนับหลัก: {item.unit ?? 'ชิ้น'}
              </div>

              <div className="stock-card-group">
                <table className="stock-table">
                  <thead>
                    <tr>
                      <th style={{ width: '105px' }}>วันที่</th>
                      <th style={{ width: '140px' }}>เลขที่เคลื่อนไหว</th>
                      <th style={{ width: '120px' }}>ประเภท</th>
                      <th style={{ width: '120px' }}>Lot</th>
                      <th className="num" style={{ width: '120px' }}>รับเข้า</th>
                      <th className="num" style={{ width: '120px' }}>จ่ายออก</th>
                      <th className="num" style={{ width: '140px' }}>คงเหลือสะสม</th>
                      <th className="num" style={{ width: '130px' }}>ราคา/หน่วย</th>
                      <th>เอกสารอ้างอิง / หมายเหตุ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {itemMovements.map((row, idx) => {
                      const qtyIn = Number(row.qty_in || 0);
                      const qtyOut = Number(row.qty_out || 0);
                      running += qtyIn - qtyOut;

                      const typeBase = String(row.movement_type ?? row.kind ?? '').toUpperCase();
                      const isOpening = typeBase.includes('OPENING');
                      const isReceipt = typeBase.includes('RECEIPT');
                      const isWaste = typeBase.includes('WASTE');
                      const isAdj = typeBase.includes('ADJUST');
                      const cancelled = isCancelledMovement(row);
                      const docNote = !isOpening && !isWaste && !isAdj ? (noteOf(isReceipt ? 'receipts' : 'issues', String(row.source_id || row.reference_id || ''))) : '';
                      const typeLabel = (isOpening ? 'ยอดยกมา' : isReceipt ? 'รับเข้า' : isWaste ? 'WASTE' : isAdj ? 'ปรับยอด' : 'จ่ายออก') + (cancelled || isCancelledNote(docNote) ? ' (ยกเลิก)' : '');
                      const typeClass = cancelled ? 'stock-type-cancelled' : isOpening ? 'stock-type-opening' : isReceipt ? 'stock-type-in' : isWaste ? 'stock-type-waste' : isAdj ? 'stock-type-adj' : 'stock-type-out';

                      let refDisplay = row.doc_no || '—';
                      if (isReceipt) {
                        const rec = receipts.find((r) => String(r.id) === String(row.source_id || row.reference_id));
                        if (rec) {
                          const billNo = rec.bill_number || rec.invoice_number || (rec.remarks && rec.remarks.match(/Bill number:\s*([^\n]+)/)?.[1]?.trim());
                          const vendor = rec.vendor_name || '—';
                          refDisplay = billNo 
                            ? `Bill number : ${billNo} * บริษัท : ${vendor}`
                            : `ใบรับเข้า: ${rec.doc_no ?? '—'} * บริษัท : ${vendor}`;
                        } else if (row.remarks) {
                          const billMatch = row.remarks.match(/Bill number:\s*([^\n]+)/);
                          if (billMatch) {
                            refDisplay = `Bill number : ${billMatch[1].trim()}`;
                          }
                        }
                      } else if (!isOpening && !isWaste && !isAdj) {
                        const iss = issues.find((i) => String(i.id) === String(row.source_id || row.reference_id));
                        if (iss) {
                          refDisplay = `ใบเบิก: ${iss.doc_no ?? '—'}${iss.department_name ? ` · หน่วยงาน: ${iss.department_name}` : ''}`;
                        }
                      }

                      return (
                        <tr key={row.id ?? idx} className={cancelled ? 'stock-row-cancelled' : undefined}>
                          <td style={{ whiteSpace: 'nowrap' }}>{dateText(row.movement_date ?? row.created_at)}</td>
                          <td><strong style={{ fontSize: '16px' }}>{row.doc_no || row.movement_number || '—'}</strong></td>
                          <td className={typeClass}>{typeLabel}</td>
                          <td>{row.lot_no || '—'}</td>
                          <td className="num">{qtyIn > 0 ? formatQty(qtyIn, item) : '—'}</td>
                          <td className="num">{qtyOut > 0 ? formatQty(qtyOut, item) : '—'}</td>
                          <td className="num" style={{ fontWeight: 800, color: '#0f6658', fontSize: '16.5px' }}>{formatQty(running, item)}</td>
                          <td className="num">{row.unit_cost != null && Number(row.unit_cost) > 0 ? money(row.unit_cost) : '—'}</td>
                          <td style={{ lineHeight: '1.6' }}>
                            <div style={{ fontWeight: isReceipt ? 700 : 500, color: isReceipt ? '#114a3e' : '#222' }}>{refDisplay}</div>
                            {(() => { const nt = isReceipt ? noteOf('receipts', String(row.source_id || row.reference_id || '')) : (!isOpening && !isWaste && !isAdj ? noteOf('issues', String(row.source_id || row.reference_id || '')) : ''); return nt ? <div className="audit-note">💬 {nt}</div> : null; })()}
                            {row.remarks && !isReceipt && <div className="small-note" style={{ color: '#687870', marginTop: 4, fontSize: '13.5px' }}>{row.remarks}</div>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </article>
          );
        })
      )}
    </div>
  );
}

// ===== ตั้งค่ารายงานประจำเดือน =====
// false = คอลัมน์ "รับเข้าจากซื้อทั้งหมด" ไม่รวมจัดซื้อร่วม (สูตร: ยกมา + ซื้อ + จัดซื้อร่วม − จ่าย − Waste − ปรับออก)
// true  = "รับเข้าจากซื้อทั้งหมด" รวมจัดซื้อร่วมแล้ว (คอลัมน์จัดซื้อร่วมใช้แสดงยอดเท่านั้น ไม่บวกซ้ำ)

const POSTED_STATUSES = ['POSTED'];

const pick = (...vals: unknown[]) => {
  for (const v of vals) if (v !== undefined && v !== null && v !== '') return v;
  return undefined;
};
const num = (...vals: unknown[]) => Number(pick(...vals) ?? 0) || 0;
const firstPositive = (...vals: unknown[]) => {
  for (const v of vals) {
    const n = Number(v);
    if (!isNaN(n) && n > 0) return n;
  }
  return 0;
};
const isPosted = (r?: Row) => !!r && (!r.status || POSTED_STATUSES.includes(String(r.status).toUpperCase()));

/* ---------------- Monthly Report Component ---------------- */
// ประเภทการซื้อจาก receipts.receipt_type (รองรับทั้งค่าไทยและอังกฤษ ค่าว่าง = ซื้อ)
const RECEIPT_TYPES = ['ซื้อ', 'จ้าง', 'เช่า'] as const;
const receiptTypeOf = (value: unknown) => {
  const v = String(value ?? '').trim().toUpperCase();
  if (['จ้าง', 'HIRE', 'SERVICE'].includes(v)) return 'จ้าง';
  if (['เช่า', 'RENT', 'RENTAL', 'LEASE'].includes(v)) return 'เช่า';
  return 'ซื้อ';
};

function MonthlyReport({ data }: { data: Record<string, Row[]> }) {
  const currentYear = Number(fiscalYearFor(today()));
  const [draftFiscalYear, setDraftFiscalYear] = useState<string>(String(currentYear));
  const [draftMode, setDraftMode] = useState<'VALUE' | 'QTY'>('VALUE');
  const [draftWarehouseId, setDraftWarehouseId] = useState<string>('');
  const [draftItemId, setDraftItemId] = useState<string>('');
  const [draftReceiptType, setDraftReceiptType] = useState<string>('ซื้อ');

  const [appliedFilters, setAppliedFilters] = useState<{
    fiscalYear: string;
    mode: 'VALUE' | 'QTY';
    warehouseId: string;
    itemId: string; receiptType: string;
  }>({
    fiscalYear: String(currentYear),
    mode: 'VALUE',
    warehouseId: '',
    itemId: '', receiptType: 'ซื้อ',
  });

  const [showActualModal, setShowActualModal] = useState(false);
  const [savingActual, setSavingActual] = useState(false);
  const [actualCounts, setActualCounts] = useState<Row[]>(() => {
    try {
      const saved = localStorage.getItem('supastock_actual_counts');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    let active = true;
    void (async () => {
      const res = await supabase.from('actual_stock_counts').select('*').limit(5000);
      if (active && !res.error && Array.isArray(res.data) && res.data.length > 0) {
        setActualCounts((prev) => {
          const byKey = new Map<string, Row>();
          prev.forEach((r) => byKey.set(`${r.fiscal_year}|${String(r.count_date ?? '').slice(0, 7)}|${r.warehouse_id}|${r.item_id}`, r));
          res.data.forEach((r) => byKey.set(`${r.fiscal_year ?? fiscalYearFor(String(r.count_date ?? ''))}|${String(r.count_date ?? '').slice(0, 7)}|${r.warehouse_id}|${r.item_id}`, r));
          return [...byKey.values()];
        });
      }
    })();
    return () => { active = false; };
  }, []);

  const items = data.app_items ?? [];
  const warehouses = data.app_warehouses ?? [];
  const movements = data.app_stock_movements ?? [];
  const openings = data.app_stock_opening_balances ?? [];
  const receipts = data.app_receipts ?? [];
  const receiptLines = data.app_receipt_lines ?? [];
  const orders = data.app_purchase_orders ?? [];
  const poLines = data.app_purchase_order_lines ?? [];
  const issues = data.app_issues ?? [];
  const issueLines = data.app_issue_lines ?? [];
  const [dbBalances, setDbBalances] = useState<Row[] | null>(null);
  useEffect(() => {
    let active = true;
    void (async () => {
      const res = await supabase.from('inventory_balances').select('item_id,warehouse_id,on_hand_qty,inventory_value').limit(5000);
      if (active && !res.error && Array.isArray(res.data)) setDbBalances(res.data);
    })();
    return () => { active = false; };
  }, [data]);
  const inventoryBalances = dbBalances ?? data.app_stock_balances ?? [];




  const years: number[] = [];
  for (let y = currentYear - 5; y <= currentYear + 1; y++) years.push(y);

 const reportData = useMemo(() => {
  const fy = Number(appliedFilters.fiscalYear) || currentYear;
  const fyStr = String(fy);
  const startGregYear = fy - 544;
  const fyStartDate = `${startGregYear}-10-01`;
  const monthDefs = [
    { label: 'OCT', key: `${startGregYear}-10` },
    { label: 'NOV', key: `${startGregYear}-11` },
    { label: 'DEC', key: `${startGregYear}-12` },
    { label: 'JAN', key: `${startGregYear + 1}-01` },
    { label: 'FEB', key: `${startGregYear + 1}-02` },
    { label: 'MAR', key: `${startGregYear + 1}-03` },
    { label: 'APR', key: `${startGregYear + 1}-04` },
    { label: 'MAY', key: `${startGregYear + 1}-05` },
    { label: 'JUN', key: `${startGregYear + 1}-06` },
    { label: 'JUL', key: `${startGregYear + 1}-07` },
    { label: 'AUG', key: `${startGregYear + 1}-08` },
    { label: 'SEP', key: `${startGregYear + 1}-09` },
  ];
  const monthKeys = new Set(monthDefs.map((m) => m.key));

  // ---------- lookup ----------
  const itemById = new Map(items.map((it) => [String(it.id), it]));
  const receiptById = new Map(receipts.map((r) => [String(r.id), r]));
  const receiptByDoc = new Map(receipts.map((r) => [String(r.doc_no ?? r.receipt_number), r]));
  const issueById = new Map(issues.map((i) => [String(i.id), i]));
  const poLineByKey = new Map(poLines.map((l) => [`${String(l.purchase_order_id)}|${String(l.item_id)}`, l]));
  const receiptLineByKey = new Map(receiptLines.map((l) => [`${String(l.receipt_id)}|${String(l.item_id)}`, l]));

    // รายการน้ำยาที่เคยรับเข้าแต่ละประเภท ใช้กรองยอดยกมา/จ่าย/คงคลังให้ตรงกับประเภทที่เลือก
    const typesByItem = new Map<string, Set<string>>();
    receiptLines.forEach((l) => {
      const rec = receiptById.get(String(l.receipt_id));
      if (!rec || !isPosted(rec)) return;
      const k = String(l.item_id);
      if (!typesByItem.has(k)) typesByItem.set(k, new Set());
      typesByItem.get(k)!.add(receiptTypeOf(rec.receipt_type));
    });
    const matchFilter = (warehouseId: unknown, itemId: unknown) =>
      (!appliedFilters.warehouseId || String(warehouseId) === appliedFilters.warehouseId) &&
      (!appliedFilters.itemId || String(itemId) === appliedFilters.itemId) &&
      (typesByItem.get(String(itemId))?.has(appliedFilters.receiptType) ?? appliedFilters.receiptType === 'ซื้อ');

    const measure = (qty: number, unitCost: number) => (appliedFilters.mode === 'VALUE' ? qty * unitCost : qty);

    // ---------- ต้นทุนต่อหน่วย ----------
    const poDateMap = new Map(orders.map((p) => [String(p.id), String(p.order_date ?? p.ordered_on ?? (p as Row).created_at ?? '')]));
    const latestPoPackPrice = new Map<string, { price: number; date: string }>();
    poLines.forEach((l) => {
      const itemId = String(l.item_id ?? '');
      const price = Number(l.unit_price ?? 0);
      if (!itemId || !(price > 0)) return;
      const dt = poDateMap.get(String(l.purchase_order_id ?? '')) ?? '';
      const cur = latestPoPackPrice.get(itemId);
      if (!cur || dt > cur.date) latestPoPackPrice.set(itemId, { price, date: dt });
    });
    const itemPieceInfo = (itemId: unknown) => {
      const id = String(itemId ?? '');
      const it = itemById.get(id);
      const remarks = String(it?.remarks ?? '');
      const upp = Number(it?.units_per_pack || 0) || Number(remarks.match(/จำนวนต่อแพ็ก:\s*([0-9.]+)/)?.[1] || 0) || 1;
      const packPrice =
        latestPoPackPrice.get(id)?.price ||
        Number(remarks.match(/ราคาต่อแพ็ก:\s*([0-9.]+)/)?.[1] || 0) ||
        firstPositive(it?.reference_price, it?.standard_cost);
      const piecePrice = upp > 0 ? packPrice / upp : packPrice;
      return { upp, packPrice, piecePrice };
    };
    const issuePieceCost = (itemId: unknown, rawCost: number) => {
      const { upp, packPrice, piecePrice } = itemPieceInfo(itemId);
      if (rawCost > 0) {
        return upp > 1 && packPrice > 0 && Math.abs(rawCost - packPrice) < 0.01 ? rawCost / upp : rawCost;
      }
      return piecePrice;
    };
    const itemCost = (itemId: unknown) => {
      const it = itemById.get(String(itemId));
      return firstPositive(it?.reference_price, it?.standard_cost);
    };
    const poPriceOf = (poId: unknown, itemId: unknown) =>
      poId ? firstPositive(poLineByKey.get(`${poId}|${itemId}`)?.unit_price) : 0;
    const receiptLineCost = (line: Row, rec: Row) =>
      firstPositive(line.unit_cost, line.unit_price) ||
      poPriceOf(rec.purchase_order_id, line.item_id) ||
      itemCost(line.item_id);

    function findReceiptOfMovement(mov: Row) {
      const id = pick(mov.source_id, mov.reference_id, mov.receipt_id);
      if (id !== undefined) {
        const r = receiptById.get(String(id));
        if (r) return r;
      }
      const doc = pick(mov.doc_no, mov.reference_number);
      return doc !== undefined ? receiptByDoc.get(String(doc)) : undefined;
    }

    const getUnitCost = (mov: Row): number => {
      if (num(mov.unit_cost) > 0) return num(mov.unit_cost);
      const q = num(mov.qty_in, mov.quantity_in) || num(mov.qty_out, mov.quantity_out);
      const total = num(mov.total_cost, mov.amount);
      if (total > 0 && q > 0) return total / q;
      if (mov.kind === 'receipt') {
        const rec = findReceiptOfMovement(mov);
        if (rec) {
          const rl = receiptLineByKey.get(`${rec.id}|${mov.item_id}`);
          if (rl) return receiptLineCost(rl, rec);
        }
      }
      if (mov.kind === 'opening') {
        const ob = openings.find((o) => String(o.item_id) === String(mov.item_id) && (!mov.warehouse_id || String(o.warehouse_id) === String(mov.warehouse_id)));
        if (num(ob?.unit_cost) > 0) return num(ob?.unit_cost);
      }
      return itemCost(mov.item_id);
    };

    // ---------- จัดซื้อร่วม ----------
    const standardPrice = (itemId: unknown) => {
      const it = itemById.get(String(itemId));
      return firstPositive(it?.standard_price, it?.reference_price, it?.standard_cost);
    };
    const isJointByPrice = (itemId: unknown, actualPrice: number, receiptType?: string) => {
      // ต้องเป็นใบรับเข้าประเภท PURCHASE เท่านั้น
      if (receiptTypeOf(receiptType) !== 'ซื้อ') return false;
      const std = standardPrice(itemId);
      // StandardCost ต้องมากกว่า 0, UnitPrice ต้องมากกว่าหรือเท่ากับ 0
      if (std <= 0 || actualPrice < 0) return false;
      // UnitPrice <= StandardCost
      return Math.round(actualPrice * 1000) <= Math.round(std * 1000);
    };

  // ---------- ถังรวมยอดรายเดือน ----------
  type Bucket = { purchase: number; joint: number; issue: number; waste: number; adjOut: number };
  const buckets = new Map<string, Bucket>(
    monthDefs.map((m) => [m.key, { purchase: 0, joint: 0, issue: 0, waste: 0, adjOut: 0 }])
  );
  const add = (key: string, field: keyof Bucket, v: number) => {
    const b = buckets.get(key);
    if (b) b[field] += v;
  };
  const addPurchase = (key: string, v: number, joint: boolean) => {
    if (joint) {
      add(key, 'joint', v);
      if (JOINT_INCLUDED_IN_PURCHASE) add(key, 'purchase', v);
    } else {
      add(key, 'purchase', v);
    }
  };

  // ---------- 1) รับเข้าจากซื้อ + จัดซื้อร่วม : receipts + receipt_lines ----------
  const useReceiptDocs = receiptLines.length > 0;
  if (useReceiptDocs) {
    receiptLines.forEach((line) => {
      const rec = receiptById.get(String(line.receipt_id));
      if (!rec || !isPosted(rec)) return;
      if (receiptTypeOf(rec.receipt_type) !== appliedFilters.receiptType) return;
      const key = periodKey(rec, pick(rec.receipt_date, rec.received_on, rec.doc_date));
      if (!monthKeys.has(key)) return;
      if (!matchFilter(pick(line.warehouse_id, rec.warehouse_id), line.item_id)) return;

      const qty = num(line.accepted_qty, line.received_qty, line.quantity);
      const actualPrice =
        poPriceOf(rec.purchase_order_id, line.item_id) ||
        firstPositive(line.unit_cost, line.unit_price);

      addPurchase(key, measure(qty, receiptLineCost(line, rec)), isJointByPrice(line.item_id, actualPrice, rec.receipt_type));
    });
  }

  // ---------- 2) จ่าย : issues + issue_lines ----------
  // มูลค่าจ่ายใช้ stock_movements (ต้นทุนตาม Lot ที่ตัดจริง = ตรงกับ inventory_balances)
  // ถ้าไม่มีรายการตัดจ่ายเลย จึงใช้ issues + issue_lines แทน
  const hasIssueMovs = movements.some((m) => m.kind === 'issue' && isPosted(m));
  const useIssueDocs = !hasIssueMovs && issueLines.length > 0;
  const issueByDoc = new Map(issues.map((i) => [String(i.doc_no ?? i.issue_number), i]));
  if (useIssueDocs) {
    issueLines.forEach((line) => {
      const iss = issueById.get(String(line.issue_id));
      if (!iss || !isPosted(iss)) return;
      const key = periodKey(iss, pick(iss.issue_date, iss.issued_on, iss.doc_date));
      if (!monthKeys.has(key)) return;
      if (!matchFilter(pick(line.warehouse_id, iss.warehouse_id), line.item_id)) return;
      const qty = num(line.issued_qty, line.total_issued_qty, line.quantity);
      const cost = issuePieceCost(line.item_id, num(line.unit_cost, line.unit_price));
      add(key, 'issue', measure(qty, cost));
    });
  }

  // ---------- 3) stock_movements : Waste / ปรับออก (+ fallback รับ/จ่าย) ----------
  const postedMovs = movements.filter((m) => isPosted(m) && matchFilter(m.warehouse_id, m.item_id));
  postedMovs.forEach((m) => {
    if (m.kind === 'opening') return;
    // รายการจ่ายนับตามเดือน (period_month) ของใบเบิกที่ผูกอยู่ ถ้าไม่มีใช้เดือนของวันที่
    const issueOfMov = m.kind === 'issue'
      ? (issueById.get(String(pick(m.source_id, m.reference_id) ?? '')) ?? issueByDoc.get(String(pick(m.doc_no, m.reference_number) ?? '')))
      : undefined;
    const key = m.kind === 'issue' ? periodKey(issueOfMov, m.movement_date) : monthKeyOf(m.movement_date);
    if (!monthKeys.has(key)) return;
    const cost = m.kind === 'issue' ? issuePieceCost(m.item_id, num(m.unit_cost)) : getUnitCost(m);
    const inV = measure(num(m.qty_in, m.quantity_in), cost);
    const outV = measure(num(m.qty_out, m.quantity_out), cost);
    switch (m.kind) {
      case 'receipt':
        if (!useReceiptDocs) {
          const rec = findReceiptOfMovement(m);
          const actualPrice = (rec ? poPriceOf(rec.purchase_order_id, m.item_id) : 0) || cost;
          addPurchase(key, inV, isJointByPrice(m.item_id, actualPrice, rec?.receipt_type));
        }
        break;

      case 'issue':
        if (!useIssueDocs) add(key, 'issue', outV - inV); // inV > 0 = กลับรายการจ่าย
        break;
      case 'waste':
        add(key, 'waste', outV);
        break;
      case 'adjustment':
        add(key, 'adjOut', outV - inV); // ปรับออกสุทธิ (ติดลบ = ปรับเพิ่ม)
        break;
      default:
        break; // kind อื่น เช่น transfer ไม่นับเป็น "จ่าย"
    }
  });

  // ---------- 4) ยอดยกมาต้นปีงบ ----------
  let yearOpening = 0;
  let openingSource = '';
  const openingRows = openings.filter((o) => {
   //
    if (!isPosted(o)) return false;
    const oFy = String(pick(o.fiscal_year, o.opening_date ? fiscalYearFor(String(o.opening_date)) : '') ?? '');
    return oFy === fyStr && matchFilter(o.warehouse_id, o.item_id);
  });
  if (openingRows.length > 0) {
    yearOpening = openingRows.reduce(
      (s, o) => s + measure(num(o.quantity, o.opening_qty), num(o.unit_cost) || itemCost(o.item_id)), 0);
    openingSource = 'stock_opening_balances';
  } else {
    const openingMovs = postedMovs.filter((m) => {
      if (m.kind !== 'opening') return false;
      const mFy = String(pick(m.fiscal_year, m.movement_date ? fiscalYearFor(String(m.movement_date)) : '') ?? '');
      return mFy === fyStr;
    });
    if (openingMovs.length > 0) {
      yearOpening = openingMovs.reduce((s, m) => s + measure(num(m.qty_in, m.quantity_in), getUnitCost(m)), 0);
      openingSource = 'stock_movements (opening)';
    } else {
      yearOpening = postedMovs
        .filter((m) => String(m.movement_date ?? '') !== '' && String(m.movement_date) < fyStartDate)
        .reduce((s, m) => {
          const c = getUnitCost(m);
          return s + measure(num(m.qty_in, m.quantity_in), c) - measure(num(m.qty_out, m.quantity_out), c);
        }, 0);
      openingSource = 'ยอดเคลื่อนไหวสะสมก่อนปีงบ';
    }
  }

  // ---------- 5) สร้างแถวรายเดือน ----------
  let runningBalance = yearOpening;
  const rows = monthDefs.map(({ label, key }) => {
    const b = buckets.get(key)!;
    const opening = runningBalance; // เดือนแรก = ยอดยกมาต้นปี, เดือนถัดไป = คงคลังสิ้นเดือนก่อน
    const jointAdd = JOINT_INCLUDED_IN_PURCHASE ? 0 : b.joint;
    const systemEnding = opening + b.purchase + jointAdd - b.issue - b.waste - b.adjOut;
    runningBalance = systemEnding;

    const monthActuals = actualCounts.filter((ac) => {
      const acFy = String(pick(ac.fiscal_year, ac.count_date ? fiscalYearFor(String(ac.count_date)) : '') ?? '');
      if (acFy !== fyStr) return false;
      if (monthKeyOf(ac.count_date) !== key) return false;
      return matchFilter(ac.warehouse_id, ac.item_id);
    });

    let actualStock: number | null = null;
    let difference: number | null = null;
    if (monthActuals.length > 0) {
      actualStock = monthActuals.reduce(
        (s, ac) => s + measure(num(ac.actual_qty), num(ac.unit_cost) || itemCost(ac.item_id)), 0);
      difference = actualStock - systemEnding;
    }

    return {
      month: label,
      monthKey: key,
      opening,
      purchaseTotal: b.purchase,
      jointPurchase: b.joint,
      issueTotal: b.issue,
      wasteTotal: b.waste,
      adjOutTotal: b.adjOut,
      systemEnding,
      actualStock,
      difference,
    };
  });

  // ---------- 6) เทียบกับ inventory_balances (ยอดคงเหลือปัจจุบัน) ----------
  const nowKey = monthKeyOf(today());
  const currentRow = rows.filter((r) => r.monthKey <= nowKey).pop();
  const balanceRows = inventoryBalances.filter((b) => matchFilter(b.warehouse_id, b.item_id));
  const balanceCheck =
    currentRow && monthKeys.has(nowKey) && balanceRows.length > 0
      ? {
          monthKey: currentRow.monthKey,
          systemEnding: currentRow.systemEnding,
          onHand: balanceRows.reduce(
            (s, b) => s + (appliedFilters.mode === 'VALUE' && b.inventory_value != null ? num(b.inventory_value) : measure(num(b.on_hand_qty, b.onhand_qty, b.quantity), num(b.unit_cost, b.avg_cost) || itemCost(b.item_id))), 0),
        }
      : null;

  return {
    yearOpening,
    rows,
    balanceCheck,
    sources: {
      opening: openingSource,
      purchase: useReceiptDocs ? 'receipts + receipt_lines' : 'stock_movements (receipt)',
      issue: useIssueDocs ? 'issues + issue_lines' : 'stock_movements (issue)',
    },
  };
}, [appliedFilters, currentYear, items, movements, openings, receipts, receiptLines, orders, poLines, issues, issueLines, inventoryBalances, actualCounts]);



  const selectedWarehouseName = appliedFilters.warehouseId
    ? warehouses.find((w) => String(w.id) === appliedFilters.warehouseId)?.name ?? 'คลังที่เลือก'
    : 'ทุกคลัง';

  const selectedItemObj = appliedFilters.itemId
    ? items.find((it) => String(it.id) === appliedFilters.itemId)
    : undefined;

  const selectedItemName = selectedItemObj
    ? `${selectedItemObj.code ? `${selectedItemObj.code} — ` : ''}${selectedItemObj.name}`
    : 'ทุกรายการ';

  const unitText = appliedFilters.mode === 'VALUE' ? 'บาท' : (selectedItemObj?.unit || 'จำนวน');

  const formatCell = (val: number | null | undefined) => {
    if (val === null || val === undefined) return '-';
    return money(val);
  };

  async function handleSaveActualStock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const get = (name: string) => String(form.get(name) ?? '').trim();
    const fy = get('fiscal_year');
    const countDate = get('count_date');
    const warehouseId = get('warehouse_id');
    const itemId = get('item_id');
    const actualQty = Number(get('actual_qty') || 0);

    if (!fy || !countDate || !warehouseId || !itemId || actualQty < 0) return;

    const item = items.find((x) => String(x.id) === itemId);
    const record: Row = {
      id: `${fy}-${countDate.slice(0, 7)}-${warehouseId}-${itemId}`,
      fiscal_year: fy,
      count_date: countDate,
      warehouse_id: warehouseId,
      item_id: itemId,
      actual_qty: actualQty,
      unit_cost: Number(item?.reference_price ?? item?.standard_cost ?? 0),
      counted_by: get('counted_by') || null,
      verified_by: get('verified_by') || null,
      remarks: get('remarks') || null,
    };

    setSavingActual(true);
    try {
      await supabase.from('actual_stock_counts').insert({
        fiscal_year: Number(fy),
        count_date: countDate,
        warehouse_id: warehouseId,
        item_id: itemId,
        actual_qty: actualQty,
        counted_by: record.counted_by,
        verified_by: record.verified_by,
        remarks: record.remarks,
      });
    } catch {
      // Fallback to localStorage if table does not exist in legacy schema
    } finally {
      setActualCounts((prev) => {
        const key = `${fy}|${countDate.slice(0, 7)}|${warehouseId}|${itemId}`;
        const next = prev.filter((r) => `${r.fiscal_year}|${String(r.count_date ?? '').slice(0, 7)}|${r.warehouse_id}|${r.item_id}` !== key);
        const updated = [...next, record];
        try {
          localStorage.setItem('supastock_actual_counts', JSON.stringify(updated));
        } catch {
          // Ignore storage quota errors
        }
        return updated;
      });
      setSavingActual(false);
      setShowActualModal(false);
    }
  }

  return (
    <section className="monthly-panel">
      <div className="monthly-filter-grid no-print">
        <div className="monthly-field">
          <label className="monthly-label" htmlFor="monthlyFiscalYear">ปีงบประมาณ พ.ศ.</label>
          <select
            id="monthlyFiscalYear"
            className="monthly-select"
            value={draftFiscalYear}
            onChange={(e) => setDraftFiscalYear(e.target.value)}
          >
            {years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>

        <div className="monthly-field">
          <label className="monthly-label" htmlFor="monthlyMode">รูปแบบยอด</label>
          <select
            id="monthlyMode"
            className="monthly-select"
            value={draftMode}
            onChange={(e) => setDraftMode(e.target.value as 'VALUE' | 'QTY')}
          >
            <option value="VALUE">มูลค่าเงินบาท</option>
            <option value="QTY">จำนวน</option>
          </select>
        </div>

        <div className="monthly-field">
          <label className="monthly-label" htmlFor="monthlyWarehouse">คลังสินค้า</label>
          <select
            id="monthlyWarehouse"
            className="monthly-select"
            value={draftWarehouseId}
            onChange={(e) => setDraftWarehouseId(e.target.value)}
          >
            <option value="">ทุกคลัง</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>{w.code ? `${w.code} — ` : ''}{w.name}</option>
            ))}
          </select>
        </div>

        <div className="monthly-field">
          <label className="monthly-label" htmlFor="monthlyItem">รายการน้ำยา</label>
          <select
            id="monthlyItem"
            className="monthly-select"
            value={draftItemId}
            onChange={(e) => setDraftItemId(e.target.value)}
          >
            <option value="">ทุกรายการ</option>
            {items.map((it) => (
              <option key={it.id} value={it.id}>{it.code ? `${it.code} — ` : ''}{it.name}</option>
            ))}
          </select>
        </div>
        <div className="monthly-field">
          <label className="monthly-label" htmlFor="monthlyReceiptType">ประเภทการซื้อ</label>
          <select id="monthlyReceiptType" className="monthly-select" value={draftReceiptType} onChange={(e) => setDraftReceiptType(e.target.value)}>
            {RECEIPT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
      </div>

      <div className="monthly-actions no-print">
        <button
          type="button"
          className="monthly-btn-run"
          onClick={() =>
            setAppliedFilters({
              fiscalYear: draftFiscalYear,
              mode: draftMode,
              warehouseId: draftWarehouseId,
              itemId: draftItemId,
              receiptType: draftReceiptType,
            })
          }
        >
          ดูรายงาน
        </button>
        <button
          type="button"
          className="monthly-btn-actual"
          onClick={() => setShowActualModal(true)}
        >
          บันทึกคงคลังจริง
        </button>
      </div>

      <div className="monthly-meta-line">
        ประเภท: {appliedFilters.receiptType} · คลัง: {selectedWarehouseName} · รายการ: {selectedItemName} · หน่วย: {unitText}
      </div>
       {reportData.balanceCheck &&

       Math.abs(reportData.balanceCheck.onHand - reportData.balanceCheck.systemEnding) > 0.005 && (

      <div className="monthly-meta-line" style={{ color: '#b91c1c' }}>

      ⚠ คงคลังตามระบบ ({reportData.balanceCheck.monthKey}) = {money(reportData.balanceCheck.systemEnding)} แต่ inventory_balances = {money(reportData.balanceCheck.onHand)}

      </div>

  )}



      <div className="monthly-table-wrap">
        <table className="monthly-table">
          <thead>
            <tr>
              <th>เดือน</th>
              <th className="num">ยอดยกมา</th>
              <th className="num">รับเข้าจาก{appliedFilters.receiptType}ทั้งหมด</th>
              <th className="num">จัดซื้อร่วม</th>
              <th className="num">จ่าย</th>
              <th className="num">WASTE</th>
              <th className="num">ปรับออก</th>
              <th className="num">คงคลังตามระบบ</th>
              <th className="num">คงคลังจริง</th>
              <th className="num">ผลต่าง</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>ยอดยกมา</td>
              <td className="num">-</td>
              <td className="num">-</td>
              <td className="num">-</td>
              <td className="num">-</td>
              <td className="num">-</td>
              <td className="num">-</td>
              <td className="num">{formatCell(reportData.yearOpening)}</td>
              <td className="num">-</td>
              <td className="num">-</td>
            </tr>
            {reportData.rows.map((row) => (
              <tr key={row.month}>
                <td>{row.month}</td>
                <td className="num">{formatCell(row.opening)}</td>
                <td className="num">{formatCell(row.purchaseTotal)}</td>
                <td className="num">{formatCell(row.jointPurchase)}</td>
                <td className="num">{formatCell(row.issueTotal)}</td>
                <td className="num">{formatCell(row.wasteTotal)}</td>
                <td className="num">{formatCell(row.adjOutTotal)}</td>
                <td className="num">{formatCell(row.systemEnding)}</td>
                <td className="num">{formatCell(row.actualStock)}</td>
                <td className="num">{formatCell(row.difference)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showActualModal && (
        <div className="modal-backdrop no-print" onMouseDown={(e) => e.target === e.currentTarget && setShowActualModal(false)}>
          <section className="modal draft-modal" style={{ maxWidth: 680, width: '95vw' }}>
            <div className="modal-top">
              <div className="modal-title-icon"><CalendarDays size={18} /></div>
              <button className="icon-button" type="button" onClick={() => setShowActualModal(false)} aria-label="ปิด"><X size={18} /></button>
            </div>
            <h2>บันทึกคงคลังจริง</h2>
            <p className="modal-intro">กรอกจำนวนที่ตรวจนับได้จริงเป็นหน่วยฐาน (ชิ้น) ระบบจะคำนวณยอดตามระบบและผลต่างให้อัตโนมัติ</p>
            <form onSubmit={handleSaveActualStock}>
              <div className="form-grid">
                <label>
                  ปีงบประมาณ พ.ศ. *
                  <input name="fiscal_year" defaultValue={appliedFilters.fiscalYear} maxLength={4} required inputMode="numeric" />
                </label>
                <label>
                  วันที่ตรวจนับ *
                  <input type="date" name="count_date" defaultValue={today()} required />
                </label>
                <label className="wide">
                  คลังสินค้า *
                  <select name="warehouse_id" required defaultValue={appliedFilters.warehouseId || ''}>
                    <option value="" disabled>— เลือกคลัง —</option>
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>{w.code ? `${w.code} · ` : ''}{w.name}</option>
                    ))}
                  </select>
                </label>
                <label className="wide">
                  รายการน้ำยา *
                  <select name="item_id" required defaultValue={appliedFilters.itemId || ''}>
                    <option value="" disabled>— เลือกรายการ —</option>
                    {items.map((it) => (
                      <option key={it.id} value={it.id}>{it.code ? `${it.code} · ` : ''}{it.name}</option>
                    ))}
                  </select>
                </label>
                <label>
                  คงคลังจริง (ชิ้น) *
                  <input type="number" name="actual_qty" min="0" step="0.0001" required placeholder="0" />
                </label>
                <label>
                  ผู้ตรวจนับ
                  <input name="counted_by" placeholder="ชื่อผู้ตรวจนับ" />
                </label>
                <label className="wide">
                  ผู้ตรวจสอบ
                  <input name="verified_by" placeholder="ชื่อผู้ตรวจสอบ" />
                </label>
                <label className="wide">
                  หมายเหตุ
                  <textarea name="remarks" rows={2} placeholder="หมายเหตุเพิ่มเติม (ถ้ามี)" />
                </label>
              </div>
              <div className="modal-actions">
                <button type="button" className="button button-outline" onClick={() => setShowActualModal(false)}>ยกเลิก</button>
                <button type="submit" className="button button-primary" disabled={savingActual}>
                  {savingActual ? 'กำลังบันทึก…' : 'บันทึกคงคลังจริง'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}

const THAI_MONTHS = ['ตุลาคม','พฤศจิกายน','ธันวาคม','มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน'];

function PurchaseReport({ orders, vendors, items, groups, lines, receipts }: { orders:Row[]; vendors:Row[]; items:Row[]; groups:Row[]; lines:Row[]; receipts:Row[] }) {
  void groups;
  const currentFy = Number(fiscalYearFor(today()));
  const years: number[] = [];
  for (let y = currentFy - 5; y <= currentFy + 1; y++) years.push(y);

  const [draft, setDraft] = useState({ fy: String(currentFy), month: '', vendorId: '', itemId: '' });
  const [applied, setApplied] = useState(draft);

  const monthOptions = useMemo(() => {
    const startYear = Number(draft.fy) - 544;
    return THAI_MONTHS.map((label, i) => {
      const m = ((9 + i) % 12) + 1;               // ต.ค.=10 ... ก.ย.=9
      const y = m >= 10 ? startYear : startYear + 1;
      return { label, key: `${y}-${String(m).padStart(2, '0')}` };
    });
  }, [draft.fy]);

  const shortMonthLabel = (dateVal: unknown) => {
    const [y, m] = monthKeyOf(dateVal).split('-');
    const mi = Number(m) - 1;
    return y && mi >= 0 && mi < 12 ? `${THAI_MONTH_SHORT[mi]} ${Number(y) + 543}` : '—';
  };

  const report = useMemo(() => {
    const itemById = new Map(items.map((x) => [String(x.id), x]));
    const vendorById = new Map(vendors.map((x) => [String(x.id), x]));

    // วงเงิน = ยอดรวมของใบสั่งซื้อทั้งใบ
    const poTotal = new Map<string, number>();
    lines.forEach((l) => {
      const k = String(l.purchase_order_id);
      poTotal.set(k, (poTotal.get(k) ?? 0) + Number(l.pack_qty ?? l.quantity ?? 0) * Number(l.unit_price || 0));
    });

    const orderOk = (o: Row) =>
      String(o.status ?? '').toUpperCase() !== 'CANCELLED' &&
      fiscalYearFor(String(o.order_date ?? '').slice(0, 10)) === applied.fy &&
      (!applied.month || monthKeyOf(o.order_date) === applied.month) &&
      (!applied.vendorId || String(o.vendor_id) === applied.vendorId);

    const okOrders = orders.filter(orderOk).sort((a, b) =>
      String(a.order_date ?? '').localeCompare(String(b.order_date ?? '')) || String(a.doc_no).localeCompare(String(b.doc_no), 'th', { numeric: true }));

    const rows: Row[] = [];
    okOrders.forEach((o) => {
      // ประเภทการรับ (ซื้อ/จ้าง/เช่า) จากใบรับเข้าที่อ้างถึงใบสั่งซื้อนี้
      const receiptType = [...new Set(receipts
        .filter((r) => String(r.status ?? '').toUpperCase() !== 'CANCELLED' &&
          (String(r.purchase_order_id ?? '') === String(o.id) || String(r.po_doc_no ?? '') === String(o.doc_no)))
        .map((r) => String(r.receipt_type_label)))].join(', ') || '—';
      lines.filter((l) => String(l.purchase_order_id) === String(o.id) && (!applied.itemId || String(l.item_id) === applied.itemId))
        .forEach((l) => {
          const item = itemById.get(String(l.item_id));
          const vendorName = vendorById.get(String(o.vendor_id))?.name ?? o.vendor_name ?? '—';
          const price = Number(l.pack_qty ?? l.quantity ?? 0) * Number(l.unit_price || 0);
          rows.push({
            receiptType,
            month: shortMonthLabel(o.order_date),
            work: String(item?.name ?? '—'),
            budget: poTotal.get(String(o.id)) ?? 0,
            price,
            method: 'เฉพาะเจาะจง',
            bidder: vendorName,
            offered: price,
            winner: vendorName,
            agreed: price,
            reason: 'ราคาเหมาะสม',
            contract: `${o.doc_no} ลงวันที่ ${dateText(String(o.order_date ?? ''))}`,
          });
        });
    });
    return { rows, total: rows.reduce((s, r) => s + r.price, 0) };
  }, [applied, orders, lines, items, vendors, receipts]);

  const headers = [
    'ลำดับที่',
    'ประเภทการรับ',
    'เดือน',
    'รายการที่จัดซื้อหรือจัดจ้าง',
    'วงเงินที่จัดซื้อหรือจัดจ้าง (บาท)',
    'ราคา (บาท)',
    'วิธีซื้อหรือจ้าง',
    'รายชื่อผู้เสนอราคา',
    'ราคาที่เสนอ',
    'ผู้ได้รับคัดเลือก',
    'ราคาที่ตกลงซื้อหรือจ้าง',
    'เหตุผลที่คัดเลือกโดยสรุป',
    'เลขที่และวันที่ของสัญญาหรือข้อตกลงในการซื้อหรือจ้าง',
  ];

  const exportExcel = () => {
    const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const body = report.rows.map((r, i) =>
      `<tr><td>${i + 1}</td><td>${esc(r.receiptType)}</td><td>${esc(r.month)}</td><td>${esc(r.work)}</td><td>${fixPrice(r.budget)}</td><td>${fixPrice(r.price)}</td><td>${esc(r.method)}</td><td>${esc(r.bidder)}</td><td>${fixPrice(r.offered)}</td><td>${esc(r.winner)}</td><td>${fixPrice(r.agreed)}</td><td>${esc(r.reason)}</td><td>${esc(r.contract)}</td></tr>`).join('');
    const html = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"></head><body><table border="1"><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></body></html>`;
    const blob = new Blob(['\ufeff' + html], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `รายงานจัดซื้อ-${applied.fy}${applied.month ? '-' + applied.month : ''}.xls`;
    a.click(); URL.revokeObjectURL(url);
  };

  return (
    <section className="monthly-panel purchase-report-panel">
      <div className="monthly-filter-grid no-print">
        <div className="monthly-field">
          <label className="monthly-label" htmlFor="prFy">ปีงบประมาณ พ.ศ.</label>
          <select id="prFy" className="monthly-select" value={draft.fy} onChange={(e) => setDraft({ ...draft, fy: e.target.value, month: '' })}>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        <div className="monthly-field">
          <label className="monthly-label" htmlFor="prMonth">เดือน</label>
          <select id="prMonth" className="monthly-select" value={draft.month} onChange={(e) => setDraft({ ...draft, month: e.target.value })}>
            <option value="">ทั้งหมด</option>
            {monthOptions.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </select>
        </div>
        <div className="monthly-field">
          <label className="monthly-label" htmlFor="prVendor">บริษัทขาย</label>
          <select id="prVendor" className="monthly-select" value={draft.vendorId} onChange={(e) => setDraft({ ...draft, vendorId: e.target.value })}>
            <option value="">ทุกบริษัท</option>
            {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </div>
        <div className="monthly-field">
          <label className="monthly-label" htmlFor="prItem">รายการน้ำยา</label>
          <select id="prItem" className="monthly-select" value={draft.itemId} onChange={(e) => setDraft({ ...draft, itemId: e.target.value })}>
            <option value="">ทุกรายการ</option>
            {items.map((it) => <option key={it.id} value={it.id}>{it.code ? `${it.code} — ` : ''}{it.name}</option>)}
          </select>
        </div>
      </div>

      <div className="monthly-actions no-print">
        <button type="button" className="monthly-btn-run" onClick={() => setApplied(draft)}>ดูรายงาน</button>
        <button type="button" className="monthly-btn-actual" onClick={exportExcel}>ส่งออก Excel</button>
      </div>

      <div className="monthly-meta-line">พบ {report.rows.length} รายการ · ราคาตามรายการรวม {money(report.total)} บาท</div>

      <div className="monthly-table-wrap">
        <table className="monthly-table purchase-table">
          <colgroup>{[3.5, 5, 5.5, 13, 8.5, 7.5, 7, 9.5, 7.5, 9.5, 7.5, 7, 9].map((w, i) => <col key={i} style={{ width: `${w}%` }}/>)}</colgroup>
          <thead>
            <tr>{headers.map((h) => <th key={h}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {report.rows.map((r, i) => (
              <tr key={i}>
                <td className="num">{i + 1}</td>
                <td>{r.receiptType}</td>
                <td>{r.month}</td>
                <td className="wrap">{r.work}</td>
                <td className="num">{money(r.budget)}</td>
                <td className="num">{money(r.price)}</td>
                <td className="wrap">{r.method}</td>
                <td className="wrap">{r.bidder}</td>
                <td className="num">{money(r.offered)}</td>
                <td className="wrap">{r.winner}</td>
                <td className="num">{money(r.agreed)}</td>
                <td className="wrap">{r.reason}</td>
                <td className="wrap">{r.contract}</td>
              </tr>
            ))}
            {report.rows.length === 0 && <tr><td colSpan={headers.length} className="empty-row">ไม่พบข้อมูลจัดซื้อตามเงื่อนไขที่เลือก</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}



function IssueReport({ issues, issueLines, movements, items, departments, lots }: { issues:Row[]; issueLines:Row[]; movements:Row[]; items:Row[]; departments:Row[]; lots:Row[] }) {
  const currentFy = Number(fiscalYearFor(today()));
  const years: number[] = [];
  for (let y = currentFy - 5; y <= currentFy + 1; y++) years.push(y);

  const [draft, setDraft] = useState({ fy: String(currentFy), month: '', departmentId: '' });
  const [applied, setApplied] = useState(draft);
  const [asOf, setAsOf] = useState(() => new Date());

  const monthOptions = useMemo(() => {
    const startYear = Number(draft.fy) - 544;
    return THAI_MONTHS.map((label, i) => {
      const m = ((9 + i) % 12) + 1;
      const y = m >= 10 ? startYear : startYear + 1;
      return { label, key: `${y}-${String(m).padStart(2, '0')}` };
    });
  }, [draft.fy]);

  const dmyBe = (v: unknown) => {
    const [y, m, d] = String(v ?? '').slice(0, 10).split('-');
    return y && m && d ? `${d}/${m}/${Number(y) + 543}` : '—';
  };
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${pad(asOf.getDate())}/${pad(asOf.getMonth() + 1)}/${asOf.getFullYear()} ${pad(asOf.getHours())}:${pad(asOf.getMinutes())}`;

  // 1 แถว = 1 รายการตัดจ่ายจาก stock_movements (แยกตาม Lot)
  // ใบเบิกที่ลงรายการแล้วแต่ไม่มี movement จะดึงจาก issue_lines แทน
  const rows = useMemo(() => {
    const pickLot = (r?: Row | null) => {
      if (!r) return '';
      for (const k of ['lot_no', 'lot_number', 'lot', 'batch_no', 'batch_number']) {
        const v = r[k]; if (v != null && String(v).trim() !== '') return String(v).trim();
      }
      return '';
    };
    const issueById = new Map(issues.map((x) => [String(x.id), x]));
    const issueByDoc = new Map(issues.map((x) => [String(x.doc_no), x]));
    const itemById = new Map(items.map((x) => [String(x.id), x]));
    const lotById = new Map(lots.map((x) => [String(x.id), x]));
    const lotOf = (r: Row) => pickLot(r) || pickLot(lotById.get(String(r.lot_id ?? r.stock_lot_id ?? r.inventory_lot_id ?? ''))) || '-';
    const out: Row[] = [];
    const covered = new Set<string>();

    const push = (iss: Row, r: Row, qty: number, price: number, fallbackDate?: unknown) => {
      const date = String(iss.issue_date ?? fallbackDate ?? '').slice(0, 10);
      if (fiscalYearFor(date) !== applied.fy) return;
      if (applied.month && periodKey(iss, date) !== applied.month) return;
      if (applied.departmentId && String(iss.department_id) !== applied.departmentId) return;
      const item = itemById.get(String(r.item_id));
      out.push({
        date, created: String(r.created_at ?? ''),
        dept: iss.department_name ?? '—', docNo: iss.doc_no ?? '—',
        item: item?.name ?? '—', lot: lotOf(r),
        price, qty, unit: item?.unit ?? '—',
      });
    };

    movements.forEach((m) => {
      if (m.kind !== 'issue' || isCancelledMovement(m)) return;
      const qty = Number(m.qty_out ?? m.quantity_out ?? 0);
      if (!(qty > 0)) return;
      const iss = issueById.get(String(m.source_id || m.reference_id)) ?? issueByDoc.get(String(m.doc_no));
      if (!iss || ['CANCELLED', 'REVERSED'].includes(String(iss.status ?? '').toUpperCase())) return;
      covered.add(String(iss.id));
      push(iss, m, qty, Number(m.unit_cost || 0), m.movement_date);
    });

    issueLines.forEach((l) => {
      const iss = issueById.get(String(l.issue_id));
      if (!iss || covered.has(String(iss.id)) || String(iss.status ?? '').toUpperCase() !== 'POSTED') return;
      const qty = Number(l.quantity ?? 0);
      if (!(qty > 0)) return;
      const item = itemById.get(String(l.item_id));
      push(iss, l, qty, Number(l.unit_cost ?? l.unit_price ?? item?.reference_price ?? 0));
    });

    return out.sort((a, b) => a.date.localeCompare(b.date) || String(a.docNo).localeCompare(String(b.docNo), 'th', { numeric: true }) || a.created.localeCompare(b.created));
  }, [applied, issues, issueLines, movements, items, lots]);

  const headers = ['#', 'หน่วยงานที่เบิก', 'เลขที่ใบเบิก', 'วันที่เบิก', 'รายการน้ำยา', 'Lot', 'ราคาต่อหน่วย', 'จำนวนที่เบิก', 'หน่วย'];

  const exportExcel = () => {
    const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const body = rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.dept)}</td><td>${esc(r.docNo)}</td><td>${dmyBe(r.date)}</td><td>${esc(r.item)}</td><td>${esc(r.lot)}</td><td>${fixPrice(r.price)}</td><td>${r.qty.toFixed(3)}</td><td>${esc(r.unit)}</td></tr>`).join('');
    const html = `<html><head><meta charset="utf-8"></head><body><table border="1"><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></body></html>`;
    const url = URL.createObjectURL(new Blob(['\ufeff' + html], { type: 'application/vnd.ms-excel;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = `เบิกจ่ายตามหน่วยงาน-${applied.fy}${applied.month ? '-' + applied.month : ''}.xls`;
    a.click(); URL.revokeObjectURL(url);
  };

  return (
    <section className="monthly-panel">
      <div className="ir-banner">รายงานการเบิกจ่ายตามหน่วยงาน</div>

      <div className="monthly-filter-grid no-print">
        <div className="monthly-field">
          <label className="monthly-label" htmlFor="irFy">ปีงบประมาณ พ.ศ.</label>
          <select id="irFy" className="monthly-select" value={draft.fy} onChange={(e) => setDraft({ ...draft, fy: e.target.value, month: '' })}>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        <div className="monthly-field">
          <label className="monthly-label" htmlFor="irMonth">เดือน</label>
          <select id="irMonth" className="monthly-select" value={draft.month} onChange={(e) => setDraft({ ...draft, month: e.target.value })}>
            <option value="">ทั้งหมด</option>
            {monthOptions.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </select>
        </div>
        <div className="monthly-field">
          <label className="monthly-label" htmlFor="irDept">หน่วยงานที่เบิก</label>
          <select id="irDept" className="monthly-select" value={draft.departmentId} onChange={(e) => setDraft({ ...draft, departmentId: e.target.value })}>
            <option value="">ทุกหน่วยงาน</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
      </div>

      <div className="monthly-actions no-print">
        <button type="button" className="monthly-btn-run" onClick={() => { setApplied(draft); setAsOf(new Date()); }}>ดูรายงาน</button>
        <button type="button" className="monthly-btn-actual" onClick={exportExcel}>ส่งออก Excel</button>
      </div>

      <div className="ir-sheet">
        <div className="ir-meta">พบ {rows.length} รายการตาม Lot · ข้อมูล ณ {stamp}</div>
        <div className="ir-table-wrap">
          <table className="ir-table">
            <thead>
              <tr>{headers.map((h, i) => <th key={h} className={i === 6 || i === 7 ? 'num' : ''}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>{i + 1}</td><td>{r.dept}</td><td>{r.docNo}</td><td>{dmyBe(r.date)}</td><td className="wrap">{r.item}</td><td>{r.lot}</td>
                  <td className="num">{money(r.price)}</td><td className="num">{money(r.qty)}</td><td>{r.unit}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={headers.length} className="empty-row">ไม่พบข้อมูลการเบิกจ่ายตามเงื่อนไขที่เลือก</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function EntryModal({ kind, items, vendors, departments, staff, groups, uoms, warehouses, orders, purchaseOrderLines, issues, onClose, onSubmit, busy }: { kind:NonNullable<ModalKind>; items:Row[]; vendors:Row[]; departments:Row[]; staff:Row[]; groups:Row[]; uoms:Row[]; warehouses:Row[]; orders:Row[]; purchaseOrderLines:Row[]; issues:Row[]; onClose:()=>void; onSubmit:(event:FormEvent<HTMLFormElement>)=>void; busy:boolean }) {
  const [lineCount,setLineCount]=useState(1);
  const [poLines,setPoLines]=useState<Row[]>([]);
  const [generatedCode,setGeneratedCode]=useState('');
  const [codeLoading,setCodeLoading]=useState(false);
  const [codeError,setCodeError]=useState('');
  const [orderDate,setOrderDate]=useState(today());
  const [fiscalYear,setFiscalYear]=useState(fiscalYearFor(today()));
  const [deliveryDays,setDeliveryDays]=useState(60);
  const [expectedDeliveryDate,setExpectedDeliveryDate]=useState(addDateDays(today(),60));
  const [,setOrderTotal]=useState(0);
  const [issueFiscalYear,setIssueFiscalYear]=useState(fiscalYearFor(today()));
  const [issueMonth,setIssueMonth]=useState(new Date().toISOString().slice(0,7));
  const [issueDate,setIssueDate]=useState(today());
  const [issueMonthTouched,setIssueMonthTouched]=useState(false);
  const [receiptDate,setReceiptDate]=useState(today());
  const [receiptMonth,setReceiptMonth]=useState(today().slice(0,7));
  const [receiptMonthTouched,setReceiptMonthTouched]=useState(false);
  const issueBounds=fyMonthBounds(Number(fiscalYearFor(issueDate)));
  const receiptBounds=fyMonthBounds(Number(fiscalYearFor(receiptDate)));
  const [issueNumber,setIssueNumber]=useState('');
  const [issueUnitMap,setIssueUnitMap]=useState<Record<number,string>>({});
  const [issueItemMap,setIssueItemMap]=useState<Record<number,string>>({});
    const [orderRows, setOrderRows] = useState<{ uid: number; item_id: string; qty: string; price: string }[]>([
    { uid: 1, item_id: '', qty: '1', price: '0' },
  ]);
  const computedOrderTotal = round3(
    orderRows.reduce((sum, r) => sum + round3(Number(r.qty || 0) * Number(r.price || 0)), 0)
  );


  const [orderLineTotals,setOrderLineTotals]=useState<number[]>([0]);
  const getNextOrderNumber = (year:string) => Math.max(0, ...orders.filter((row)=>String(row.fiscal_year)===year).map((row)=>Number(row.order_number)||0)) + 1;
  const nextOrderNumber = getNextOrderNumber(fiscalYear);
  const [purchaseNumber,setPurchaseNumber]=useState(`${nextOrderNumber}/${fiscalYear}`);
  const recalculateOrderTotal = (event: FormEvent<HTMLFormElement>) => {
    if (kind !== 'orders') return;
    const form = new FormData(event.currentTarget);
    const totals = Array.from({length: lineCount}, (_, index) =>
      round3(Number(form.get(`quantity_${index}`)||0) * Number(form.get(`unit_price_${index}`)||0)));
    setOrderLineTotals(totals); setOrderTotal(round3(totals.reduce((sum, value)=>sum+value, 0)));
  };
  useEffect(()=>{
    if(kind!=='supplies'&&kind!=='departments')return;
    let active=true;
    setGeneratedCode('');setCodeError('');setCodeLoading(true);
    const rpc=kind==='supplies'?'legacy_next_item_code':'legacy_next_department_code';
    void (async()=>{
      try {
        const {data,error}=await supabase.rpc(rpc);
        if(!active)return;
        if(error) setCodeError('สร้างรหัสอัตโนมัติไม่ได้ กรุณาติดตั้ง LEGACY_SCHEMA_SETUP.sql เวอร์ชันล่าสุด');
        else setGeneratedCode(String(data??''));
      } catch {
        if(active)setCodeError('เชื่อมต่อเพื่อสร้างรหัสไม่ได้');
      } finally {
        if(active)setCodeLoading(false);
      }
    })();
    return()=>{active=false;};
  },[kind]);
  useEffect(()=>{
    if(kind!=='issues')return;
    const yearShort=String(issueFiscalYear).slice(-2);
    const existing=(issues??[]).filter((row)=>String(row.fiscal_year)===String(issueFiscalYear));
    const max=Math.max(0,...existing.map((row)=>Number(String(row.doc_no??'').split('-').pop()||0)));
    setIssueNumber(`ISS-${yearShort}-${String(max+1).padStart(4,'0')}`);
  },[issueFiscalYear,issues]);

const issueLineFields=Array.from({length:lineCount},(_,index)=>{
  const unit=issueUnitMap[index]??'';

  // พัสดุที่ถูกเลือกในแถวอื่นแล้ว (ไม่นับแถวนี้)
  const usedInOtherRows=new Set(
    Object.entries(issueItemMap)
      .filter(([row,val])=>Number(row)!==index && val)
      .map(([,val])=>String(val))
  );

  const rowOptions=items
    .filter((x)=>x.active!==false)
    .filter((x)=>!usedInOtherRows.has(String(x.id)))
    .map((x)=>({value:String(x.id),label:`${x.code} · ${x.name} (${x.unit})`}));

  return (
    <tr key={index}>
      <td style={{textAlign:'center',width:'35px'}}>{index+1}</td>
      <td style={{width:'320px'}}>
        <SearchableSelect
          name={`issue_item_id_${index}`}
          options={rowOptions}
          placeholder="พิมพ์รหัสหรือชื่อพัสดุ"
          onChange={(val)=>{
            const v=String(val??'');
            // กันซ้ำอีกชั้น เผื่อกรณีเลือกได้ก่อนรายการอัปเดต
            if(v && usedInOtherRows.has(v)){
              alert('พัสดุนี้ถูกเลือกไว้ในแถวอื่นแล้ว กรุณาเลือกรายการอื่น');
              return;
            }
            const matchedItem=items.find((x)=>String(x.id)===v);
            setIssueItemMap(prev=>({...prev,[index]:v}));
            setIssueUnitMap(prev=>({...prev,[index]:matchedItem?.unit??''}));
          }}
        />
      </td>
      <td style={{width:'120px',textAlign:'center',fontWeight:'500'}}>{unit||'—'}</td>
      <td style={{width:'110px',textAlign:'right'}}>
        <input type="number" name={`issue_quantity_${index}`} required min="1" step="1"
          style={{width:'100%',textAlign:'center'}} defaultValue="1"/>
      </td>
      <td style={{width:'55px',textAlign:'center'}}>
        <button type="button" className="order-line-remove" onClick={()=>{
          setLineCount((count)=>Math.max(1,count-1));
          setIssueUnitMap(prev=>{const n={...prev};delete n[index];return n;});
          setIssueItemMap(prev=>{const n={...prev};delete n[index];return n;});
        }}>ลบ</button>
      </td>
    </tr>
  );
});

  const modalTitle:Record<NonNullable<ModalKind>,string>={supplies:'เพิ่มรายการพัสดุ/น้ำยา',vendors:'เพิ่มบริษัทผู้ขาย',departments:'เพิ่มหน่วยงาน',staff:'เพิ่มเจ้าหน้าที่',orders:'สร้างใบสั่งซื้อ',receipts:'บันทึกรับเข้าคลัง',issues:'สร้างใบเบิก (ร่าง)',opening:'บันทึกยอดยกมา'};
    const orderLineFields = orderRows.map((r, index) => {
    const usedInOtherRows = new Set(
      orderRows.filter((o) => o.uid !== r.uid && o.item_id).map((o) => String(o.item_id))
    );
    const rowOptions = items
      .filter((x) => x.active !== false)
      .filter((x) => !usedInOtherRows.has(String(x.id)))
      .map((x) => ({ value: String(x.id), label: `${x.code} · ${x.name} (${x.unit})` }));
    const rowTotal = round3(Number(r.qty || 0) * Number(r.price || 0));

    return (
      <div className="wide purchase-order-line" key={r.uid}>
        <div className="order-line-heading" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong>รายการที่ {index + 1}</strong>
          {orderRows.length > 1 && (
            <button
              type="button"
              onClick={() => setOrderRows((prev) => prev.filter((x) => x.uid !== r.uid))}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '4px 10px',
                borderRadius: 6,
                border: '1px solid #fecaca',
                background: '#fef2f2',
                color: '#dc2626',
                fontWeight: 600,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              <Trash2 size={14} /> ลบรายการ
            </button>
          )}
        </div>
        <div className="order-line-fields">
          <label>
            รายการพัสดุ
            <SearchableSelect
              name={`item_id_${index}`}
              defaultSelected={r.item_id}
              options={rowOptions}
              placeholder="พิมพ์รหัสหรือชื่อพัสดุ"
              onChange={(val) => {
                const v = String(val ?? '');
                if (v && usedInOtherRows.has(v)) {
                  alert('พัสดุนี้ถูกเลือกไว้ในแถวอื่นแล้ว กรุณาเลือกรายการอื่น');
                  return;
                }
                setOrderRows((prev) => prev.map((x) => (x.uid === r.uid ? { ...x, item_id: v } : x)));
              }}
            />
          </label>
          <label>
            จำนวน (Pack)
            <input
              type="number"
              name={`quantity_${index}`}
              required
              min="1"
              step="1"
              value={r.qty}
              onChange={(e) => setOrderRows((prev) => prev.map((x) => (x.uid === r.uid ? { ...x, qty: e.target.value } : x)))}
            />
          </label>
          <label>
            ราคา / Pack (บาท)
            <input
              type="number"
              name={`unit_price_${index}`}
              required
              min="0"
              step="0.001"
              value={r.price}
              onChange={(e) => setOrderRows((prev) => prev.map((x) => (x.uid === r.uid ? { ...x, price: e.target.value } : x)))}
            />
          </label>
        </div>
        <div className="order-line-total">
          รวมรายการ <strong>{money(rowTotal)}</strong>
        </div>
      </div>
    );
  });

  const lineFields=Array.from({length:lineCount},(_,index)=><div className={`wide ${kind==='orders'?'purchase-order-line':''}`} key={index}><div className="order-line-heading"><strong>รายการที่ {index+1}</strong>{kind==='orders'&&lineCount>1&&index===lineCount-1&&<button type="button" className="order-line-remove" onClick={()=>{setLineCount((count)=>Math.max(1,count-1));setOrderLineTotals((totals)=>{const next=totals.slice(0,-1);setOrderTotal(next.reduce((sum,value)=>sum+value,0));return next;});}}>ลบ</button>}</div><div className={kind==='orders'?'order-line-fields':'entry-line-fields'}><label>รายการพัสดุ<SearchableSelect name={`item_id_${index}`} options={items.filter((x)=>x.active!==false).map((x)=>({value:String(x.id),label:`${x.code} · ${x.name} (${x.unit})`}))} placeholder="พิมพ์รหัสหรือชื่อพัสดุ"/></label>{kind==='orders'?<><label>จำนวน (Pack)<input type="number" name={`quantity_${index}`} required min="1" step="1"/></label><label>ราคา / Pack (บาท)<input type="number" name={`unit_price_${index}`} required min="0" step="0.001" defaultValue="0"/></label></>:<><label>จำนวน<input type="number" name={`quantity_${index}`} required min="1" step="1"/></label>{kind==='receipts'&&<><label>ราคาต่อหน่วย (บาท)<input type="number" name={`unit_price_${index}`} min="0" step="0.001" defaultValue="0"/></label><label>เลขที่ Lot<input name={`lot_no_${index}`}/></label><label>วันหมดอายุ<input type="date" name={`expires_on_${index}`}/></label></>}</>}</div>{kind==='orders'&&<div className="order-line-total">รวมรายการ <strong>{money(orderLineTotals[index]??0)}</strong></div>}</div>);

  const receiptLineFields = poLines.length > 0 ? poLines.map((pl, index) => {
    const item = items.find((x) => String(x.id) === String(pl.item_id));
    const upp = Number(item?.units_per_pack || 1);
    const poPackQty = pl.pack_qty ?? pl.quantity ?? '';
    return (
      <tr key={pl.id ?? index}>
        <td style={{ textAlign: 'center', width: '40px' }}>{index + 1}</td>
        <td>
          <strong>{item?.name ?? pl.item_id}</strong>
          <div className="small-note" style={{ color: '#65746b', marginTop: 2 }}>
            {item?.code ? `${item.code} · ` : ''}หน่วยเบิก: {item?.unit ?? '—'}
            {upp > 1 ? ` (1 Pack = ${upp} ${item?.unit ?? 'ชิ้น'})` : ''}
          </div>
          <input type="hidden" name={`receipt_item_id_${index}`} value={pl.item_id} />
        </td>
        <td style={{ textAlign: 'center', width: '130px' }}>
          <input style={{ width: '100%', textAlign: 'center', background: '#f4f6f4', border: '1px solid #d4ded7', borderRadius: '6px', padding: '6px' }} name={`po_quantity_${index}`} readOnly defaultValue={poPackQty} />
        </td>
        <td style={{ width: '140px' }}>
          <input style={{ width: '100%', textAlign: 'center', fontWeight: '600' }} type="number" name={`receipt_quantity_${index}`} required min="1" step="1" defaultValue={poPackQty} />
        </td>
        <td style={{ width: '140px' }}>
          <input style={{ width: '100%' }} name={`receipt_lot_no_${index}`} placeholder="ระบุ Lot" />
        </td>
        <td style={{ width: '160px' }}>
          <input style={{ width: '100%' }} type="date" name={`receipt_expires_on_${index}`} />
        </td>
      </tr>
    );
  }) : (
    <tr>
      <td colSpan={6} className="empty-row" style={{ padding: '24px', textAlign: 'center', color: '#728078' }}>
        กรุณาเลือก Order_number เพื่อโหลดรายการสินค้าจากใบสั่งซื้อ
      </td>
    </tr>
  );


  const warehouseSelect=<label>คลัง<select name="warehouse_id" required defaultValue=""><option value="" disabled>เลือกคลัง</option>{warehouses.map((x)=><option key={x.id} value={x.id}>{x.code?`${x.code} · `:''}{x.name}</option>)}</select></label>;
  return <div className="modal-backdrop" onMouseDown={(e)=>e.target===e.currentTarget&&onClose()}><section className={`modal draft-modal ${kind==='orders'?'purchase-order-modal':''}`} style={{maxWidth:1050,width:'95vw',maxHeight:'92vh',overflow:'auto'}}><div className="modal-top"><div className="modal-title-icon"><FileText size={18}/></div><button className="icon-button" onClick={onClose} aria-label="ปิด"><X size={18}/></button></div><h2>{modalTitle[kind]}</h2><p className="modal-intro">ข้อมูลจะบันทึกลงตารางเดิมใน Supabase ภายใต้บัญชีที่เข้าสู่ระบบ</p><form onSubmit={onSubmit} onInput={recalculateOrderTotal}><input type="hidden" name="line_count" value={kind === 'orders' ? orderRows.length : lineCount}/>
<div className={`form-grid ${kind==='orders'?'purchase-order-form-grid':''} ${kind==='supplies'?'supplies-form-grid':''}`}>
    {kind==='supplies'&&<>
      <div>
        <label>รหัสพัสดุ / น้ำยา *</label>
        <input name="code" value={generatedCode} readOnly required placeholder={codeLoading?'กำลังสร้างรหัส…':'สร้างรหัสไม่ได้'} maxLength={40}/>
        <div style={{fontSize:12,color:'#1e40af',marginTop:4}}>ระบบสร้างรหัสอัตโนมัติ และรหัสนี้แก้ไขไม่ได้</div>
      </div>
      <div>
        <label>ชื่อพัสดุ / น้ำยา *</label>
        <input name="name" required placeholder="เช่น Container 40 ml Gray with spoon"/>
      </div>

      <div>
        <label>รายการทดสอบ</label>
        <input name="test_name" placeholder="เช่น กระป๋องใส่อุจจาระ"/>
      </div>
      <div>
        <label>กลุ่มน้ำยา / หมวดพัสดุ *</label>
        <select name="item_group_id" required defaultValue="">
          <option value="" disabled>เลือกกลุ่มน้ำยา</option>
          {groups.map((x)=><option key={x.id} value={x.id}>{x.code ? `${x.code} — ` : ''}{x.name}</option>)}
        </select>
      </div>

      <div>
        <label>หน่วยนับหลัก *</label>
        <select name="base_uom_id" required defaultValue="">
          <option value="" disabled>เลือกหน่วยนับ</option>
          {uoms.map((x)=><option key={x.id} value={x.id}>{x.code ? `${x.code} — ` : ''}{x.name}</option>)}
        </select>
      </div>
      <div>
        <label>หน่วยบรรจุ</label>
        <select name="pack_uom_id" defaultValue="">
          <option value="">เลือกหน่วยบรรจุ</option>
          {uoms.map((x)=><option key={x.id} value={x.id}>{x.code ? `${x.code} — ` : ''}{x.name}</option>)}
        </select>
      </div>

      <div>
        <label>จำนวนต่อแพ็ก</label>
        <input name="units_per_pack" type="number" min="1" step="1" defaultValue="1"/>
      </div>
      <div>
        <label>การเก็บรักษา *</label>
        <select name="storage_condition" defaultValue="อุณหภูมิห้อง">
          <option value="อุณหภูมิห้อง">อุณหภูมิห้อง</option>
          <option value="2-8°C">2-8°C</option>
          <option value="-20°C">-20°C</option>
          <option value="แช่แข็ง">แช่แข็ง</option>
        </select>
      </div>

      <div style={{display:'flex',gap:24,alignItems:'center',marginTop:6}}>
        <label className="checkbox-label"><input type="checkbox" name="track_lot" defaultChecked/> ติดตาม Lot</label>
      </div>
      <div style={{display:'flex',gap:24,alignItems:'center',marginTop:6}}>
        <label className="checkbox-label"><input type="checkbox" name="track_expiry" defaultChecked/> ติดตามวันหมดอายุ</label>
      </div>

      <div>
        <label>จุดสั่งซื้อซ้ำ</label>
        <input name="reorder_level" type="number" min="0" step="1" defaultValue="0"/>
      </div>
      <div>
        <label>แจ้งเตือนก่อนหมดอายุ (วัน)</label>
        <input name="expiry_alert_days" type="number" min="0" step="1" defaultValue="180"/>
      </div>

      <div>
        <label>ราคามาตรฐาน/ชิ้น (บาท)</label>
        <input name="reference_price" type="number" min="0" step="0.001" defaultValue="0"/>
      </div>
      <div>
        <label>ราคาต่อแพ็ก (บาท)</label>
        <input name="pack_price" type="number" min="0" step="0.001" defaultValue="0"/>
      </div>

      <div className="wide" style={{marginTop:4}}>
        <label className="checkbox-label"><input type="checkbox" name="is_active" defaultChecked/> เปิดใช้งาน</label>
      </div>

      <label className="wide">
        หมายเหตุ
        <textarea name="description" rows={2} placeholder="เช่น กระป๋อง Stool (บาท/กระป๋อง) 2 b x 1000t=2000"/>
      </label>
    </>}
    {kind==='vendors'&&<><label className="wide">ชื่อบริษัท<input name="name" required/></label><label>เลขผู้เสียภาษี (schema เดิมเก็บเป็นตัวเลข)<input name="tax_id" inputMode="numeric" pattern="[0-9]*"/></label><p className="small-note wide">ตารางเดิมเก็บเลขผู้เสียภาษีเป็น bigint จึงรักษาเลข 0 นำหน้าไม่ได้ หากเลขเริ่มด้วย 0 ให้เว้นช่องนี้ไว้</p><label>ผู้ติดต่อ<input name="contact_name"/></label><label>โทรศัพท์<input name="phone"/></label><label className="wide">ที่อยู่<textarea name="address" rows={2}/></label></>}
    {kind==='departments'&&<><label>รหัสหน่วยงาน<input name="code" value={generatedCode} readOnly required placeholder={codeLoading?'กำลังสร้างรหัส…':'สร้างรหัสไม่ได้'}/></label><label>ชื่อหน่วยงาน<input name="name" required/></label><label>ผู้ประสานงาน<input name="contact_name"/></label><label>โทรศัพท์<input name="phone"/></label></>}
    {kind==='staff'&&<><label>ชื่อ-นามสกุล<input name="full_name" required/></label><label>ตำแหน่ง<input name="job_title"/></label><label className="wide">หน้าที่<input name="duty"/></label></>}
    {kind==='orders'&&<><label>Year *<input name="fiscal_year_preview" value={fiscalYear} required inputMode="numeric" onChange={(event)=>{const value=event.target.value;setFiscalYear(value);setPurchaseNumber(`${getNextOrderNumber(value)}/${value}`);}}/></label><label>Order_number<input name="order_number_preview" value={nextOrderNumber} readOnly/></label><label>เลขที่ใบสั่งซื้อ *<input name="purchase_number_preview" value={purchaseNumber} required onChange={(event)=>setPurchaseNumber(event.target.value)}/></label><label>OrderDate *<input type="date" name="doc_date" required value={orderDate} onChange={(event)=>{const value=event.target.value;setOrderDate(value);const year=fiscalYearFor(value);setFiscalYear(year);setPurchaseNumber(`${getNextOrderNumber(year)}/${year}`);setExpectedDeliveryDate(addDateDays(value,deliveryDays));}}/></label><label>รหัสโครงการ<input name="project_code" placeholder="กรอกรหัสโครงการ (ถ้ามี)"/></label><label>ระยะเวลาส่งมอบ (วัน) *<input type="number" name="delivery_days" min="0" step="1" required value={deliveryDays} onChange={(event)=>{const value=Number(event.target.value);setDeliveryDays(value);setExpectedDeliveryDate(addDateDays(orderDate,value));}}/></label><label>กำหนดวันส่งมอบ<input type="date" name="expected_delivery_date" required value={expectedDeliveryDate} onChange={(event)=>setExpectedDeliveryDate(event.target.value)}/></label><label className="wide">บริษัทผู้ขาย *<SearchableSelect name="vendor_id" options={vendors.map((x)=>({value:String(x.id),label:x.name}))} placeholder="พิมพ์ชื่อบริษัทผู้ขาย"/></label><div className="wide purchase-lines-heading"><strong>รายการสินค้า *</strong><span>ระบุจำนวนและราคาเป็น Pack</span></div>{orderLineFields}<div className="wide purchase-order-total">ยอดรวมใบสั่งซื้อ <strong>{money(computedOrderTotal)}:บาท</strong></div><label className="wide">หมายเหตุ<textarea name="note" rows={2}/></label><p className="small-note wide">Year และ Purchase number ที่กรอกจะเก็บในหมายเหตุ ส่วนเลขทางการยังสร้างจากฐานข้อมูลเพื่อป้องกันเลขซ้ำ · รหัสโครงการและข้อมูลส่งมอบก็เก็บในหมายเหตุเช่นกัน</p></>}
    {kind==='receipts'&&<><label className="wide">Order_number *<select name="purchase_order_id" required defaultValue="" onChange={(event)=>{const pid=event.target.value;setPoLines(pid?(purchaseOrderLines??[]).filter((l)=>String(l.purchase_order_id)===pid):[]);setLineCount(pid?Math.max(1,(purchaseOrderLines??[]).filter((l)=>String(l.purchase_order_id)===pid).length):1);}}><option value="">— เลือกใบสั่งซื้อ —</option>{orders.filter((x)=>x.status!=='POSTED'&&x.status!=='CANCELLED').map((x)=><option key={x.id} value={x.id}>{x.purchase_number ?? x.order_number ?? x.id} · {x.vendor_name}</option>)}</select></label><label className="wide">Bill number *<input name="receipt_bill_number" placeholder="เลขที่บิล" required/></label><label>ปีงบประมาณ พศ.<input name="receipt_fiscal_year" type="number" min="0" step="1" defaultValue="2570"/></label><label className="wide">ประเภทการรับ<select name="receipt_type" defaultValue="ซื้อ"><option value="ซื้อ">ซื้อ</option><option value="จ้าง">จ้าง</option><option value="เช่า">เช่า</option></select></label>{warehouseSelect}<label>วันที่ตรวจรับ<input type="date" name="doc_date" required value={receiptDate} onChange={(e)=>{const d=e.target.value;setReceiptDate(d);if(!d)return;const b=fyMonthBounds(Number(fiscalYearFor(d)));if(!receiptMonthTouched||(b.min&&receiptMonth<b.min)||(b.max&&receiptMonth>b.max))setReceiptMonth(d.slice(0,7));}}/></label><label>เดือน *<input name="receipt_month" type="month" required value={receiptMonth} min={receiptBounds.min} max={receiptBounds.max} title="เดือนที่นับในรายงานประจำเดือน เปลี่ยนจากวันที่ได้ แต่ต้องอยู่ในปีงบประมาณเดียวกัน" onChange={(e)=>{setReceiptMonth(e.target.value);setReceiptMonthTouched(true);}}/></label><div className="wide purchase-lines-heading" style={{marginTop:10}}><strong>รายการสินค้าตรวจรับ *</strong><span>ระบบดึงรายการจากใบสั่งซื้อที่เลือกโดยอัตโนมัติ</span></div><div className="wide table-wrap" style={{border:'1px solid #e2e8e4',borderRadius:8,overflow:'hidden',marginBottom:12}}><table className="data-table" style={{width:'100%',margin:0}}><thead><tr><th style={{textAlign:'center',width:'40px'}}>#</th><th>รายการสินค้า</th><th style={{textAlign:'center',width:'130px'}}>จำนวนซื้อ (Pack)</th><th style={{textAlign:'center',width:'140px'}}>จำนวนรับ (Pack)</th><th style={{width:'140px'}}>Lot</th><th style={{width:'160px'}}>วันหมดอายุ</th></tr></thead><tbody>{receiptLineFields}</tbody></table></div><label className="wide">หมายเหตุ<textarea name="note" rows={2} placeholder="ระบุหมายเหตุเพิ่มเติม (ถ้ามี)"/></label></>}
 
    {kind==='issues'&&<>
  <div className="issue-form-grid">
    <div className="issue-col-left">
      <label>เลขที่ใบเบิก <input name="issue_doc_no" defaultValue={issueNumber} readOnly/></label>
      <label>ปีงบประมาณ พ.ศ. *<input name="issue_fiscal_year" type="number" min="2500" max="2600" required value={issueFiscalYear} onChange={(e)=>{setIssueFiscalYear(e.target.value);}}/></label>
      <label>หน่วยงานผู้เบิก *<select name="department_id" required defaultValue={departments.length === 1 ? String(departments[0].id) : ''}>
      <option value="" disabled>เลือกหน่วยงาน</option>{departments.map((x)=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label>ผู้เบิก *<select name="requested_by_staff_id" required defaultValue=""><option value="" disabled>เลือกเจ้าหน้าที่</option>{staff.map((x)=><option key={x.id} value={x.id}>{x.full_name}</option>)}</select></label>
      <label className="wide">วัตถุประสงค์/หมายเหตุ *<textarea name="issue_purpose" rows={2} required/></label>
      <label className="wide">หมายเหตุ<textarea name="note" rows={2}/></label>
    </div>
    <div className="issue-col-right">
      <label>วันที่เบิก *<input type="date" name="doc_date" required value={issueDate} onChange={(e)=>{const d=e.target.value;setIssueDate(d);if(!d)return;setIssueFiscalYear(fiscalYearFor(d));const b=fyMonthBounds(Number(fiscalYearFor(d)));if(!issueMonthTouched||(b.min&&issueMonth<b.min)||(b.max&&issueMonth>b.max))setIssueMonth(d.slice(0,7));}}/></label>
      <label>เดือน *<input name="issue_month" type="month" required value={issueMonth} min={issueBounds.min} max={issueBounds.max} title="เดือนที่นับในรายงานประจำเดือน เปลี่ยนจากวันที่ได้ แต่ต้องอยู่ในปีงบประมาณเดียวกัน" onChange={(e)=>{setIssueMonth(e.target.value);setIssueMonthTouched(true);}}/></label>
      {warehouseSelect}
      <label>รหัสงานเบิก<input name="issue_project_code" placeholder="รหัสงานหรือโครงการ (ถ้ามี)"/></label>
    </div>
  </div>
  <div className="wide issue-lines-heading"><strong>รายการเบิก *</strong><span>เลือกรายการพัสดุและระบุจำนวนเบิก</span></div>
  <div className="wide issue-lines-wrap" style={{overflow:'visible'}}>
    <table className="issue-line-table" style={{width:'100%'}}>
      <thead><tr><th>#</th><th>รายการพัสดุ</th><th>หน่วยนับ (Base UOM)</th><th>จำนวน (ซอง)</th><th>คำสั่ง</th></tr></thead>
      <tbody>{issueLineFields}</tbody>
    </table>
  </div>
  <div className="wide issue-summary">ระบบจะสร้างใบเบิกและ Stock Card ตามรายการที่ระบุ • จำนวนรายการ {lineCount} รายการ</div>
</>}
    {kind==='opening'&&<><label>วันที่ยอดยกมา<input type="date" name="doc_date" required defaultValue={today()}/></label>{warehouseSelect}<label>ต้นทุนต่อหน่วย (บาท)<input type="number" name="unit_cost" min="0" step="0.001" defaultValue="0"/></label>{lineFields}<label className="wide">หมายเหตุ<textarea name="note" rows={2}/></label></>}
    </div>{kind==='departments'&&<p className="small-note">{codeLoading?'กำลังจองรหัสอัตโนมัติ…':codeError||`ระบบสร้างรหัส DEPT ให้อัตโนมัติ`}</p>}{['orders','issues'].includes(kind)&&<button type="button" className="action-btn" style={{marginTop:10}} onClick={()=>{if(kind==='orders'){setOrderRows((prev)=>[...prev,{uid:Date.now()+Math.random(),item_id:'',qty:'1',price:'0'}]);}else{setLineCount((count)=>count+1);}}}
><Plus size={14}/>{kind==='orders'?'เพิ่มรายการสินค้า':'เพิ่มรายการอีกบรรทัด'}</button>}{kind==='issues'&&<p className="small-note">ใบเบิกจะเริ่มเป็น DRAFT ไม่ตัดยอดคงคลัง การตัดยอดทำเมื่ออนุมัติและกด “จ่ายของ” เท่านั้น</p>}{(kind==='receipts'||kind==='opening')&&<p className="small-note">ระบบจะบันทึกเอกสาร รายการ และ stock movement ในธุรกรรมเดียวกัน</p>}<div className="modal-actions"><button type="button" className="button button-outline" onClick={onClose}>ยกเลิก</button><button className="button button-primary" disabled={busy||codeLoading||((kind==='supplies'||kind==='departments')&&(!generatedCode||Boolean(codeError)))} type="submit">{busy?'กำลังบันทึก…':'บันทึก'}</button></div></form></section></div>;
}
function EditRecordModal({ record, items, purchaseOrderLines, receiptLines, issueLines = [], groups, vendors, departments, staff, warehouses, uoms, onClose, onSubmit, busy }: { record:{page:Page;row:Row}; items:Row[]; purchaseOrderLines:Row[]; receiptLines:Row[]; issueLines?:Row[]; groups:Row[]; vendors:Row[]; departments:Row[]; staff:Row[]; warehouses:Row[]; uoms:Row[]; onClose:()=>void; onSubmit:(event:FormEvent<HTMLFormElement>)=>void; busy:boolean }) {
  const {page,row}=record;
  const [editLines, setEditLines] = useState<{id?: string; item_id: string; quantity: string; unit_price: string}[]>([]);
  useEffect(() => {
    if (page === 'orders') {
      const poLines = (purchaseOrderLines ?? []).filter((l) => String(l.purchase_order_id) === String(row.id));
      setEditLines(poLines.map((l) => ({
        id: String(l.id ?? ''),
        item_id: String(l.item_id ?? ''),
        quantity: String(Number(l.pack_qty ?? l.quantity ?? 0)),
        unit_price: String(Number(l.unit_price ?? 0)),
      })));
    }
  }, [page, row.id, purchaseOrderLines]);

  const updateEditLine = (i: number, patch: Partial<{ item_id: string; quantity: string; unit_price: string }>) =>
    setEditLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  const [editIssueLines, setEditIssueLines] = useState<{id?: string; item_id: string; quantity: string}[]>([]);
  useEffect(() => {
    if (page === 'issues') {
      const iLines = (issueLines ?? []).filter((l) => String(l.issue_id) === String(row.id));
      setEditIssueLines(iLines.map((l) => ({
        id: String(l.id ?? ''),
        item_id: String(l.item_id ?? ''),
        quantity: String(Number(l.quantity ?? l.requested_qty ?? l.issued_qty ?? 0)),
      })));
    }
  }, [page, row.id, issueLines]);

  const updateEditIssueLine = (i: number, patch: Partial<{ item_id: string; quantity: string }>) =>
    setEditIssueLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  const field=(label:string,name:string,value:unknown,props:Record<string,unknown>={})=><label>{label}<input name={name} defaultValue={value==null?'':String(value)} {...props}/></label>;
  const select=(label:string,name:string,value:unknown,options:Row[],text:(option:Row)=>string)=><label>{label}<select name={name} defaultValue={value==null?'':String(value)}><option value="">— เลือก —</option>{options.map((option)=><option key={option.id} value={option.id}>{text(option)}</option>)}</select></label>;
  const title:Partial<Record<Page,string>>={supplies:'แก้ไขรายการน้ำยา',vendors:'แก้ไขบริษัทผู้ขาย',departments:'แก้ไขหน่วยงานเบิก',staff:'แก้ไขเจ้าหน้าที่',orders:'แก้ไขใบสั่งซื้อ (ฉบับร่าง)',receipts:'แก้ไขข้อมูลหัวใบรับเข้า',issues:'แก้ไขใบเบิกจ่าย (ฉบับร่าง)'};
  let fields=null;
  if(page==='supplies') {
    const remarks = String(row.remarks ?? row.description ?? '');
    const parseMeta = (label: string) => {
      const m = remarks.match(new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*:\\s*([^\\n]+)'));
      return m ? m[1].trim() : '';
    };

    const testName = parseMeta('รายการทดสอบ') || row.test_name || '';
    const packUom = parseMeta('หน่วยบรรจุ') || row.pack_uom_id || '';
    const unitsPerPack = parseMeta('จำนวนต่อแพ็ก') || row.units_per_pack || '1';
    const storageCondition = parseMeta('การเก็บรักษา') || row.storage_condition || 'อุณหภูมิห้อง';
    const trackLot = parseMeta('ติดตาม Lot') !== 'ไม่' && row.track_lot !== false;
    const trackExpiry = parseMeta('ติดตามวันหมดอายุ') !== 'ไม่' && row.track_expiry !== false;
    const expiryAlertDays = parseMeta('แจ้งเตือนก่อนหมดอายุ') ? parseMeta('แจ้งเตือนก่อนหมดอายุ').replace(/\D/g, '') : (row.expiry_alert_days || '180');
    const packPrice = parseMeta('ราคาต่อแพ็ก') || row.pack_price || '';
    const noteText = parseMeta('หมายเหตุ') || (remarks.includes('รายการทดสอบ:') ? '' : remarks);

    fields = (
      <>
        <div>
          <label>รหัสน้ำยา *</label>
          <input name="code" defaultValue={row.code} readOnly style={{backgroundColor:'#f8fafc',cursor:'not-allowed'}}/>
          <div style={{fontSize:12,color:'#1e40af',marginTop:4}}>ระบบสร้างรหัสอัตโนมัติ และรหัสนี้แก้ไขไม่ได้</div>
        </div>
        <div>
          <label>ชื่อน้ำยา *</label>
          <input name="name" defaultValue={row.name} required/>
        </div>

        <div>
          <label>รายการทดสอบ</label>
          <input name="test_name" defaultValue={testName} placeholder="เช่น กระป๋องใส่อุจจาระ"/>
        </div>
        <div>
          <label>กลุ่มน้ำยา *</label>
          <select name="item_group_id" required defaultValue={String(row.item_group_id ?? '')}>
            <option value="" disabled>เลือกกลุ่มน้ำยา</option>
            {groups.map((x) => (
              <option key={x.id} value={x.id}>{x.code ? `${x.code} — ` : ''}{x.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label>หน่วยนับหลัก *</label>
          <select name="base_uom_id" required defaultValue={String(row.base_uom_id ?? '')}>
            <option value="" disabled>เลือกหน่วยนับ</option>
            {uoms.map((x) => (
              <option key={x.id} value={x.id}>{x.code ? `${x.code} — ` : ''}{x.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label>หน่วยบรรจุ</label>
          <select name="pack_uom_id" defaultValue={String(packUom)}>
            <option value="">เลือกหน่วยบรรจุ</option>
            {uoms.map((x) => (
              <option key={x.id} value={x.id}>{x.code ? `${x.code} — ` : ''}{x.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label>จำนวนต่อแพ็ก</label>
          <input name="units_per_pack" type="number" min="1" step="1" defaultValue={unitsPerPack}/>
        </div>
        <div>
          <label>การเก็บรักษา *</label>
          <select name="storage_condition" defaultValue={storageCondition}>
            <option value="อุณหภูมิห้อง">อุณหภูมิห้อง</option>
            <option value="2-8°C">2-8°C</option>
            <option value="-20°C">-20°C</option>
            <option value="แช่แข็ง">แช่แข็ง</option>
          </select>
        </div>

        <div style={{display:'flex',gap:24,alignItems:'center',marginTop:6}}>
          <label className="checkbox-label"><input type="checkbox" name="track_lot" defaultChecked={trackLot}/> ติดตาม Lot</label>
        </div>
        <div style={{display:'flex',gap:24,alignItems:'center',marginTop:6}}>
          <label className="checkbox-label"><input type="checkbox" name="track_expiry" defaultChecked={trackExpiry}/> ติดตามวันหมดอายุ</label>
        </div>

        <div>
          <label>จุดสั่งซื้อซ้ำ</label>
          <input name="reorder_level" type="number" min="0" step="1" defaultValue={row.reorder_level ?? row.reorder_point_qty ?? 0}/>
        </div>
        <div>
          <label>แจ้งเตือนก่อนหมดอายุ (วัน)</label>
          <input name="expiry_alert_days" type="number" min="0" step="1" defaultValue={expiryAlertDays}/>
        </div>

        <div>
          <label>ราคามาตรฐาน/ชิ้น</label>
          <input name="reference_price" type="number" min="0" step="0.001" defaultValue={row.reference_price ?? row.standard_cost ?? 0}/>
        </div>
        <div>
          <label>ราคาต่อแพ็ก</label>
          <input name="pack_price" type="number" min="0" step="0.001" defaultValue={packPrice}/>
        </div>

        <div className="wide" style={{marginTop:4}}>
          <label className="checkbox-label"><input type="checkbox" name="is_active" defaultChecked={row.active !== false && row.is_active !== false}/> เปิดใช้งาน</label>
        </div>

        <label className="wide">
          หมายเหตุ
          <textarea name="description" rows={2} defaultValue={noteText} placeholder="เช่น กระป๋อง Stool (บาท/กระป๋อง) 2 b x 1000t=2000"/>
        </label>
      </>
    );
  }
  if(page==='vendors') fields=<>{field('ชื่อบริษัท','name',row.name,{required:true})}{field('เลขผู้เสียภาษี','tax_id',row.tax_id,{inputMode:'numeric',pattern:'[0-9]*'})}{field('ผู้ติดต่อ','contact_name',row.contact_name)}{field('โทรศัพท์','phone',row.phone??row.contact_phone)}<label className="wide">ที่อยู่<textarea name="address" rows={2} defaultValue={row.address??''}/></label></>;
  if(page==='departments') fields=<>{field('รหัสหน่วยงาน','code',row.code,{required:true})}{field('ชื่อหน่วยงาน','name',row.name,{required:true})}{field('ผู้ประสานงาน','contact_name',row.contact_name)}{field('โทรศัพท์','phone',row.phone??row.contact_phone)}</>;
  if(page==='staff') fields=<>{field('ชื่อ-นามสกุล','full_name',row.full_name,{required:true})}{field('ตำแหน่ง','job_title',row.job_title??row.position)}<label className="wide">หน้าที่<textarea name="duty" rows={2} defaultValue={row.duty??''}/></label></>;
  if(page==='orders') {
    const remarks = String(row.remarks??row.note??'');
    const parseMeta = (label:string) => { const m = remarks.match(new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\s*:\\s*([^\\n]+)')); return m ? m[1].trim() : ''; };
    const fiscalYear = parseMeta('Year ที่ระบุ') || String(row.fiscal_year??'') || fiscalYearFor(today());
    const purchaseNumber = parseMeta('Purchase number ที่ระบุ') || String(row.purchase_number??'') || '';
    const projectCode = parseMeta('รหัสโครงการ') || String(row.project_code??'') || '';
    const deliveryDays = parseMeta('ระยะเวลาส่งมอบ') || String(row.delivery_days??'') || '60';
    const expectedDeliveryDate = parseMeta('กำหนดส่งมอบ') || String(row.expected_delivery_date??'') || '';
    const orderDate = row.order_date ?? row.ordered_on ?? today();
    // คำนวณ lineTotal ให้ปัดเศษ 3 ตำแหน่งเสมอ
    const lineTotal = round3(editLines.reduce((sum, l) => sum + round3(Number(l.quantity || 0) * Number(l.unit_price || 0)), 0));

    fields = <>
      <label>Year *<input name="fiscal_year_preview" defaultValue={fiscalYear} required inputMode="numeric"/></label>
      <label>Order_number<input name="order_number_preview" defaultValue={String(row.order_number??'')} readOnly/></label>
      <label>Purchase number *<input name="purchase_number_preview" defaultValue={purchaseNumber} required/></label>
      <label>OrderDate *<input type="date" name="doc_date" defaultValue={orderDate} required/></label>
      <label>รหัสโครงการ<input name="project_code" defaultValue={projectCode} placeholder="กรอกรหัสโครงการ (ถ้ามี)"/></label>
      <label>ระยะเวลาส่งมอบ (วัน) *<input type="number" name="delivery_days" min="0" step="1" required defaultValue={deliveryDays}/></label>
      <label>กำหนดวันส่งมอบ<input type="date" name="expected_delivery_date" defaultValue={expectedDeliveryDate} required/></label>
      <label className="wide">บริษัทผู้ขาย *<SearchableSelect name="vendor_id" defaultSelected={String(row.vendor_id??'')} options={vendors.map((x)=>({value:String(x.id),label:x.name}))} placeholder="พิมพ์ชื่อบริษัทผู้ขาย"/></label>
      <input type="hidden" name="line_count" value={editLines.length}/>
      <div className="wide purchase-lines-heading"><strong>รายการสินค้า *</strong><span>แก้ไขจำนวนและราคาได้สำหรับใบสั่งซื้อฉบับร่าง</span></div>
      <div className="wide purchase-order-lines">
        <table className="po-edit-table">
          <thead><tr><th>#</th><th>รายการพัสดุ</th><th>จำนวน (Pack)</th><th>ราคา / Pack (บาท)</th><th>รวม (บาท)</th><th>คำสั่ง</th></tr></thead>
          <tbody>{editLines.map((line, i) => {
            const item = items.find((x) => String(x.id) === String(line.item_id));
            const qty = line.quantity; const price = line.unit_price;
            return (
              <tr key={line.id ?? i}>
                <td>{i+1}</td>
                <td>
                  {line.item_id ? (
                    <>
                      <input type="hidden" name={`item_id_${i}`} value={line.item_id}/>
                      {item?.name ?? line.item_id}
                    </>
                  ) : (
                    <SearchableSelect
                      name={`item_id_${i}`}
                      options={items.filter((x) => x.active !== false).map((x) => ({ value: String(x.id), label: `${x.code} · ${x.name} (${x.unit})` }))}
                      placeholder="พิมพ์รหัสหรือชื่อพัสดุ"
                      onChange={(val) => updateEditLine(i, { item_id: val })}
                    />
                  )}
                </td>
                <td><input type="number" name={`quantity_${i}`} value={qty} required min="1" step="1"
                  onChange={(e) => updateEditLine(i, { quantity: e.target.value })}/></td>
                <td><input type="number" name={`unit_price_${i}`} value={price} required min="0" step="0.001"
                  onChange={(e) => updateEditLine(i, { unit_price: e.target.value })}/></td>
                <td className="num">{money(round3(Number(qty || 0) * Number(price || 0)))}</td>
                <td><button type="button" className="danger-action" onClick={() => { setEditLines(editLines.filter((_, idx) => idx !== i)); }}><Trash2 size={13}/></button></td>
              </tr>
            );
          })}{editLines.length === 0 && <tr><td colSpan={6} className="empty-row">ไม่พบรายการสินค้า</td></tr>}</tbody>
        </table>
      </div>
      <div className="wide">
        <button type="button" className="action-btn" onClick={() => { setEditLines([...editLines, {item_id: '', quantity: '1', unit_price: '0'}]); }}><Plus size={14}/>เพิ่มรายการสินค้า</button>
      </div>
      <div className="wide purchase-order-total">ยอดรวมใบสั่งซื้อ <strong>{money(lineTotal)} บาท</strong></div>
      <label className="wide">หมายเหตุ<textarea name="remarks" rows={3} defaultValue={remarks}/></label>
      <p className="small-note wide">การแก้ไขนี้ปรับข้อมูลส่วนหัวและรายการสินค้าได้สำหรับใบสั่งซื้อฉบับร่างที่ยังไม่มีใบรับเข้าเชื่อมโยง</p>
    </>;
  }
  if(page==='issues') {
    const issueDocDate = String(row.issue_date ?? row.issued_on ?? '').slice(0, 10);
    fields = <>
      {select('หน่วยงานผู้เบิก','department_id',row.department_id,departments,(x)=>x.name)}
      {select('คลัง','warehouse_id',row.warehouse_id,warehouses,(x)=>x.name)}
      {select('ผู้ขอเบิก','requested_by_staff_id',row.requested_by_staff_id,staff,(x)=>x.full_name)}
      {field('วันที่ขอเบิก','doc_date',issueDocDate,{type:'date',required:true})}
      {field('เดือน *','issue_month',periodKey(row,issueDocDate),{type:'month',required:true,...fyMonthBounds(Number(row.fiscal_year)),title:'เดือนที่นับในรายงานประจำเดือน'})}
      <input type="hidden" name="issue_line_count" value={editIssueLines.length}/>
      <div className="wide purchase-lines-heading"><strong>รายการน้ำยา / พัสดุที่เบิก *</strong><span>แก้ไข เพิ่ม หรือลบรายการได้สำหรับใบเบิกฉบับร่าง</span></div>
      <div className="wide purchase-order-lines" style={{overflow:'visible'}}>
        <table className="po-edit-table">
          <thead><tr><th style={{width:'40px'}}>#</th><th>รายการพัสดุ / น้ำยา</th><th style={{width:'110px'}}>หน่วยนับ</th><th style={{width:'120px'}}>จำนวนเบิก</th><th style={{width:'60px'}}>คำสั่ง</th></tr></thead>
          <tbody>{editIssueLines.map((line, i) => {
            const item = items.find((x) => String(x.id) === String(line.item_id));
            return (
              <tr key={line.id || i}>
                <td>{i + 1}</td>
                <td>
                  {line.item_id ? (
                    <>
                      <input type="hidden" name={`issue_item_id_${i}`} value={line.item_id}/>
                      {item ? `${item.code ? `${item.code} · ` : ''}${item.name}` : line.item_id}
                    </>
                  ) : (
                    <SearchableSelect
                      name={`issue_item_id_${i}`}
                      options={items.filter((x) => x.active !== false).map((x) => ({ value: String(x.id), label: `${x.code} · ${x.name} (${x.unit})` }))}
                      placeholder="พิมพ์รหัสหรือชื่อพัสดุ/น้ำยา"
                      onChange={(val) => updateEditIssueLine(i, { item_id: val })}
                    />
                  )}
                </td>
                <td>{item?.unit ?? '—'}</td>
                <td>
                  <input
                    type="number"
                    name={`issue_quantity_${i}`}
                    value={line.quantity}
                    required
                    min="1"
                    step="1"
                    onChange={(e) => updateEditIssueLine(i, { quantity: e.target.value })}
                  />
                </td>
                <td>
                  <button type="button" className="danger-action" onClick={() => setEditIssueLines(editIssueLines.filter((_, idx) => idx !== i))}>
                    <Trash2 size={13}/>
                  </button>
                </td>
              </tr>
            );
          })}{editIssueLines.length === 0 && <tr><td colSpan={5} className="empty-row">ไม่พบรายการน้ำยา</td></tr>}</tbody>
        </table>
      </div>
      <div className="wide">
        <button type="button" className="action-btn" onClick={() => setEditIssueLines([...editIssueLines, { item_id: '', quantity: '1' }])}>
          <Plus size={14}/>เพิ่มรายการน้ำยา
        </button>
      </div>
      <label className="wide">วัตถุประสงค์/หมายเหตุ<textarea name="purpose" rows={3} defaultValue={row.purpose??row.remarks??row.note??''}/></label>
      <p className="small-note wide">การแก้ไขนี้ปรับข้อมูลส่วนหัวและรายการน้ำยาได้สำหรับใบเบิกฉบับร่าง (DRAFT)</p>
    </>;
  }
  if(page==='receipts') {
    const remarks = String(row.remarks??row.note??'');
    const parseMeta = (label:string) => { const m = remarks.match(new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'[ \\t]*:[ \\t]*([^\\n]+)')); return m ? m[1].trim() : ''; };
    const receiptFiscalYear = parseMeta('เลขโครงการ พศ.') || String(row.fiscal_year??'') || '2570';
    const receiptBillNumber = parseMeta('Bill number') || '';
    const docDate = String(row.receipt_date ?? row.doc_date ?? today()).slice(0, 10);
    const receiptMonth = periodKey(row, docDate);
    const receiptBounds = fyMonthBounds(Number(row.fiscal_year || fiscalYearFor(docDate)));
    const orderDisplay =
      row.po_doc_no && row.po_doc_no !== '—'
        ? `${row.po_doc_no}${row.vendor_name && row.vendor_name !== '—' ? ` · ${row.vendor_name}` : ''}`
        : parseMeta('Order_number');
    const poLines = (receiptLines ?? []).filter((l) => String(l.receipt_id) === String(row.id));
    fields = <>
      <label className="wide">Order_number * (แก้ไขไม่ได้)<input name="receipt_order_search" readOnly tabIndex={-1} style={{background:'#f1f5f9',cursor:'not-allowed'}} defaultValue={orderDisplay}/></label> <label>ประเภทการรับ *
  <select name="receipt_type" defaultValue={receiptTypeLabel(row.receipt_type)}>
    <option value="ซื้อ">ซื้อ</option>
    <option value="จ้าง">จ้าง</option>
    <option value="เช่า">เช่า</option>
  </select>
</label>
<label className="wide">Bill number *<input name="receipt_bill_number" defaultValue={receiptBillNumber} required/></label>
      <label>เลขโครงการ พศ.<input name="receipt_fiscal_year" type="number" min="0" step="1" defaultValue={receiptFiscalYear}/></label>
      <label>เดือน *<input type="month" name="receipt_month" required defaultValue={receiptMonth} min={receiptBounds.min} max={receiptBounds.max} title="เดือนที่นับในรายงานประจำเดือน เปลี่ยนจากวันที่ได้ แต่ต้องอยู่ในปีงบประมาณเดียวกัน"/></label>

      <label>คลัง<select name="warehouse_id" disabled style={{background:'#f1f5f9'}} defaultValue={String(row.warehouse_id??'')}>
<option value="" disabled>เลือกคลัง</option>{warehouses.map((x)=><option key={x.id} value={x.id}>{x.code?`${x.code} · `:''}{x.name}</option>)}</select></label><label>วันที่ตรวจรับ<input type="date" name="doc_date" defaultValue={docDate} required/></label>
      <div className="wide purchase-lines-heading"><strong>รายการสินค้า</strong><span>รายการซื้อจากใบสั่งซื้อที่เลือกไว้ข้างต้น</span></div>

     <div className="wide" style={{ gridColumn: '1 / -1', overflowX: 'auto' }}>
<table className="data-table" style={{width:'100%',minWidth:620,tableLayout:'fixed'}}>
  <colgroup>
    <col style={{width:50}}/>
    <col/>
    <col style={{width:130}}/>
    <col style={{width:130}}/>
    <col style={{width:90}}/>
  </colgroup>
  <thead>
    <tr>
      <th>#</th>
      <th>รายการพัสดุ</th>
      <th>เลข Lot</th>
      <th>วันหมดอายุ</th>
      <th style={{textAlign:'right'}}>จำนวน</th>
    </tr>
  </thead>
  <tbody>
    {poLines.map((line, i) => {
      const item = items.find((x) => String(x.id) === String(line.item_id));
      return (
        <tr key={line.id ?? i}>
          <td>{i + 1}</td>
          <td style={{whiteSpace:'normal',wordBreak:'break-word',lineHeight:1.5}}>{item?.name ?? line.item_id}</td>
          <td style={{whiteSpace:'normal',wordBreak:'break-all'}}>{line.lot_no ?? '—'}</td>
          <td style={{whiteSpace:'nowrap'}}>{line.expires_on ? dateText(String(line.expires_on)) : '—'}</td>
          <td style={{textAlign:'right'}}>{line.quantity ?? 0}</td>
        </tr>
      );
    })}
    {poLines.length === 0 && <tr><td colSpan={5} style={{textAlign:'center'}}>ไม่พบรายการสินค้า</td></tr>}
  </tbody>
</table>
    </div>


      <label className="wide">หมายเหตุ<textarea name="remarks" rows={3} defaultValue={remarks.split('\n').filter((l)=>!/^(Order_number|Bill number|เลขโครงการ พศ\.|เลขที่|เดือน)\s*:/.test(l.trim())).join('\n').trim()}/></label>
      <p className="small-note wide">แก้ไขได้เฉพาะ Bill number, เลขโครงการ พศ., เดือน, วันที่ตรวจรับ และหมายเหตุ · Order_number, คลัง และรายการสินค้าแก้ไขไม่ได้ (ลงรายการคลังแล้ว) · การเปลี่ยนวันที่จะปรับวันที่ใน Stock Card ด้วย</p>
    </>;
  }
  if(!title[page]||!fields) return null;
  return <div className="modal-backdrop" onMouseDown={(event)=>event.target===event.currentTarget&&onClose()}><section className="modal draft-modal" style={{maxWidth:850,width:'95vw',maxHeight:'92vh',overflow:'auto'}}><div className="modal-top"><div className="modal-title-icon"><Pencil size={18}/></div><button className="icon-button" type="button" onClick={onClose} aria-label="ปิด"><X size={18}/></button></div><h2>{title[page]}</h2><p className="modal-intro" style={{color:'#1e40af',fontWeight:500}}>รหัสถูกล็อกและไม่สามารถแก้ไขได้</p><form onSubmit={onSubmit}><div className="form-grid supplies-form-grid">{fields}</div><div className="modal-actions"><button type="button" className="button button-outline" onClick={onClose}>ยกเลิก</button><button className="button button-primary" disabled={busy} type="submit">{busy?'กำลังบันทึก…':'บันทึก'}</button></div></form></section></div>;
}

function SearchableSelect({ name, options, placeholder, defaultSelected, onChange }: { name:string; options:{value:string;label:string}[]; placeholder:string; defaultSelected?:string; onChange?:(value:string)=>void }) {
  const [selected,setSelected]=useState(defaultSelected??'');
  const defaultOption = options.find((x) => x.value === (defaultSelected??''));
  const [query,setQuery]=useState(defaultOption?.label??'');
  const [open,setOpen]=useState(false);
  const matches=options.filter((option)=>option.label.toLowerCase().includes(query.toLowerCase().trim())).slice(0,60);
  return (
    <div className="searchable-select" style={{position:'relative',width:'100%'}}>
      <input type="hidden" name={name} value={selected}/>
      <input 
        type="text" 
        role="combobox" 
        aria-expanded={open} 
        aria-autocomplete="list" 
        value={query} 
        placeholder={placeholder} 
        required={!selected} 
        onFocus={(event)=>{setOpen(true);event.currentTarget.select();}} 
        onBlur={()=>window.setTimeout(()=>setOpen(false),200)} 
        onChange={(event)=>{setQuery(event.target.value);setSelected('');setOpen(true);onChange?.('');}}
      />
      <span className="searchable-select-icon"><Search size={14}/></span>
      {open && (
        <div 
          className="searchable-select-options" 
          role="listbox" 
          style={{
            position:'absolute',
            top:'100%',
            left:0,
            right:0,
            zIndex:9999,
            background:'#fff',
            border:'1px solid #d4ded7',
            borderRadius:8,
            boxShadow:'0 4px 12px rgba(0,0,0,0.15)',
            maxHeight:220,
            overflowY:'auto'
          }}
        >
          {matches.length ? matches.map((option)=>(
            <button 
              type="button" 
              role="option" 
              aria-selected={option.value===selected} 
              key={option.value} 
              onMouseDown={(event)=>event.preventDefault()} 
              onClick={()=>{
                setSelected(option.value);
                setQuery(option.label);
                setOpen(false);
                onChange?.(option.value);
              }}
              style={{display:'block',width:'100%',textAlign:'left',padding:'8px 12px',border:0,background:'none',cursor:'pointer',fontSize:13}}
            >
              {option.label}
            </button>
          )) : (
            <div className="searchable-select-empty" style={{padding:'8px 12px',color:'#888',fontSize:13}}>ไม่พบรายการที่ค้นหา</div>
          )}
        </div>
      )}
    </div>
  );
}
function DocumentModal({ kind, row, items, lines, onClose, onPurchasePrint, onBundlePrint, onBundlePrintV2, onReceiptPrint }: { kind:'po'|'issue'|'receipt'; row:Row; items:Row[]; lines:Row[]; onClose:()=>void; onPurchasePrint?:()=>void; onBundlePrint?:()=>void; onBundlePrintV2?:()=>void; onReceiptPrint?:()=>void }) {
  const key=kind==='po'?'purchase_order_id':kind==='issue'?'issue_id':'receipt_id';
  const docLines=lines.filter((line)=>line[key]===row.id);
  const title=kind==='po'?'ใบสั่งซื้อพัสดุ':kind==='issue'?'ใบเบิกพัสดุ':'ใบตรวจรับพัสดุ';
  const documentNumber=row.doc_no??'—';
  const person=kind==='po'?row.vendor_name:kind==='issue'?row.department_name:row.vendor_name;
  const poNoteLines=docLines.map((line)=>{const item=items.find((x)=>x.id===line.item_id);const qty=Number(line.pack_qty??line.quantity);const price=Number(line.unit_price);return {name:String(item?.name??line.item_id),qty,price,total:qty*price};});
  const poNoteItemNames=poNoteLines.map((l)=>l.name).join(', ');
  return <div className="modal-backdrop" onMouseDown={(e)=>e.target===e.currentTarget&&onClose()}><section className="modal" style={{maxWidth:900,width:'95vw',maxHeight:'92vh',overflow:'auto'}}><div className="modal-actions no-print" style={{justifyContent:'space-between',marginTop:0}}><strong>{title} · {documentNumber}</strong><div className="simple-actions">{kind==='po'&&onPurchasePrint&&<button className="action-btn action-primary" onClick={onPurchasePrint}><Printer size={14}/>พิมพ์แบบจัดจ้าง</button>}{kind==='po'&&onBundlePrint&&<button className="action-btn action-primary" onClick={onBundlePrint}><Printer size={14}/>พิมพ์ใบจัดซื้อ</button>}{kind==='po'&&onBundlePrintV2&&<button className="action-btn action-primary" onClick={onBundlePrintV2}><Printer size={14}/>พิมพ์ใบจัดซื้อVer2</button>}{kind==='receipt'&&onReceiptPrint&&<button className="action-btn action-primary" onClick={onReceiptPrint}><Printer size={14}/>พิมพ์ใบตรวจรับ</button>}{kind==='issue'&&<button className="action-btn" onClick={()=>window.print()}><Printer size={14}/>พิมพ์ / PDF</button>}<button className="action-btn" onClick={onClose}>ปิด</button></div>
  </div><div className="print-sheet"><div style={{textAlign:'center',marginBottom:20}}><strong>เอกสารราชการ · งานพัสดุและคลัง</strong><h2>{title}</h2></div><p>เลขที่เอกสาร: <strong>{documentNumber}</strong>　วันที่: {dateText(row.ordered_on??row.received_on??row.issued_on)}</p><p>{kind==='issue'?'หน่วยงานผู้เบิก':'บริษัทผู้ขาย/อ้างอิง'}: <strong>{person??'—'}</strong></p>{kind==='issue'&&<><p>ผู้ขอเบิก: {row.requester_name??'—'}</p>{row.status!=='POSTED'&&<p style={{border:'1px solid #d89a2b',padding:10,background:'#fff8e8',textAlign:'center'}}><strong>{row.status==='APPROVED'?'อนุมัติแล้ว แต่ยังไม่จ่ายของ':row.status==='CANCELLED'?'ยกเลิก · ไม่มีการตัดยอดคลัง':row.status==='REVERSED'?'กลับรายการแล้ว · คืนยอดคลังเรียบร้อยแล้ว':'ฉบับร่าง · ยังไม่อนุมัติและยังไม่ตัดยอดคลัง'}</strong></p>}</>}<div className="table-wrap"><table className="data-table"><colgroup><col style={{width:'5%'}} /><col style={{width:'42%'}} /><col style={{width:'14%'}} /><col style={{width:'12%'}} />{kind==='po'&&<><col style={{width:'13.5%'}} /><col style={{width:'13.5%'}} /></>}</colgroup><thead><tr><th>ลำดับ</th><th>รายการพัสดุ</th><th>{kind==='po'?'จำนวน (Pack)':'จำนวน'}</th><th>หน่วย</th>{kind==='po'&&<><th>ราคาต่อหน่วย</th><th>รวม</th></>}</tr></thead><tbody>{docLines.map((line,i)=>{const item=items.find((x)=>x.id===line.item_id);return <tr key={line.id??i}><td>{i+1}</td><td style={{whiteSpace:'normal',wordBreak:'break-word'}}>{item?.name??line.item_id}</td><td>{kind==='po'?(line.pack_qty??line.quantity):line.quantity}</td><td>{kind==='po'?'Pack':(item?.unit??'—')}</td>{kind==='po'&&<><td>{money(line.unit_price)}</td><td>{money(Number(line.pack_qty??line.quantity)*Number(line.unit_price))}</td></>}</tr>})}{docLines.length===0&&<tr><td colSpan={kind==='po'?6:4} className="empty-row">ไม่พบรายละเอียดรายการ</td></tr>}</tbody></table></div>{kind==='po'?<div style={{margin:'12px 0'}}><p><strong>หมายเหตุ:</strong> เลขที่ใบจัดซื้อ {documentNumber}　วันที่สั่งซื้อ {dateText(row.ordered_on)}　บริษัท {row.vendor_name??'—'}　เลขประจำตัวผู้เสียภาษี {row.vendor_tax_id||'—'}</p><p style={{margin:'4px 0'}}>วัสดุวิทยาศาสตร์การแพทย์ ( {poNoteItemNames||'—'} )</p><p style={{margin:'2px 0'}}>{poNoteLines.map((l)=>`${l.name} ราคา ${money(l.price)} บาทต่อหน่วย จำนวน ${l.qty.toLocaleString('th-TH')} Pack`).join(',\u2003')}</p><p style={{margin:'4px 0'}}>ใช้ในการตรวจวิเคราะห์ทางห้องปฏิบัติการ</p><p style={{margin:'4px 0'}}>จังหวัดขอนแก่น</p></div>:<p>หมายเหตุ: {row.note??'—'}</p>}<div className="signatures">{(kind==='issue'?['ผู้ขอเบิก','ผู้อนุมัติ','ผู้จ่ายพัสดุ']:kind==='po'?['ผู้จัดทำ','เจ้าหน้าที่พัสดุ','ผู้อนุมัติ']:['ผู้ตรวจรับ','ผู้ส่งมอบ','ผู้อนุมัติ']).map((label)=><div key={label}><br/><br/><span>....................................</span><p>{label}</p><span>วันที่ ....../....../......</span></div>)}</div></div></section></div>;
}
  
export default App;