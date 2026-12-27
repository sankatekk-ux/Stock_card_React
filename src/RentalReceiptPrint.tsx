import { useEffect, useMemo, useRef, useState } from 'react';
import { Printer, X, RotateCcw } from 'lucide-react';

type Row = Record<string, any>;
type Person = { name: string; position: string };

type MachineKey = 'chem' | 'cbc' | 'immuno';
type Contract = {
  machineName: string; contractNo: string; contractDate: string; contractItemCount: number;
  contractBudget: number; committeeOrderNo: string; committeeOrderDate: string; unit: string;
};
const MACHINE_LABELS: Record<MachineKey, string> = { chem: 'เคมีคลินิก', cbc: 'CBC', immuno: 'ภูมิคุ้มกันวิทยา' };
const CONTRACT_DEFAULTS: Record<MachineKey, Contract> = {
  chem: { machineName: 'เครื่องตรวจหาสารชีวเคมีในเลือดและสารคัดหลั่งอัตโนมัติ', contractNo: 'ขก 0033.36/ช 1/2566', contractDate: '2023-01-24', contractItemCount: 22, contractBudget: 12177930, committeeOrderNo: '4565/2565', committeeOrderDate: '2022-10-07', unit: 'ราย' },
  cbc: { machineName: 'เครื่องตรวจนับเม็ดเลือดแบบสมบูรณ์อัตโนมัติ', contractNo: 'ขก 0033.36/ช 1/2569', contractDate: '2025-10-10', contractItemCount: 1, contractBudget: 726750, committeeOrderNo: '4275/2568', committeeOrderDate: '2025-08-22', unit: 'ราย' },
  immuno: { machineName: 'เครื่องตรวจทางภูมิคุ้มกันวิทยาอัตโนมัติ', contractNo: 'ขก 0033.36/ช 2/2569', contractDate: '2025-10-24', contractItemCount: 3, contractBudget: 701064, committeeOrderNo: '4276/2568', committeeOrderDate: '2025-08-22', unit: 'report' },
};
/** เดาประเภทเครื่องจากชื่อรายการในใบรับ */
const detectMachine = (names: string[]): MachineKey => {
  const t = names.join(' ');
  if (/\b(FT3|FT4|TSH)\b/i.test(t)) return 'immuno';
  if (/\bCBC\b/i.test(t)) return 'cbc';
  return 'chem';
};

type Settings = {
  contracts: Record<MachineKey, Contract>;
  orgName: string;
  orgAddress: string;
  postcode: string;
  phone: string;
  docNoPrefix: string;
  to: string;
  fundSource: string;
  authorityText: string;
  garudaUrl: string;
  thaiDigits: boolean;
  officer: Person;
  headOfficer: Person;
  director: Person;
  directorActingFor: string;
  committee: Person[];
};

const STORAGE_KEY = 'rentalReceiptPrintSettings.v1';

const DEFAULTS: Settings = {
  contracts: CONTRACT_DEFAULTS,
  orgName: 'โรงพยาบาลน้ำพอง',
  orgAddress: 'อำเภอน้ำพอง จังหวัดขอนแก่น',
  postcode: '40310',
  phone: '043-441011-2',
  docNoPrefix: 'ขก 0033.036/',
  to: 'ผู้ว่าราชการจังหวัดขอนแก่น',
  fundSource: 'เงินบำรุงโรงพยาบาลน้ำพอง จังหวัดขอนแก่น',
  authorityText:
    'ตามคำสั่งสำนักงานปลัดกระทรวงสาธารณสุข ที่ 2993/2563 ลงวันที่ 6 พฤศจิกายน 2563 ปลัดกระทรวงสาธารณสุข ได้มอบอำนาจในการอนุมัติจ่ายเงินบำรุงของหน่วยบริการในสังกัดสำนักงานปลัดกระทรวงสาธารณสุข ที่อยู่ในความรับผิดชอบหรือในจังหวัดของตน ดังนี้',
  garudaUrl: '',
  thaiDigits: false,
  officer: { name: 'นางสาวพรพิมล จันเหล่อ', position: 'นักวิชาการพัสดุ' },
  headOfficer: { name: 'นายกิตกานต์ ชมภูเพ็ชร', position: 'นักวิชาการพัสดุชำนาญการ' },
  director: { name: 'นายอุรส สิงห์งาม', position: 'ผู้อำนวยการโรงพยาบาลน้ำพอง' },
  directorActingFor: 'ปฏิบัติราชการแทน ผู้ว่าราชการจังหวัดขอนแก่น',
  committee: [
    { name: 'นายสันติ์ เกตดี', position: 'นักเทคนิคการแพทย์ ชำนาญการ' },
    { name: 'นางณัฐนันทพร ดาเหล็ก', position: 'นักเทคนิคการแพทย์ ชำนาญการ' },
    { name: 'นายสมพงษ์ บุษราคัม', position: 'เจ้าพนักงานวิทยาศาสตร์การแพทย์ ชำนาญงาน' },
  ],
};

/* ---------------- helpers ---------------- */
const TH_MONTHS = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];

const esc = (s: unknown) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qtyFmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

function thaiDate(iso?: string) {
  if (!iso) return '....................................';
  const d = new Date(String(iso).slice(0, 10) + 'T00:00:00');
  if (isNaN(d.getTime())) return String(iso);
  return `${d.getDate()} ${TH_MONTHS[d.getMonth()]} ${d.getFullYear() + 543}`;
}
function thaiMonthYear(ym?: string) {
  if (!ym) return '....................';
  const [y, m] = ym.split('-').map(Number);
  return `${TH_MONTHS[(m || 1) - 1]} พ.ศ. ${y + 543}`;
}
function prevMonth(iso?: string) {
  const d = iso ? new Date(String(iso).slice(0, 10) + 'T00:00:00') : new Date();
  if (isNaN(d.getTime())) return '';
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
const todayIso = () => new Date().toISOString().slice(0, 10);

function bahtText(amount: number): string {
  const nums = ['ศูนย์','หนึ่ง','สอง','สาม','สี่','ห้า','หก','เจ็ด','แปด','เก้า'];
  const units = ['','สิบ','ร้อย','พัน','หมื่น','แสน'];
  const readSix = (s: string): string => {
    let out = '';
    const len = s.length;
    const higher = Number(s.slice(0, -1) || '0') > 0;
    for (let i = 0; i < len; i++) {
      const d = Number(s[i]);
      const pos = len - i - 1;
      if (d === 0) continue;
      if (pos === 1 && d === 1) out += 'สิบ';
      else if (pos === 1 && d === 2) out += 'ยี่สิบ';
      else if (pos === 0 && d === 1 && higher) out += 'เอ็ด';
      else out += nums[d] + units[pos];
    }
    return out;
  };
  const readInt = (s: string): string => {
    s = s.replace(/^0+/, '') || '0';
    if (s === '0') return '';
    if (s.length > 6) return readInt(s.slice(0, -6)) + 'ล้าน' + readSix(s.slice(-6));
    return readSix(s);
  };
  const v = round2(Math.abs(amount));
  const baht = Math.floor(v);
  const satang = Math.round((v - baht) * 100);
  if (baht === 0 && satang === 0) return 'ศูนย์บาทถ้วน';
  let txt = baht > 0 ? readInt(String(baht)) + 'บาท' : '';
  txt += satang > 0 ? readInt(String(satang)) + 'สตางค์' : 'ถ้วน';
  return txt;
}

const toThaiDigits = (s: string) => s.replace(/[0-9]/g, (d) => '๐๑๒๓๔๕๖๗๘๙'[Number(d)]);
const pick = (row: Row, keys: string[]) => {
  for (const k of keys) if (row?.[k] != null && row[k] !== '') return String(row[k]);
  return '';
};

/* ---------------- component ---------------- */
type Props = {
  row: Row;
  receiptLines: Row[];
  orders: Row[];
  poLines?: Row[];
  items: Row[];
  vendors: Row[];
  staff: Row[];
  onClose: () => void;
};

export default function RentalReceiptPrint({ row, receiptLines, orders, items, vendors, staff, onClose }: Props) {
  const [settings, setSettings] = useState<Settings>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (!saved) return DEFAULTS;
      // ค่าที่บันทึกแบบเดิม (ฟิลด์สัญญาอยู่ชั้นนอก) = เครื่องเคมี
      const old: any = {};
      if (!saved.contracts) for (const k of Object.keys(CONTRACT_DEFAULTS.chem)) if (saved[k] != null) old[k] = saved[k];
      return {
        ...DEFAULTS,
        ...saved,
        contracts: {
          chem: { ...CONTRACT_DEFAULTS.chem, ...old, ...saved.contracts?.chem },
          cbc: { ...CONTRACT_DEFAULTS.cbc, ...saved.contracts?.cbc },
          immuno: { ...CONTRACT_DEFAULTS.immuno, ...saved.contracts?.immuno },
        },
      };
    } catch {
      return DEFAULTS;
    }
  });
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  }, [settings]);

  const po = useMemo(
    () => orders.find((o) => String(o.id) === String(row.purchase_order_id)),
    [orders, row.purchase_order_id],
  );
  const defaultVendor = useMemo(() => {
    const vid = row.vendor_id ?? po?.vendor_id;
    return vendors.find((v) => String(v.id) === String(vid))?.name ?? '';
  }, [vendors, row.vendor_id, po]);

  // per-document fields (not saved)
  // เลขที่หนังสือ (ต่อท้าย) = เลขที่ใบสั่งซื้อ
  const [memoNo, setMemoNo] = useState(() => {
    const poNo = String(row.po_doc_no || po?.doc_no || po?.purchase_number || '');
    return poNo === '—' ? '' : poNo;
  });
  // วันที่หนังสือ = วันที่ตรวจรับ
  const [docDate, setDocDate] = useState(String(row.receipt_date ?? '').slice(0, 10) || todayIso());
  const [serviceMonth, setServiceMonth] = useState(prevMonth(row.receipt_date));
  const [vendorName, setVendorName] = useState(defaultVendor);
  // เลขที่หนังสือแจ้งส่งมอบ = เลขที่บิลในใบตรวจรับ (เก็บอยู่ในหมายเหตุ "Bill number: ...")
  const [invoiceNo, setInvoiceNo] = useState(() => {
    const fromRemarks = String(row.remarks ?? row.note ?? '').match(/Bill number[ \t]*:[ \t]*([^\r\n]+)/)?.[1]?.trim() ?? '';
    const billNo = fromRemarks || pick(row, ['bill_number', 'invoice_number', 'invoice_no', 'bill_no']);
    return billNo === '—' ? '' : billNo;
  });
  const [invoiceDate, setInvoiceDate] = useState(pick(row, ['invoice_date', 'bill_date', 'receipt_date']).slice(0, 10));
  const [deliveredDate, setDeliveredDate] = useState(String(row.receipt_date ?? '').slice(0, 10));

  const lines = useMemo(
    () =>
      receiptLines
        .filter((l) => String(l.receipt_id) === String(row.id))
        .map((l, i) => {
          const item = items.find((it) => String(it.id) === String(l.item_id));
          const qty = Number(l.accepted_qty ?? l.received_qty ?? l.quantity ?? 0);
          const price = Number(l.unit_price ?? l.unit_cost ?? item?.reference_price ?? item?.standard_cost ?? 0);
          const usedFallback = !Number(l.unit_price ?? l.unit_cost);
          return { usedFallback, no: i + 1, name: item?.name ?? l.item_name ?? '-', qty, price, total: round2(qty * price) };
        }),
    [receiptLines, items, row.id],
  );
  const detected = detectMachine(lines.map((l) => String(l.name)));
  const [picked, setPicked] = useState<MachineKey | ''>('');
  const machineKey = picked || detected;
  const contract = settings.contracts[machineKey];
  const setContract = <K extends keyof Contract>(k: K, v: Contract[K]) =>
    setSettings((p) => ({ ...p, contracts: { ...p.contracts, [machineKey]: { ...p.contracts[machineKey], [k]: v } } }));

  const grandTotal = useMemo(() => {
    const sum = round2(lines.reduce((s, l) => s + l.total, 0));
    return sum || Number(row.grand_total ?? row.net_amount ?? row.total_amount ?? 0);
  }, [lines, row]);

  const html = useMemo(
    () =>
      buildHtml({
        s: settings, c: contract, memoNo, docDate, serviceMonth, vendorName, invoiceNo, invoiceDate, deliveredDate, lines, grandTotal,
      }),
    [settings, contract, memoNo, docDate, serviceMonth, vendorName, invoiceNo, invoiceDate, deliveredDate, lines, grandTotal],
  );

  const frameRef = useRef<HTMLIFrameElement>(null);
  const doPrint = () => {
    const w = frameRef.current?.contentWindow;
    if (!w) return;
    w.focus();
    w.print();
  };

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setSettings((p) => ({ ...p, [k]: v }));
  const setPerson = (key: 'officer' | 'headOfficer' | 'director', field: keyof Person, v: string) =>
    setSettings((p) => {
      const next = { ...p[key], [field]: v };
      if (field === 'name') {
        const st = staff.find((x) => x.full_name === v);
        if (st?.position) next.position = st.position;
      }
      return { ...p, [key]: next };
    });
  const setCommittee = (idx: number, field: keyof Person, v: string) =>
    setSettings((p) => {
      const committee = p.committee.map((c, i) => {
        if (i !== idx) return c;
        const next = { ...c, [field]: v };
        if (field === 'name') {
          const st = staff.find((x) => x.full_name === v);
          if (st?.position) next.position = st.position;
        }
        return next;
      });
      return { ...p, committee };
    });

  return (
    <div style={st.overlay}>
      <div style={st.modal}>
        <div style={st.header}>
          <strong>พิมพ์ตรวจรับเช่า — {row.doc_no}</strong>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={() => confirm('คืนค่าเริ่มต้นทั้งหมด?') && setSettings(DEFAULTS)}>
              <RotateCcw size={14} /> ค่าเริ่มต้น
            </button>
            <button type="button" onClick={doPrint}><Printer size={14} /> พิมพ์</button>
            <button type="button" onClick={onClose}><X size={14} /> ปิด</button>
          </div>
        </div>

        <div style={st.body}>
          <div style={st.form}>
            <datalist id="rental-staff-list">
              {staff.map((x) => <option key={x.id} value={x.full_name} />)}
            </datalist>

            {lines.some((l) => l.usedFallback) && (
              <div role="alert" style={{ background: '#fff4ce', color: '#5c4400', padding: 8, borderRadius: 6, fontSize: 13 }}>
                ตรวจสอบราคาก่อนพิมพ์: รายการที่ {lines.filter((l) => l.usedFallback).map((l) => l.no).join(', ')} ไม่มีราคาต่อหน่วยในใบรับ (หรือเป็น 0)
              </div>
            )}

            <h4 style={st.h}>ข้อมูลเอกสารนี้</h4>
            <F label="เลขที่หนังสือ (ต่อท้าย)"><input value={memoNo} onChange={(e) => setMemoNo(e.target.value)} placeholder="เลขที่ใบสั่งซื้อ" /></F>
            <F label="วันที่หนังสือ"><input type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} /></F>
            <F label="ประจำเดือน"><input type="month" value={serviceMonth} onChange={(e) => setServiceMonth(e.target.value)} /></F>
            <F label="ผู้ให้เช่า"><input value={vendorName} onChange={(e) => setVendorName(e.target.value)} /></F>
            <F label="เลขที่หนังสือแจ้งส่งมอบ"><input value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} placeholder="INV..." /></F>
            <F label="ลงวันที่ (แจ้งส่งมอบ)"><input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} /></F>
            <F label="วันที่ส่งมอบ"><input type="date" value={deliveredDate} onChange={(e) => setDeliveredDate(e.target.value)} /></F>

            <F label="แบบฟอร์มเครื่อง">
              <select value={machineKey} onChange={(e) => setPicked(e.target.value as MachineKey)}>
                {(Object.keys(MACHINE_LABELS) as MachineKey[]).map((k) => <option key={k} value={k}>{MACHINE_LABELS[k]}</option>)}
              </select>
            </F>

            <h4 style={st.h}>สัญญาเช่า (บันทึกไว้ใช้ครั้งต่อไป)</h4>
            <F label="ชื่อเครื่อง"><input value={contract.machineName} onChange={(e) => setContract('machineName', e.target.value)} /></F>
            <F label="เลขที่สัญญา"><input value={contract.contractNo} onChange={(e) => setContract('contractNo', e.target.value)} /></F>
            <F label="ลงวันที่สัญญา"><input type="date" value={contract.contractDate} onChange={(e) => setContract('contractDate', e.target.value)} /></F>
            <F label="จำนวนรายการ"><input type="number" value={contract.contractItemCount} onChange={(e) => setContract('contractItemCount', Number(e.target.value))} /></F>
            <F label="วงเงินสัญญา (บาท)"><input type="number" step="0.01" value={contract.contractBudget} onChange={(e) => setContract('contractBudget', Number(e.target.value))} /></F>
            <F label="แหล่งเงิน"><input value={settings.fundSource} onChange={(e) => set('fundSource', e.target.value)} /></F>
            <F label="คำสั่งแต่งตั้งกรรมการ ที่"><input value={contract.committeeOrderNo} onChange={(e) => setContract('committeeOrderNo', e.target.value)} /></F>
            <F label="ลงวันที่ (คำสั่ง)"><input type="date" value={contract.committeeOrderDate} onChange={(e) => setContract('committeeOrderDate', e.target.value)} /></F>
            <F label="หน่วยนับ"><input value={contract.unit} onChange={(e) => setContract('unit', e.target.value)} /></F>
            <F label="ข้อระเบียบ"><textarea rows={4} value={settings.authorityText} onChange={(e) => set('authorityText', e.target.value)} /></F>

            <h4 style={st.h}>หน่วยงาน</h4>
            <F label="ส่วนราชการ"><input value={settings.orgName} onChange={(e) => set('orgName', e.target.value)} /></F>
            <F label="ที่อยู่"><input value={settings.orgAddress} onChange={(e) => set('orgAddress', e.target.value)} /></F>
            <F label="รหัสไปรษณีย์"><input value={settings.postcode} onChange={(e) => set('postcode', e.target.value)} /></F>
            <F label="โทร."><input value={settings.phone} onChange={(e) => set('phone', e.target.value)} /></F>
            <F label="เลขที่หนังสือ (คำนำหน้า)"><input value={settings.docNoPrefix} onChange={(e) => set('docNoPrefix', e.target.value)} /></F>
            <F label="เรียน"><input value={settings.to} onChange={(e) => set('to', e.target.value)} /></F>
            <F label="URL รูปตราครุฑ"><input value={settings.garudaUrl} onChange={(e) => set('garudaUrl', e.target.value)} placeholder="(ไม่บังคับ)" /></F>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', margin: '6px 0' }}>
              <input type="checkbox" checked={settings.thaiDigits} onChange={(e) => set('thaiDigits', e.target.checked)} /> ใช้เลขไทย (บันทึกข้อความ)
            </label>

            <h4 style={st.h}>ผู้ลงนาม</h4>
            {([['officer', 'เจ้าหน้าที่'], ['headOfficer', 'หัวหน้าเจ้าหน้าที่'], ['director', 'ผู้อนุมัติ']] as const).map(([k, label]) => (
              <div key={k}>
                <F label={label}><input list="rental-staff-list" value={settings[k].name} onChange={(e) => setPerson(k, 'name', e.target.value)} /></F>
                <F label="ตำแหน่ง"><input value={settings[k].position} onChange={(e) => setPerson(k, 'position', e.target.value)} /></F>
              </div>
            ))}
            <F label="ปฏิบัติราชการแทน"><input value={settings.directorActingFor} onChange={(e) => set('directorActingFor', e.target.value)} /></F>

            <h4 style={st.h}>คณะกรรมการตรวจรับ</h4>
            {settings.committee.map((c, i) => (
              <div key={i}>
                <F label={i === 0 ? 'ประธานกรรมการ' : `กรรมการ ${i}`}>
                  <input list="rental-staff-list" value={c.name} onChange={(e) => setCommittee(i, 'name', e.target.value)} />
                </F>
                <F label="ตำแหน่ง"><input value={c.position} onChange={(e) => setCommittee(i, 'position', e.target.value)} /></F>
              </div>
            ))}
          </div>

          <iframe ref={frameRef} title="preview" srcDoc={html} style={st.preview} />
        </div>
      </div>
    </div>
  );
}

function F({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label style={{ display: 'grid', gap: 2, marginBottom: 6, fontSize: 13 }}>
      <span style={{ color: '#555' }}>{label}</span>
      {children}
    </label>
  );
}

const st: Record<string, React.CSSProperties> = {
  overlay: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' },
  modal: { background: '#fff', width: '96vw', height: '94vh', borderRadius: 10, display: 'flex', flexDirection: 'column', overflow: 'hidden' },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderBottom: '1px solid #e5e5e5' },
  body: { flex: 1, display: 'grid', gridTemplateColumns: '340px 1fr', minHeight: 0 },
  form: { overflowY: 'auto', padding: 12, borderRight: '1px solid #eee' },
  h: { margin: '12px 0 6px', fontSize: 14 },
  preview: { width: '100%', height: '100%', border: 0, background: '#f1f1f1' },
};

/* ---------------- HTML template ---------------- */
type BuildArgs = {
  s: Settings; c: Contract; memoNo: string; docDate: string; serviceMonth: string; vendorName: string;
  invoiceNo: string; invoiceDate: string; deliveredDate: string;
  lines: { no: number; name: string; qty: number; price: number; total: number }[];
  grandTotal: number;
};

function buildHtml(a: BuildArgs): string {
  const { s, c: ct } = a;
  const vendor = esc(a.vendorName || '....................................');
  const machine = esc(ct.machineName);
  const month = thaiMonthYear(a.serviceMonth);
  const total = money(a.grandTotal);
  const totalText = bahtText(a.grandTotal);
  const budget = `${money(ct.contractBudget)} (${bahtText(ct.contractBudget)})`;

  const table = `
    <table class="items">
      <thead><tr>
        <th style="width:9%">ลำดับที่</th>
        <th>รายการทดสอบ</th>
        <th style="width:11%">หน่วยนับ</th>
        <th style="width:17%">จำนวนประมาณ<br/>(รายงานผลการทดสอบที่สมบูรณ์)</th>
        <th style="width:14%">ราคา/หน่วย<br/>(บาท)</th>
        <th style="width:16%">ราคารวม<br/>(บาท)</th>
      </tr></thead>
      <tbody>
        ${a.lines.map((l) => `<tr>
          <td class="c">${l.no}</td><td>${esc(l.name)}</td><td class="c">${esc(ct.unit)}</td>
          <td class="r">${qtyFmt(l.qty)}</td><td class="r">${money(l.price)}</td><td class="r">${money(l.total)}</td>
        </tr>`).join('')}
        <tr><td colspan="5" class="b">รวมเป็นเงินทั้งสิ้น (${totalText})</td><td class="r b">${total}</td></tr>
      </tbody>
    </table>`;

  const sign = (p: Person, role = '', extra = '') => `
    <div class="sign">
      <div>(ลงชื่อ)...................................${esc(role)}</div>
      <div>(${esc(p.name)})</div>
      <div>${esc(p.position)}</div>
      ${extra ? `<div>${esc(extra)}</div>` : ''}
    </div>`;

  const garuda = s.garudaUrl ? `<img src="${esc(s.garudaUrl)}" class="garuda" />` : '<div class="garuda"></div>';

  /* ---------- ส่วนที่ 1: บันทึกข้อความ เครื่อง เคมี ---------- */
  const memo = `
  <section class="page">
    <div class="memo-head">${garuda}<div class="memo-title">บันทึกข้อความ</div></div>
    <p class="field"><b>ส่วนราชการ</b> <span class="dot">${esc(s.orgName)} ${esc(s.orgAddress)} โทร. ${esc(s.phone)}</span></p>
    <div class="two">
      <p class="field"><b>ที่</b> <span class="dot">${esc(s.docNoPrefix)}${esc(a.memoNo)}</span></p>
      <p class="field"><b>วันที่</b> <span class="dot">${thaiDate(a.docDate)}</span></p>
    </div>
    <p class="field"><b>เรื่อง</b> <span class="dot">รายงานผลการตรวจรับน้ำยาที่ใช้กับ${machine} ตามปริมาณ และรายงานผลการทดสอบที่สมบูรณ์ และขออนุมัติเบิกจ่ายเงิน</span></p>
    <p><b>เรียน</b> ${esc(s.to)}</p>

    <p class="sub">ต้นเรื่อง</p>
    <p class="ind">จังหวัดขอนแก่น โดย${esc(s.orgName)} ได้ทำสัญญาเช่า${machine} พร้อมน้ำยา ตามสัญญาเช่า เลขที่ ${esc(ct.contractNo)} ลงวันที่ ${thaiDate(ct.contractDate)} จำนวน ${ct.contractItemCount} รายการ ในวงเงิน ${budget} จัดเช่าด้วย${esc(s.fundSource)} เพื่อใช้ในราชการของ${esc(s.orgName)} ${esc(s.orgAddress.replace(/^อำเภอ\S+\s*/, ''))}</p>

    <p class="sub">ข้อเท็จจริง</p>
    <p class="ind">บัดนี้ ${vendor} ผู้ให้เช่า ได้ทำการส่งมอบน้ำยาที่ใช้กับ${machine} ให้กับ${esc(s.orgName)} ประจำเดือน ${month} ตามหนังสือ${vendor} ผู้ให้เช่า ที่ ${esc(ct.contractNo)} ลงวันที่ ${thaiDate(ct.contractDate)}  รายละเอียด ดังนี้</p>
    ${table}
    <p class="ind">โดยมีคณะกรรมการตรวจรับพัสดุ ตามคำสั่งจังหวัดขอนแก่น ที่ ${esc(ct.committeeOrderNo)} ลงวันที่ ${thaiDate(ct.committeeOrderDate)} ได้ทำการตรวจรับแล้ว เมื่อวันที่ ${thaiDate(a.deliveredDate)} ปรากฏว่าน้ำยาที่ใช้กับ${machine} ที่ส่งมอบดังกล่าว มีจำนวนตามรายงานผลการทดสอบที่สมบูรณ์ และมีคุณภาพคุณสมบัติถูกต้อง ครบถ้วน ตรงตามสัญญาเช่ากำหนดทุกประการ (ตามใบตรวจรับของคณะกรรมการตรวจรับพัสดุ เอกสารแนบท้ายนี้)</p>

    <p class="sub">ข้อระเบียบ</p>
    <p class="ind">${esc(s.authorityText)}</p>
    <p class="ind">ข้อ 1 (3) ผู้อำนวยการโรงพยาบาลชุมชน ครั้งละไม่เกิน 2,000,000 บาท (สองล้านบาทถ้วน) </p>

    <p class="sub">ข้อเสนอ</p>
    <p class="ind">จึงเรียนมาเพื่อโปรดทราบ และพิจารณาอนุมัติให้ทำการเบิกจ่าย${esc(s.fundSource)} เป็นเงินค่าน้ำยาที่ใช้กับ${machine} ประจำเดือน ${month} เป็นจำนวนเงิน ${total} บาท (${totalText}) ให้กับ ${vendor} ผู้ให้เช่า ต่อไป</p>

    <div class="approve-grid">
      <div>เรียน ${esc(s.to)}<br/>&emsp;&emsp;เพื่อโปรดทราบ และพิจารณาอนุมัติ</div>
      ${sign(s.officer, 'เจ้าหน้าที่')}
      <div></div>
      <div class="order">คำสั่ง ${esc(s.to)}<br/>- ทราบ</div>
      ${sign(s.headOfficer, 'หัวหน้าเจ้าหน้าที่')}
      ${sign(s.director, '', s.directorActingFor)}
    </div>
  </section>`;

  /* ---------- ส่วนที่ 2: ใบตรวจรับพัสดุ ---------- */
  const inspection = `
  <section class="page">
    <div class="title">ใบตรวจรับพัสดุ</div>
    <div class="right-block">
      <div>${esc(s.orgName)}</div>
      <div>${esc(s.orgAddress)} ${esc(s.postcode)}</div>
    </div>
    <div class="right-blockC">
      <div>วันที่ ${thaiDate(a.docDate)}</div>
    </div>
    <p class="ind">ตามคำสั่งจังหวัดขอนแก่น ที่ ${esc(ct.committeeOrderNo)} ลงวันที่ ${thaiDate(ct.committeeOrderDate)} ได้แต่งตั้ง ข้าพเจ้าผู้มีนามข้างท้ายนี้เป็นคณะกรรมการตรวจรับพัสดุ ในการเช่า${machine} พร้อมน้ำยา จำนวน ${ct.contractItemCount} รายการ ในวงเงิน ${budget} จัดเช่าด้วย${esc(s.fundSource)} </p>
    <p class="ind">ในการนี้ ${vendor} ผู้ให้เช่า ได้ทำการส่งมอบน้ำยาที่ใช้กับ${machine} ตามสัญญาเช่า เลขที่ ${esc(ct.contractNo)} ลงวันที่ ${thaiDate(ct.contractDate)} ตามหนังสือแจ้งส่งมอบของ ${vendor} ผู้ให้เช่า ที่ ${esc(a.invoiceNo || '..............')} ลงวันที่ ${thaiDate(a.invoiceDate)} โดยรายละเอียดดังนี้</p>
    
    ${table}
    <p class="ind">คณะกรรมการตรวจรับพัสดุ ได้ทำการตรวจรับน้ำยาที่ใช้กับ${machine} ตามปริมาณและรายงานผลการทดสอบที่สมบูรณ์ดังกล่าวข้างต้น แล้วเห็นว่า มีปริมาณและคุณภาพถูกต้อง ครบถ้วน ตรงตามสัญญาเช่าทุกประการ ตามที่ ${vendor} ผู้ให้เช่า ได้ส่งมอบในวันที่ ${thaiDate(a.deliveredDate)} และได้ส่งมอบให้แก่ ${esc(s.orgName)} รับไว้เป็นการถูกต้องครบถ้วนแล้ว ในวันนี้</p>
    <p class="ind">คณะกรรมการตรวจรับพัสดุ จึงพร้อมกันลงลายมือชื่อไว้เป็นหลักฐาน</p>
    <div class="signs-right">
      ${s.committee.map((c, i) => sign(c, i === 0 ? 'ประธานกรรมการ' : 'กรรมการ')).join('')}
    </div>
  </section>`;

  /* ---------- ส่วนที่ 3: แบบแสดงความบริสุทธิ์ใจ ---------- */
  const people: [Person, string][] = [
    [s.headOfficer, 'หัวหน้าเจ้าหน้าที่'],
    [s.officer, 'เจ้าหน้าที่'],
    ...s.committee.map((c, i): [Person, string] => [c, i === 0 ? 'ประธานกรรมการตรวจรับพัสดุ' : 'กรรมการตรวจรับพัสดุ']),
  ];
  const conflict = `
  <section class="page">
    <div class="title" style="font-size:16pt">แบบแสดงความบริสุทธิ์ใจในการจัดซื้อจัดจ้างทุกวิธีของหน่วยงาน  <br/>ในการเปิดเผยข้อมูลความขัดแย้งทางผลประโยชน์<br/>ของหัวหน้าเจ้าหน้าที่ เจ้าหน้าที่ และคณะกรรมการตรวจรับพัสดุ</div>
    <div class="title" style="font-size:16pt"> ------------------------------------------------------------------</p></div>
    <p class="ind">ประกอบรายการจัดซื้อ/จัดเช่า${machine} พร้อมน้ำยา</p>
    <p class="ind">บันทึกข้อความ เลขที่ ${esc(s.docNoPrefix.replace(/^ขก\s*/, ''))}${esc(a.memoNo)}  ลงวันที่ ${thaiDate(a.docDate)} </p>
    <br/>
    <div class="people-list" style="display: grid; grid-template-columns: max-content 1fr; column-gap: 24px; row-gap: 2px;">
      ${people.map(([p, r]) => `
        <p class="indno" style="margin: 0; white-space: nowrap;">ข้าพเจ้า ${esc(p.name)}</p>
        <p class="indno" style="margin: 0;">ตำแหน่ง ${esc(p.position)} (${esc(r)})</p>
      `).join('')}
    </div>
     <br/>
    <p class="ind">ขอให้คำรับรองว่าไม่มีความเกี่ยวข้องหรือมีส่วนได้ส่วนเสียไม่ว่าโดยตรงหรือโดยอ้อม หรือผลประโยชน์ใดๆ ที่ก่อให้เกิดความขัดแย้งทางผลประโยชน์กับผู้ขาย ผู้รับจ้าง ผู้เสนองาน หรือผู้ชนะประมูล หรือผู้มีส่วนเกี่ยวข้องที่เข้ามามีนิติสัมพันธ์ และวางตัวเป็นกลางในการดำเนินการเกี่ยวกับการพัสดุ ปฏิบัติหน้าที่ด้วยจิตสำนึก ด้วยความโปร่งใส สามารถให้มีผู้เกี่ยวข้องตรวจสอบได้ทุกเวลา มุ่งประโยชน์ส่วนรวมเป็นสำคัญ ตามที่ระบุไว้ในประกาศสำนักงานปลัดกระทรวงสาธารณสุข ว่าด้วยแนวทางปฏิบัติงานเพื่อตรวจสอบบุคลากรในหน่วยงานด้านการจัดซื้อจัดจ้าง พ.ศ. 2560</p>
    <p class="ind">หากปรากฏว่าเกิดความขัดแย้งทางผลประโยชน์ระหว่างข้าพเจ้ากับผู้ขาย ผู้รับจ้าง ผู้เสนองาน หรือผู้ชนะประมูล หรือผู้มีส่วนเกี่ยวข้องที่เข้ามามีนิติสัมพันธ์ ข้าพเจ้าจะรายงานให้ทราบโดยทันที</p>
    <br/>
    <div class="signs-grid">
      ${people.map(([p, r]) => sign(p, r)).join('')}
    </div>
  </section>`;

  let memoHtml = memo;
  if (s.thaiDigits) memoHtml = memoHtml.replace(/>([^<]*)</g, (_m, txt: string) => '>' + toThaiDigits(txt) + '<');
  const body = memoHtml + inspection + conflict;

 return `<!doctype html>
<html lang="th">
<head>
<meta charset="utf-8">
<title>ใบตรวจรับเช่า</title>
<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap" rel="stylesheet">
<style>
  @page { size: A4; margin: 2cm 1.5cm 2cm 1.5cm; }
  * { box-sizing: border-box; }
  body { font-family: 'TH SarabunPSK', 'TH Sarabun New', 'Sarabun', sans-serif; font-size: 16pt; line-height: 1.3; color: #000; margin: 0; }
  p { margin: 0 0 4pt; }
  .page { page-break-after: always; break-after: page; }
  .page:last-child { page-break-after: auto; break-after: auto; }
  .memo-head { position: relative; height: 1.6cm; margin-bottom: 6pt; }
  .garuda { position: absolute; left: 0; top: 0; height: 1.5cm; }
  .memo-title { text-align: center; font-size: 29pt; font-weight: 700; line-height: 1.5cm; }
  .field { display: flex; align-items: baseline; gap: 6pt; }
  .field b { white-space: nowrap; font-size: 20pt; }
  .dot { flex: 1; border-bottom: 1px dotted #000; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 12pt; }
  .sub { font-weight: 700; text-decoration: underline; text-indent: 1.5cm; margin-top: 6pt; }
  .approve-grid { display: grid; grid-template-columns: 1fr 1fr; column-gap: 12pt; margin-top: 14pt; page-break-inside: avoid; break-inside: avoid; }
  .order { text-align: center; margin-top: 14pt; }
  .ind { text-indent: 1.5cm; text-align: justify; }
  .indno { text-indent: 0cm; text-align: justify; }
  .title { text-align: center; font-size: 16pt; font-weight: 700; margin-bottom: 6pt; }
  .right-block { margin-left: 60%; margin-bottom: 8pt; }
  .right-blockC { margin-left: 50%; margin-bottom: 8pt; }
  .right-blockR { margin-left: 70%; margin-bottom: 8pt; }

  table.items { width: 100%; border-collapse: collapse; margin: 6pt 0 8pt; font-size: 14pt; }
  table.items th, table.items td { border: 1px solid #000; padding: 1pt 4pt; vertical-align: top; }
  table.items th { text-align: center; font-weight: 700; line-height: 1.1; }
  table.items thead { display: table-header-group; }
  table.items tr { page-break-inside: avoid; break-inside: avoid; }
  .c { text-align: center; } .r { text-align: right; } .b { font-weight: 700; }
  .sign { text-align: center; margin-top: 22pt; page-break-inside: avoid; break-inside: avoid; }
  .signs-right .sign { margin-left: 40%; }
  .approve { margin-top: 18pt; margin-left: 40%; page-break-inside: avoid; break-inside: avoid; }
  .approve > div:first-child { margin-bottom: -10pt; }

  .signs-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    column-gap: 12pt;
    row-gap: 24pt; /* ระยะห่างระหว่างแถวบน-ล่าง */
  }

  .signs-grid .sign {
    text-align: left;
    margin-top: 0;
    page-break-inside: avoid;
  }

  /* บรรทัดที่ 2 (ชื่อในวงเล็บ): เยื้องให้ตรงกลางใต้เส้นจุด */
  .signs-grid .sign > div:nth-child(2) {
    padding-left: 1.1cm;
  }

  /* บรรทัดที่ 3 (ตำแหน่ง): ชิดซ้ายตรงกับคำว่า "ลงนาม" */
  .signs-grid .sign > div:nth-child(3)  { position: relative; left: 0.5cm; }
  
    /* กรรมการ (ช่องที่ 5): เลื่อนชื่อและตำแหน่งไปทางซ้าย ปรับระยะได้ที่ค่า -1.2cm */

  .signs-grid .sign:nth-child(2) > div:nth-child(n+3) { position: relative; left: 1.7cm; }

  @media screen {
    body { background: #e9e9e9; padding: 16px 0; }
    .page { background: #fff; width: 21cm; min-height: 29.7cm; margin: 0 auto 16px; padding: 2cm 1.5cm; box-shadow: 0 1px 4px rgba(0,0,0,.2); }
  }
  @media print {
    body { background: none; padding: 0; }
    .page { width: auto; min-height: auto; margin: 0; padding: 0; box-shadow: none; }
  }
</style>
</head>
<body>${body}</body>
</html>`;
}