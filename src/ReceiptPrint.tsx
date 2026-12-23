import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X, Settings2 } from 'lucide-react';
import { GARUDA_DATA_URI } from './garudaImage';

type Row = Record<string, any>;
type Person = { name: string; position: string };
type PersonKey = 'inspector' | 'receiverOfficer' | 'officer' | 'headOfficer' | 'director';
type Settings = {
  orgName: string;
  district: string;
  province: string;
  governor: string;
  category: string;
} & Record<PersonKey, Person>;

const STORAGE_KEY = 'receipt-inspection-settings-v1';

const DEFAULT_SETTINGS: Settings = {
  orgName: 'โรงพยาบาลน้ำพอง',
  district: 'น้ำพอง',
  province: 'ขอนแก่น',
  governor: 'ผู้ว่าราชการจังหวัดขอนแก่น',
  category: 'วัสดุวิทยาศาสตร์การแพทย์',
  inspector: { name: 'นายสมพงษ์ บุษราคัม', position: 'เจ้าพนักงานวิทยาศาสตร์การแพทย์ชำนาญงาน' },
  receiverOfficer: { name: 'นางศุภัชญา ปานสวัสดิ์', position: 'นักเทคนิคการแพทย์ชำนาญการ' },
  officer: { name: 'นายสันติ์ เกตดี', position: 'นักเทคนิคการแพทย์ชำนาญการ' },
  headOfficer: { name: 'นายกิตกานต์ ชมภูเพ็ชร', position: 'นักวิชาการพัสดุชำนาญการ' },
  director: { name: 'นายอุรส สิงห์งาม', position: 'ผู้อำนวยการโรงพยาบาลน้ำพอง' },
};

/* ---------- helpers ---------- */
const round3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000; // ราคา/ยอดเงินเก็บทศนิยมได้ 3 ตำแหน่ง
const money = (v: unknown) =>
  Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 3 });

const TH_MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];
const TH_SHORT_MONTHS = [
  'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
  'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.',
];

const toDate = (v: string) => new Date(v.slice(0, 10) + 'T00:00:00');
const fullDateBE = (v?: string | null) => {
  if (!v) return '....................';
  const d = toDate(v);
  if (isNaN(d.getTime())) return '....................';
  return `${d.getDate()} ${TH_MONTHS[d.getMonth()]} ${d.getFullYear() + 543}`;
};
const shortDateBE = (v?: string | null) => {
  if (!v) return '....................';
  const d = toDate(v);
  if (isNaN(d.getTime())) return '....................';
  return `${d.getDate()} ${TH_SHORT_MONTHS[d.getMonth()]} ${d.getFullYear() + 543}`;
};
const addDays = (v: string, days: number) => {
  if (!v) return '';
  const d = toDate(v);
  if (isNaN(d.getTime())) return '';
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const fiscalYearBE = (v: string) => {
  const d = toDate(v);
  return d.getFullYear() + 543 + (d.getMonth() >= 9 ? 1 : 0);
};

function bahtText(amount: number): string {
  const nums = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
  const units = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];
  const read = (s: string, higher = false): string => {
    if (s.length > 6) return read(s.slice(0, -6)) + 'ล้าน' + read(s.slice(-6), /[1-9]/.test(s.slice(0, -6)));
    let out = '';
    let seen = higher;
    for (let i = 0; i < s.length; i++) {
      const d = Number(s[i]);
      const pos = s.length - i - 1;
      if (d === 0) continue;
      if (pos === 1 && d === 1) out += 'สิบ';
      else if (pos === 1 && d === 2) out += 'ยี่สิบ';
      else if (pos === 0 && d === 1 && seen) out += 'เอ็ด';
      else out += nums[d] + units[pos];
      seen = true;
    }
    return out;
  };
  const [b, s] = Math.abs(amount).toFixed(2).split('.');
  const baht = read(b);
  const satang = read(s);
  if (!baht && !satang) return 'ศูนย์บาทถ้วน';
  return (baht ? baht + 'บาท' : '') + (satang ? satang + 'สตางค์' : 'ถ้วน');
}

/* ---------- component ---------- */
export default function ReceiptPrint({
  row,
  receiptLines,
  orders,
  poLines,
  items,
  vendors,
  staff,
  onClose,
}: {
  row: Row;
  receiptLines: Row[];
  orders: Row[];
  poLines: Row[];
  items: Row[];
  vendors: Row[];
  staff: Row[];
  onClose: () => void;
}) {
  const [settings, setSettings] = useState<Settings>(() => {
    try {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') };
    } catch {
      return DEFAULT_SETTINGS;
    }
  });
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    document.body.classList.add('gr-printing');
    return () => document.body.classList.remove('gr-printing');
  }, []);

  const s = settings;
  const remarks = String(row.note ?? row.remarks ?? '');
  const parseMeta = (label: string) => {
    const m = remarks.match(new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*:\\s*([^\\n]+)'));
    return m ? m[1].trim() : '';
  };

  // Linked Purchase Order
  const linkedPo = useMemo(
    () => orders.find((o) => String(o.id) === String(row.purchase_order_id ?? '')),
    [orders, row.purchase_order_id],
  );
  const poNote = String(linkedPo?.note ?? linkedPo?.remarks ?? '');

  // Dates & Numbers
  const initReceiptDate = String(row.received_on || row.receipt_date || new Date().toISOString()).slice(0, 10);
  const initOrderDate = String(linkedPo?.ordered_on || linkedPo?.order_date || initReceiptDate).slice(0, 10);
  const initDays = Number(poNote.match(/ระยะเวลาส่งมอบ:\s*(\d+)/)?.[1] ?? 60);
  const initDueDate =
    poNote.match(/กำหนดส่งมอบ:\s*(\d{4}-\d{2}-\d{2})/)?.[1] ?? addDays(initOrderDate, initDays);

  const rawPoNo = String(
    linkedPo?.purchase_number ||
      linkedPo?.order_number ||
      linkedPo?.doc_no ||
      row.po_doc_no ||
      parseMeta('Order_number') ||
      '',
  ).trim();
  const poFy = Number(linkedPo?.fiscal_year) || fiscalYearBE(initOrderDate);
  const cleanPoNo =
    rawPoNo && rawPoNo !== '—'
      ? /\/\d{4}$/.test(rawPoNo)
        ? rawPoNo
        : `${rawPoNo}/${poFy < 2400 ? poFy + 543 : poFy}`
      : '....................';

  const initBillNo = String(
    row.bill_number || row.invoice_number || parseMeta('Bill number') || '',
  ).trim();

  const [receiptDate, setReceiptDate] = useState(initReceiptDate);
  const [poNumber, setPoNumber] = useState(cleanPoNo);
  const [orderDate, setOrderDate] = useState(initOrderDate);
  const [dueDate, setDueDate] = useState(initDueDate);
  const [billNumber, setBillNumber] = useState(initBillNo && initBillNo !== '—' ? initBillNo : '');
  const [billDate, setBillDate] = useState(initOrderDate || initReceiptDate);

  const vendorObj =
    vendors.find((v) => String(v.id) === String(row.vendor_id || linkedPo?.vendor_id)) ?? {};
  const vendorName =
    vendorObj.name ??
    (row.vendor_name && row.vendor_name !== '—' ? row.vendor_name : linkedPo?.vendor_name) ??
    '....................';

  // Lines & Prices (ดึงราคาต่อ Pack จาก PO ก่อน เพื่อคำนวณยอดตรงตามใบสั่งซื้อ)
  const docLines = useMemo(() => {
    const rLines = receiptLines.filter((l) => String(l.receipt_id) === String(row.id));
    return rLines.map((l) => {
      const item = items.find((x) => String(x.id) === String(l.item_id));
      const pLine = poLines.find(
        (pl) =>
          String(pl.purchase_order_id) === String(row.purchase_order_id) &&
          String(pl.item_id) === String(l.item_id),
      );
      const unitsPerPack = Number(item?.units_per_pack || 1);
      const rawQty = Number(l.accepted_qty ?? l.received_qty ?? l.quantity ?? 0);

      // หาก PO สั่งเป็น Pack และราคาต่อหน่วยใน PO เป็นราคาต่อ Pack ให้แปลงจำนวนรับเข้าให้ตรงหน่วยกับ PO
      let qty = rawQty;
      let price = Number(l.unit_cost ?? l.unit_price ?? 0);

      if (pLine) {
        const poPackQty = Number(pLine.pack_qty ?? pLine.quantity ?? 0);
        const poBaseQty = Number(pLine.base_qty ?? poPackQty * unitsPerPack);
        const poUnitPrice = Number(pLine.unit_price ?? 0);
        if (poUnitPrice > 0) {
          price = poUnitPrice;
          if (unitsPerPack > 1 && poBaseQty > poPackQty && rawQty >= unitsPerPack && rawQty % unitsPerPack === 0) {
            qty = rawQty / unitsPerPack;
          }
        }
      }
      if (!price) {
        price = Number(item?.reference_price ?? item?.standard_cost ?? 0);
      }

      return {
        name: item?.name ?? String(l.item_id),
        qty,
        price,
        amount: round3(qty * price),
      };
    });
  }, [receiptLines, row.id, row.purchase_order_id, items, poLines]);

  const total = round3(docLines.reduce((sum, l) => sum + l.amount, 0));
  const itemCount = docLines.length;
  const docCode = String(row.doc_no || row.receipt_number || row.id || 'GR');

  const handlePrint = () => {
    const old = document.title;
    const cleanCode = docCode.replace(/[^a-zA-Z0-9_-]/g, '_');
    document.title = `GR_${cleanCode}_receipt_${receiptDate.replace(/-/g, '')}`;
    const restore = () => {
      document.title = old;
    };
    window.addEventListener('afterprint', restore, { once: true });
    window.print();
    setTimeout(restore, 4000);
  };

  /* ---------- settings helpers ---------- */
  const setS = (k: keyof Settings) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setSettings((p) => ({ ...p, [k]: e.target.value }));

  const personField = (label: string, k: PersonKey) => (
    <label>
      <span>{label}</span>
      <input
        list="gr-staff"
        value={s[k].name}
        placeholder="ชื่อ-สกุล"
        onChange={(e) => {
          const name = e.target.value;
          const st = staff.find((x) => x.full_name === name);
          setSettings((p) => ({ ...p, [k]: { name, position: st?.position ?? p[k].position } }));
        }}
      />
      <input
        value={s[k].position}
        placeholder="ตำแหน่ง"
        onChange={(e) => {
          const position = e.target.value;
          setSettings((p) => ({ ...p, [k]: { ...p[k], position } }));
        }}
      />
    </label>
  );

  // สร้างบรรทัด "ข้าพเจ้า .......ชื่อ....... (ตำแหน่งบทบาท)" หน้า 2 ให้จุดไข่ปลาสวยงามเหมือนต้นฉบับ
  const dotNameLine = (name: string, roleLabel: string) => (
    <div className="gr-dot-row">
      <span className="gr-dot-lbl">ข้าพเจ้า</span>
      <span className="gr-dot-fill">
        ...............................{name}.....................................
      </span>
      <span className="gr-dot-role">({roleLabel})</span>
    </div>
  );

  return createPortal(
    <div className="gr-root">
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap" />
      <style>{CSS_GR}</style>

      {/* ===== Toolbar ===== */}
      <div className="gr-toolbar">
        <b>พิมพ์ใบตรวจรับพัสดุ (ชุด 2 หน้า) — {docCode}</b>
        <span className="sp" />
        <button onClick={() => setShowSettings((v) => !v)}>
          <Settings2 size={14} />
          ตั้งค่าเอกสาร
        </button>
        <button className="primary" onClick={handlePrint}>
          <Printer size={14} />
          พิมพ์ / PDF
        </button>
        <button onClick={onClose}>
          <X size={14} />
          ปิด
        </button>
      </div>

      {/* ===== Settings Panel ===== */}
      {showSettings && (
        <div className="gr-settings">
          <datalist id="gr-staff">
            {staff.map((x) => (
              <option key={x.id} value={x.full_name} />
            ))}
          </datalist>
          <label>
            <span>เลขที่รายงานขอซื้อ/จ้าง (สัญญา)</span>
            <input value={poNumber} onChange={(e) => setPoNumber(e.target.value)} />
          </label>
          <label>
            <span>ลงวันที่ (ใบสั่งซื้อ/รายงานขอซื้อ)</span>
            <input type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} />
          </label>
          <label>
            <span>ครบกำหนดส่งมอบวันที่</span>
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </label>
          <label>
            <span>วันที่ตรวจรับพัสดุ</span>
            <input type="date" value={receiptDate} onChange={(e) => setReceiptDate(e.target.value)} />
          </label>
          <label>
            <span>ใบส่งของเลขที่ (Bill number)</span>
            <input value={billNumber} onChange={(e) => setBillNumber(e.target.value)} placeholder="เช่น 1608765" />
          </label>
          <label>
            <span>ลงวันที่ (ใบส่งของ)</span>
            <input type="date" value={billDate} onChange={(e) => setBillDate(e.target.value)} />
          </label>
          <label>
            <span>ชื่อหน่วยงาน</span>
            <input value={s.orgName} onChange={setS('orgName')} />
          </label>
          <label>
            <span>ประเภทพัสดุ</span>
            <input value={s.category} onChange={setS('category')} />
          </label>
          <label>
            <span>อำเภอ</span>
            <input value={s.district} onChange={setS('district')} />
          </label>
          <label>
            <span>จังหวัด</span>
            <input value={s.province} onChange={setS('province')} />
          </label>
          <label className="full">
            <span>เรียน (ผู้มีอำนาจ)</span>
            <input value={s.governor} onChange={setS('governor')} />
          </label>
          {personField('ผู้ตรวจรับพัสดุ', 'inspector')}
          {personField('เจ้าหน้าที่ (ผู้รับมอบเข้าคลัง - หน้า 1)', 'receiverOfficer')}
          {personField('เจ้าหน้าที่ (แบบบริสุทธิ์ใจ - หน้า 2)', 'officer')}
          {personField('หัวหน้าเจ้าหน้าที่', 'headOfficer')}
          {personField('ผู้อำนวยการ', 'director')}
          <div className="full">
            <button onClick={() => setSettings(DEFAULT_SETTINGS)}>คืนค่าเริ่มต้น</button>
          </div>
        </div>
      )}

      {/* ===== Document (2 Pages matching GR_GR-69-0043_receipt_20261116.pdf) ===== */}
      <div className="gr-doc">
        {/* ================= หน้า 1: รายงานตรวจรับพัสดุ ================= */}
        <section className="gr-page p1">
          <div className="gr-head-p1">
            <img className="gr-garuda" src={GARUDA_DATA_URI} alt="" />
            <div className="gr-org-date">
              <div>
                {s.orgName} อ. {s.district} จ. {s.province}
              </div>
              <div>วันที่ {fullDateBE(receiptDate)}</div>
            </div>
          </div>

          <div className="gr-subj">เรื่อง &nbsp;รายงานตรวจรับพัสดุ</div>
          <div className="gr-to">เรียน &nbsp;{s.governor}</div>

          <p className="gr-p ind">
            ตามที่จังหวัด{s.province} โดย{s.orgName} ได้ตกลงซื้อ/จ้าง{s.category}จำนวน &nbsp;{itemCount} รายการ
            ตามรายงานขอซื้อ/จ้างที่ {poNumber} &nbsp;ลงวันที่ &nbsp;{fullDateBE(orderDate)} &nbsp;ครบกำหนดส่งมอบวันที่
            &nbsp;{fullDateBE(dueDate)}
          </p>
          <p className="gr-p ind2">
            บัดนี้ผู้ขาย {vendorName} &nbsp;ได้จัดส่งมอบ{s.category} จำนวน &nbsp;&nbsp;{itemCount} รายการ
            ตามใบส่งของเลขที่ {billNumber || '....................'} &nbsp;ลงวันที่ {shortDateBE(billDate)}{' '}
            &nbsp;&nbsp;ดังต่อไปนี้
          </p>

          <table className="gr-tb">
            <colgroup>
              <col style={{ width: '7%' }} />
              <col style={{ width: '46%' }} />
              <col style={{ width: '15%' }} />
              <col style={{ width: '16%' }} />
              <col style={{ width: '16%' }} />
            </colgroup>
            <thead>
              <tr>
                <th>
                  ลำดับ
                  <br />
                  ที่
                </th>
                <th>รายการ</th>
                <th>
                  จำนวนที่ส่งมอบ
                  <br />
                  (หน่วย)
                </th>
                <th>
                  ราคาต่อหน่วย
                  <br />
                  (บาท)
                </th>
                <th>ราคารวม (บาท)</th>
              </tr>
            </thead>
            <tbody>
              {docLines.length > 0 ? (
                docLines.map((l, i) => (
                  <tr key={i}>
                    <td className="ctr">{i + 1}</td>
                    <td>{l.name}</td>
                    <td className="ctr">{l.qty}</td>
                    <td className="ctr">{money(l.price)}</td>
                    <td className="ctr">{money(l.amount)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="ctr">
                    — ไม่พบรายการรับเข้า —
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          <p className="gr-p" style={{ marginTop: '5mm' }}>
            ผู้ตรวจรับพัสดุ ตาม ผู้มีนามข้างท้าย ได้ตรวจรับพัสดุ เมื่อวันที่.{fullDateBE(receiptDate)} ..
            &nbsp;แล้วปรากฏว่าถูกต้องครบถ้วนตามสัญญา / ใบสั่งซื้อ/ใบสั่งจ้าง ทุกประการ จึงออกหนังสือสำคัญฉบับนี้ไว้
            วันที่ &nbsp;{fullDateBE(receiptDate)} ..จึงเห็นสมควรจ่ายเงินจำนวนทั้งสิ้น {money(total)} บาท ({' '}
            {bahtText(total)})
          </p>

          <div className="gr-mid-sig">
            <div>ลงชื่อ.............................................. &nbsp;&nbsp;&nbsp;&nbsp;ผู้ตรวจรับพัสดุ</div>
            <div className="nm">({s.inspector.name})</div>
            <div>ตำแหน่ง {s.inspector.position}</div>
          </div>

          <p className="gr-p" style={{ marginTop: '4.5mm' }}>
            ข้าพเจ้า &nbsp;{s.receiverOfficer.name} ได้รับพัสดุจำนวน {itemCount} &nbsp;รายการ
            จากผู้ตรวจรับเรียบร้อยแล้วและได้ส่งมอบให้คลังพัสดุเพื่อไว้เบิกจ่ายให้แก่{s.orgName}เรียบร้อยแล้วในวันที่
            {fullDateBE(receiptDate)}
          </p>

          <div className="gr-mid-sig">
            <div>(ลงชื่อ)..........................................เจ้าหน้าที่</div>
            <div className="nm">( {s.receiverOfficer.name} )</div>
            <div>ตำแหน่ง {s.receiverOfficer.position}</div>
          </div>

          <div className="gr-appr">
            <div className="gr-appr-l">
              <div className="sm">เรียน {s.governor}</div>
              <div className="sm ind-sm">
                -คณะกรรมการตรวจรับได้ตรวจนับรับพัสดุและส่งมอบแก่ เจ้าหน้าที่ไว้เรียบร้อยแล้ว
                เห็นควรดำเนินการเบิกจ่ายชำระหนี้ได้
              </div>
              <div className="gr-bot-sig">
                <div>({s.headOfficer.name})</div>
                <div>{s.headOfficer.position}</div>
                <div>หัวหน้าเจ้าหน้าที่</div>
              </div>
            </div>

            <div className="gr-appr-r">
              <div className="sm">คำสั่ง {s.governor}</div>
              <div className="sm" style={{ paddingLeft: '3mm' }}>
                - เห็นชอบให้ดำเนินการได้
              </div>
              <div className="gr-bot-sig r">
                <div>( {s.director.name} )</div>
                <div className="nw">{s.director.position}ปฏิบัติราชการแทน</div>
                <div className="nw">{s.governor}</div>
              </div>
            </div>
          </div>
        </section>

        {/* ================= หน้า 2: แบบแสดงความบริสุทธิ์ใจฯ ================= */}
        <section className="gr-page p2">
          <div className="gr-p2-title">
            <div>แบบแสดงความบริสุทธิ์ใจในการจัดซื้อจัดจ้างของหน่วยงาน (วงเงินเล็กน้อยไม่เกิน 100,000 บาท)</div>
            <div>ในการเปิดเผยข้อมูลความขัดแย้งทางผลประโยชน์ของหัวหน้าเจ้าหน้าที่ &nbsp;เจ้าหน้าที่ และผู้ตรวจรับพัสดุ</div>
          </div>

          <div className="gr-p2-meta">
            <div className="col-l">
              <div>รายการซื้อ &nbsp;{s.category}</div>
              <div style={{ marginTop: '3.5mm' }}>ผู้ประกอบการ &nbsp;{vendorName}</div>
            </div>
            <div className="col-r">
              <div>งบประมาณ &nbsp;&nbsp;{money(total)} &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;บาท</div>
              <div style={{ marginTop: '3.5mm' }}>เลขที่สัญญา &nbsp;{poNumber}</div>
            </div>
          </div>

          <div className="gr-p2-dash">
            ---------------------------------------------------------------------------------------------------------
          </div>

          <div className="gr-p2-names">
            {dotNameLine(s.headOfficer.name, 'หัวหน้าเจ้าหน้าที่')}
            {dotNameLine(s.officer.name, 'เจ้าหน้าที่')}
            {dotNameLine(s.inspector.name, 'ผู้ตรวจรับพัสดุ')}
          </div>

          <p className="gr-p ind" style={{ marginTop: '6mm' }}>
            ขอให้คำรับรองว่าไม่มีความเกี่ยวข้องหรือมีส่วนได้ส่วนเสียไม่ว่าโดยตรงหรือโดยอ้อม หรือผลประโยชน์ใดๆ
            ที่ก่อให้เกิดความขัดแย้งทางผลประโยชน์กับผู้ขาย ผู้รับจ้าง ผู้เสนองาน หรือผู้ชนะประมูล
            หรือผู้มีส่วนเกี่ยวข้องที่เข้ามามีนิติสัมพันธ์ และวางตัวเป็นกลางในการดำเนินการเกี่ยวกับการพัสดุ
            ปฏิบัติหน้าที่ด้วยจิตสำนึก ด้วยความโปร่งใส สามารถให้มีผู้เกี่ยวข้องตรวจสอบได้ทุกเวลา
            มุ่งประโยชน์ส่วนรวมเป็นสำคัญตามที่ระบุไว้ในประกาศสำนักงานปลัดกระทรวงสาธารณสุขว่าด้วยแนวทางปฏิบัติงานเพื่อตรวจสอบบุคลากรในหน่วยงานด้านการจัดซื้อจัดจ้าง
            พ.ศ. 2560
          </p>

          <p className="gr-p ind" style={{ marginTop: '4mm' }}>
            หากปรากฏว่าเกิดความขัดแย้งทางผลประโยชน์ระหว่างข้าพเจ้ากับผู้ขาย ผู้รับจ้าง ผู้เสนองาน หรือผู้ชนะประมูล
            หรือผู้มีส่วนเกี่ยวข้องที่เข้ามามีนิติสัมพันธ์ ข้าพเจ้าจะรายงานให้ทราบโดยทันที
          </p>

          <div className="gr-p2-sigs-top">
            <div className="gr-p2-sig-box">
              <div>ลงชื่อ................................. หัวหน้าเจ้าหน้าที่</div>
              <div className="nm">({s.headOfficer.name})</div>
              <div>ตำแหน่ง {s.headOfficer.position}</div>
            </div>
            <div className="gr-p2-sig-box">
              <div>ลงชื่อ.................................... เจ้าหน้าที่</div>
              <div className="nm">({s.officer.name})</div>
              <div>ตำแหน่ง {s.officer.position}</div>
            </div>
          </div>

          <div className="gr-p2-sigs-bot">
            <div className="gr-p2-sig-box">
              <div>ลงชื่อ....................................ผู้ตรวจรับพัสดุ</div>
              <div className="nm">({s.inspector.name})</div>
              <div>ตำแหน่ง {s.inspector.position}</div>
            </div>
          </div>
        </section>

    {/* ================= หน้า 3: รายงานตรวจรับพัสดุ ================= */}
        <section className="gr-page p1 p3">
          <div className="gr-head-p1">
            <img className="gr-garuda" src={GARUDA_DATA_URI} alt="" />
            <div className="gr-org-date">
              <div>
                {s.orgName} อ. {s.district} จ. {s.province}
              </div>
              <div>วันที่ {fullDateBE(receiptDate)}</div>
            </div>
          </div>

          <div className="gr-subj">เรื่อง &nbsp;รายงานตรวจรับพัสดุ</div>
          <div className="gr-to">เรียน &nbsp;{s.governor}</div>

          <p className="gr-p ind">
            ตามที่จังหวัด{s.province} โดย{s.orgName} ได้ตกลงซื้อ/จ้าง{s.category}จำนวน &nbsp;{itemCount} รายการ
            ตามรายงานขอซื้อ/จ้างที่ {poNumber} &nbsp;ลงวันที่ &nbsp;{fullDateBE(orderDate)} &nbsp;ครบกำหนดส่งมอบวันที่
            &nbsp;{fullDateBE(dueDate)}
          </p>
          <p className="gr-p ind2">
            บัดนี้ผู้ขาย {vendorName} &nbsp;ได้จัดส่งมอบ{s.category} จำนวน &nbsp;&nbsp;{itemCount} รายการ
            ตามใบส่งของเลขที่ {billNumber || '....................'} &nbsp;ลงวันที่ {shortDateBE(billDate)}{' '}
            &nbsp;&nbsp;ดังต่อไปนี้
          </p>

          <table className="gr-tb">
            <colgroup>
              <col style={{ width: '7%' }} />
              <col style={{ width: '46%' }} />
              <col style={{ width: '15%' }} />
              <col style={{ width: '16%' }} />
              <col style={{ width: '16%' }} />
            </colgroup>
            <thead>
              <tr>
                <th>
                  ลำดับ
                  <br />
                  ที่
                </th>
                <th>รายการ</th>
                <th>
                  จำนวนที่ส่งมอบ
                  <br />
                  (หน่วย)
                </th>
                <th>
                  ราคาต่อหน่วย
                  <br />
                  (บาท)
                </th>
                <th>ราคารวม (บาท)</th>
              </tr>
            </thead>
            <tbody>
              {docLines.length > 0 ? (
                docLines.map((l, i) => (
                  <tr key={i}>
                    <td className="ctr">{i + 1}</td>
                    <td>{l.name}</td>
                    <td className="ctr">{l.qty}</td>
                    <td className="ctr">{money(l.price)}</td>
                    <td className="ctr">{money(l.amount)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="ctr">
                    — ไม่พบรายการรับเข้า —
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          <p className="gr-p" style={{ marginTop: '5mm' }}>
            ผู้ตรวจรับพัสดุ ตาม ผู้มีนามข้างท้าย ได้ตรวจรับพัสดุ เมื่อวันที่.{fullDateBE(receiptDate)} ..
            &nbsp;แล้วปรากฏว่าถูกต้องครบถ้วนตามสัญญา / ใบสั่งซื้อ/ใบสั่งจ้าง ทุกประการ จึงออกหนังสือสำคัญฉบับนี้ไว้
            วันที่ &nbsp;{fullDateBE(receiptDate)} ..จึงเห็นสมควรจ่ายเงินจำนวนทั้งสิ้น {money(total)} บาท ({' '}
            {bahtText(total)})
          </p>

          <div className="gr-mid-sig">
            <div>ลงชื่อ.............................................. &nbsp;&nbsp;&nbsp;&nbsp;ผู้ตรวจรับพัสดุ</div>
            <div className="nm">({s.inspector.name})</div>
            <div>ตำแหน่ง {s.inspector.position}</div>
          </div>

          <p className="gr-p" style={{ marginTop: '4.5mm' }}>
            ข้าพเจ้า &nbsp;{s.receiverOfficer.name} ได้รับพัสดุจำนวน {itemCount} &nbsp;รายการ
            จากผู้ตรวจรับเรียบร้อยแล้วและได้ส่งมอบให้คลังพัสดุเพื่อไว้เบิกจ่ายให้แก่{s.orgName}เรียบร้อยแล้วในวันที่
            {fullDateBE(receiptDate)}
          </p>

          <div className="gr-mid-sig">
            <div>(ลงชื่อ)..........................................เจ้าหน้าที่</div>
            <div className="nm">( {s.receiverOfficer.name} )</div>
            <div>ตำแหน่ง {s.receiverOfficer.position}</div>
          </div>

          <div className="gr-appr">
            <div className="gr-appr-l">
              <div className="sm">เรียน {s.governor}</div>
              <div className="sm ind-sm">
                -คณะกรรมการตรวจรับได้ตรวจนับรับพัสดุและส่งมอบแก่ เจ้าหน้าที่ไว้เรียบร้อยแล้ว<br />
                เห็นควรดำเนินการเบิกจ่ายชำระหนี้ได้<br />
              </div>
              <div className="gr-bot-sig">
                <div>({s.headOfficer.name})</div>
                <div>{s.headOfficer.position}</div>
                <div>หัวหน้าเจ้าหน้าที่</div>
              </div>
            </div>

            <div className="gr-appr-r">
              <div className="sm">คำสั่ง {s.governor}</div>
              <div className="sm" style={{ paddingLeft: '3mm' }}>
                - เห็นชอบให้ดำเนินการได้
              </div>
              <div className="gr-bot-sig r">
                <div>( {s.director.name} )</div>
                <div className="nw">{s.director.position}ปฏิบัติราชการแทน</div>
                <div className="nw">{s.governor}</div>
              </div>
            </div>
          </div>
        </section>


      </div>
    </div>,
    document.body,
  );
}

/* ---------- CSS ---------- */
const CSS_GR = `
.gr-root{position:fixed;inset:0;z-index:1000;background:#e5e7eb;overflow:auto}
.gr-toolbar{position:sticky;top:0;z-index:2;display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 16px;background:#fff;border-bottom:1px solid #d1d5db;font-family:system-ui,sans-serif;font-size:14px}
.gr-toolbar .sp{flex:1}
.gr-toolbar button,.gr-settings button{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;cursor:pointer;font-size:14px}
.gr-toolbar .primary{background:#15803d;color:#fff;border-color:#15803d;font-weight:600}
.gr-settings{max-width:210mm;margin:12px auto;background:#fff;border-radius:8px;padding:12px 16px;display:grid;grid-template-columns:repeat(2,1fr);gap:8px 16px;font-family:system-ui,sans-serif;font-size:13px}
.gr-settings label{display:flex;flex-direction:column;gap:3px}
.gr-settings input{padding:4px 6px;border:1px solid #cbd5e1;border-radius:6px;font:inherit}
.gr-settings .full{grid-column:1/-1}

.gr-doc{font-family:'TH Sarabun New','THSarabunNew','Sarabun',sans-serif;color:#000;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.gr-doc *{box-sizing:border-box}
.gr-doc .gr-page{width:210mm;min-height:296.5mm;margin:8mm auto;background:#fff;padding:9mm 14mm 10mm 12.4mm;box-shadow:0 1px 6px rgba(0,0,0,.25);break-after:page;page-break-after:always}
.gr-doc .gr-page:last-child{break-after:auto;page-break-after:auto}

/* Page 1 (13pt Sarabun) */
.gr-doc .gr-page.p1{font-size:15pt;line-height:1.32}
.gr-head-p1{position:relative;height:28mm;margin-bottom:2mm}
.gr-garuda{display:block;margin:0 auto;height:25.1mm;width:auto}
.gr-org-date{position:absolute;left:108.5mm;top:17.5mm;line-height:1.32}
.gr-subj{margin-top:1mm;margin-bottom:3.5mm}
.gr-to{margin-bottom:3.5mm}
.gr-p{margin:0 0 1.2mm 0;text-align:left;word-break:break-word}
.gr-p.ind{text-indent:13mm}
.gr-p.ind2{text-indent:10mm}
.gr-doc .ctr{text-align:center}
.gr-doc .nw{white-space:nowrap}

/* Page 1 Table — กะทัดรัด พอดีข้อความ */
.gr-doc table.gr-tb{
  width:100%!important;
  max-width:100%!important;
  table-layout:fixed!important;
  border-collapse:collapse!important;
  margin:2.5mm 0!important;
  background:#fff!important;
  font-family:'TH Sarabun New','THSarabunNew','Sarabun','Tahoma',sans-serif;
}
.gr-doc table.gr-tb th,.gr-doc table.gr-tb td{
  border:0.8pt solid #000!important;
  background:transparent!important;
  color:#000!important;
  white-space:normal!important;
  word-break:break-word;
  overflow-wrap:anywhere;
  height:auto!important;
  font-size:12.5pt!important;
  line-height:1.2!important;
  padding:0.8mm 1.5mm!important;
  vertical-align:middle!important;
}
.gr-doc table.gr-tb th{
  font-weight:700!important;
  text-align:center!important;
}
.gr-doc table.gr-tb td{
  font-weight:400!important;
}
.gr-doc table.gr-tb td.ctr{white-space:nowrap!important}
.gr-doc table.gr-tb td.name{text-align:left}

/* Middle Signatures (Inspector & Receiver Officer) */
.gr-mid-sig{margin-left:45.5mm;margin-top:4mm;line-height:1.32;break-inside:avoid}
.gr-mid-sig .nm{padding-left:10mm}

/* Bottom Approval Grid */
.gr-appr{display:flex;justify-content:space-between;align-items:flex-start;margin-top:4.5mm;break-inside:avoid}
.gr-appr-l{width:112mm}
.gr-appr-r{width:70mm}
.gr-appr .sm{font-size:15pt;line-height:1.32}
.gr-appr .ind-sm{text-indent:6.5mm}
.gr-bot-sig{margin-top:8mm;width:72mm;text-align:center;font-size:15pt;line-height:1.32}
.gr-bot-sig.r{width:72mm;margin-left:-4mm}

/* Page 2 (14pt Sarabun) */
.gr-doc .gr-page.p2{font-size:14pt;line-height:1.38;padding-top:11mm}
.gr-p2-title{text-align:center;font-weight:700;line-height:1.38;margin-bottom:10mm}
.gr-p2-meta{display:flex;justify-content:space-between;margin-bottom:4mm}
.gr-p2-meta .col-l{width:105mm}
.gr-p2-meta .col-r{width:75mm}
.gr-p2-dash{text-align:center;margin:2mm 0 4mm;letter-spacing:0.3px}
.gr-p2-names{line-height:1.42}
.gr-dot-row{display:flex;align-items:baseline;gap:4mm}
.gr-dot-lbl{width:20mm;flex-shrink:0}
.gr-dot-fill{white-space:nowrap;overflow:hidden}
.gr-dot-role{white-space:nowrap}

.gr-p2-sigs-top{display:flex;justify-content:space-between;margin-top:11mm;break-inside:avoid}
.gr-p2-sigs-bot{margin-top:13mm;break-inside:avoid}
.gr-p2-sig-box{width:86mm;line-height:1.38}
.gr-p2-sig-box .nm{padding-left:8mm}

/* Page 3 (14pt Sarabun) */

.gr-page.p1.p3 { font-size: 12pt; line-height: 1.1; }
.gr-doc .gr-page.p3 table.gr-tb th,
.gr-doc .gr-page.p3 table.gr-tb td { font-size: 10.5pt !important; }
.gr-page.p3 { break-before: page; page-break-before: always; }
/* ส่วนท้ายของหน้าสำเนา: เรียน / คำสั่ง / ลายเซ็น */
.gr-doc .gr-page.p3 .gr-appr .sm,
.gr-doc .gr-page.p3 .gr-bot-sig { font-size: 12pt !important; line-height: 1.1; }

/* ลายเซ็นตรงกลาง: ผู้ตรวจรับ / เจ้าหน้าที่ */
.gr-doc .gr-page.p3 .gr-mid-sig { font-size: 11pt !important; }



@media print{
  @page{size:A4;margin:0}
  html,body{margin:0!important;padding:0!important;background:#fff!important}
  body.gr-printing>*:not(.gr-root){display:none!important}
  .gr-root{position:static;overflow:visible;background:#fff}
  .gr-toolbar,.gr-settings{display:none!important}
  .gr-doc .gr-page{margin:0;box-shadow:none}
}
`;