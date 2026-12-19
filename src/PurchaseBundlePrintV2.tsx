import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X, Settings2 } from 'lucide-react';
import { GARUDA_DATA_URI } from './garudaImage';

type Row = Record<string, any>;
type Person = { name: string; position: string };
type PersonKey = 'officer' | 'headOfficer' | 'director' | 'specifier' | 'inspector';
type Settings = {
  orgName: string; district: string; province: string; phone: string; orgAddress: string;
  deliveryPlace: string; refPrefix: string; governor: string; category: string;
  budgetSource: string; purpose: string; warranty: string; authorityText: string;
} & Record<PersonKey, Person>;

const STORAGE_KEY = 'purchase-bundle-settings-v2-clean';

const DEFAULT_SETTINGS: Settings = {
  orgName: 'โรงพยาบาลน้ำพอง',
  district: 'น้ำพอง',
  province: 'ขอนแก่น',
  phone: '043441011',
  orgAddress: '122/2 ถ.มิตรภาพ ตำบลน้ำพอง อำเภอน้ำพอง จังหวัดขอนแก่น',
  deliveryPlace: 'โรงพยาบาลน้ำพอง 122/2 ถ.มิตรภาพ',
  refPrefix: 'ขก 0033.36.1',
  governor: 'ผู้ว่าราชการจังหวัดขอนแก่น',
  category: 'วัสดุวิทยาศาสตร์การแพทย์',
  budgetSource: 'เงินบำรุงโรงพยาบาลน้ำพอง',
  purpose: 'ใช้ตรวจวิเคราะห์ทางห้องปฏิบัติการและบริการคนไข้ของโรงพยาบาลน้ำพอง',
  warranty: '1 ปี',
  officer: { name: 'นายสันติ์ เกตดี', position: 'นักเทคนิคการแพทย์ชำนาญการ' },
  headOfficer: { name: 'นายกิตกานต์ ชมภูเพ็ชร', position: 'นักวิชาการพัสดุชำนาญการ' },
  director: { name: 'นายอุรส สิงห์งาม', position: 'ผู้อำนวยการโรงพยาบาลน้ำพอง' },
  specifier: { name: 'นายสมพงษ์ บุษราคัม', position: 'เจ้าพนักงานวิทยาศาสตร์การแพทย์ชำนาญงาน' },
  inspector: { name: 'นายสมพงษ์ บุษราคัม', position: 'เจ้าพนักงานวิทยาศาสตร์การแพทย์ชำนาญงาน' },
  authorityText:
    'ดำเนินการซื้อโดยวิธีเฉพาะเจาะจงเนื่องจากวงเงินขอซื้อหรือขอจ้างครั้งนี้ไม่เกิน 500,000 บาท โรงพยาบาลน้ำพองจึงขออนุมัติขอซื้อหรือขอจ้างโดยวิธีเฉพาะเจาะจงตามนัยพระราชบัญญัติการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.2560 มาตรา 56(2)(ข) และระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.2560 ข้อ 24 ข้อ 28(3) และข้อ 39 กฎกระทรวงกำหนดวงเงินการจัดซื้อจัดจ้างพัสดุโดยวิธีเฉพาะเจาะจง วงเงินการจัดซื้อจัดจ้างที่ไม่ทำข้อตกลงเป็นหนังสือ และวงเงินการจัดซื้อจัดจ้างในการตรวจรับพัสดุ พ.ศ.2560 ข้อ 1 ข้อ 4 ข้อ 5 และตามคำสั่งจังหวัดขอนแก่นที่ 4871/2565 ลงวันที่ 25 ตุลาคม พ.ศ. 2565 (ผนวก ฉ)(แนบท้ายคำสั่งจังหวัดขอนแก่น) ผู้ว่าราชการจังหวัดขอนแก่นมอบอำนาจให้ผู้อำนวยการโรงพยาบาลชุมชนปฏิบัติราชการแทนในการจัดซื้อจัดจ้างและการบริหารพัสดุตามพระราชบัญญัติการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.2560 ด้วยเงินบำรุงของหน่วยบริการสาธารณสุข ภายในวงเงินไม่เกิน 20,000,000 บาท และการพิจารณาคัดเลือกข้อเสนอโดยใช้เกณฑ์ราคา และหนังสือสำนักงานปลัดกระทรวงสาธารณสุข ด่วนที่สุด ที่ สธ 0217/ว3001 ลงวันที่ 16 ตุลาคม 2560',
};

/* ---------- helpers ---------- */
const TH_DIGITS = '๐๑๒๓๔๕๖๗๘๙';
const th = (v: unknown) => String(v ?? '').replace(/[0-9]/g, (d) => TH_DIGITS[Number(d)]);
const round3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000; // ราคา/ยอดเงินเก็บทศนิยมได้ 3 ตำแหน่ง
const money = (v: unknown) => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
const m2 = (v: unknown) => th(money(v));
const TH_MONTHS = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
const toDate = (v: string) => new Date(v.slice(0, 10) + 'T00:00:00');
const thDate = (v?: string | null) => {
  if (!v) return '....................';
  const d = toDate(v);
  return th(`${d.getDate()} ${TH_MONTHS[d.getMonth()]} ${d.getFullYear() + 543}`);
};
const addDays = (v: string, days: number) => {
  const d = toDate(v); d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const fiscalYearBE = (v: string) => { const d = toDate(v); return d.getFullYear() + 543 + (d.getMonth() >= 9 ? 1 : 0); };

function bahtText(amount: number): string {
  const nums = ['ศูนย์','หนึ่ง','สอง','สาม','สี่','ห้า','หก','เจ็ด','แปด','เก้า'];
  const units = ['','สิบ','ร้อย','พัน','หมื่น','แสน'];
  const read = (s: string, higher = false): string => {
    if (s.length > 6) return read(s.slice(0, -6)) + 'ล้าน' + read(s.slice(-6), /[1-9]/.test(s.slice(0, -6)));
    let out = ''; let seen = higher;
    for (let i = 0; i < s.length; i++) {
      const d = Number(s[i]); const pos = s.length - i - 1;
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
  const baht = read(b); const satang = read(s);
  if (!baht && !satang) return 'ศูนย์บาทถ้วน';
  return (baht ? baht + 'บาท' : '') + (satang ? satang + 'สตางค์' : 'ถ้วน');
}

/* ---------- component ---------- */
export default function PurchaseBundlePrintV2({ row, lines, items, vendors, staff, onClose }: {
  row: Row; lines: Row[]; items: Row[]; vendors: Row[]; staff: Row[]; onClose: () => void;
}) {
  const [settings, setSettings] = useState<Settings>(() => {
    try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') }; }
    catch { return DEFAULT_SETTINGS; }
  });
  const [showSettings, setShowSettings] = useState(false);
  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); }, [settings]);
  useEffect(() => {
    document.body.classList.add('pb2-printing');
    return () => document.body.classList.remove('pb2-printing');
  }, []);

  const s = settings;
  const note = String(row.note ?? row.remarks ?? '');
  const rawDocNo = String(row.purchase_number || row.order_number || row.doc_no || row.id || '').trim();
  const initDate = String(row.ordered_on || row.order_date || new Date().toISOString()).slice(0, 10);
  let initFy = Number(row.fiscal_year) || fiscalYearBE(initDate);
  if (initFy < 2400) initFy += 543;
  // ป้องกันกรณี docNo มี "/2569" ติดมาอยู่แล้ว ไม่ให้ต่อ "/2570" ซ้ำเป็น 4906/2569/2570
  const hasSlashYear = /\/\d{4}$/.test(rawDocNo);
  const fullOrderNo = hasSlashYear ? rawDocNo : `${rawDocNo}/${initFy}`;
  const initDays = Number(note.match(/ระยะเวลาส่งมอบ:\s*(\d+)/)?.[1] ?? 60);

  const [docDate, setDocDate] = useState(initDate);
  const [docRef, setDocRef] = useState(`${s.refPrefix}/${fullOrderNo}`);
  const [orderNo, setOrderNo] = useState(fullOrderNo);
  const [deliveryDays, setDeliveryDays] = useState(initDays);
  const [dueDate, setDueDate] = useState(
    note.match(/กำหนดส่งมอบ:\s*(\d{4}-\d{2}-\d{2})/)?.[1] ?? addDays(initDate, initDays),
  );

  const vendor = vendors.find((v) => String(v.id) === String(row.vendor_id)) ?? {};
  const vendorName = vendor.name ?? row.vendor_name ?? '..................';

  const docLines = useMemo(() => lines
    .filter((l) => String(l.purchase_order_id) === String(row.id))
    .map((l) => {
      const item = items.find((x) => String(x.id) === String(l.item_id));
      const qty = Number(l.pack_qty ?? l.quantity ?? 0);
      const price = Number(l.unit_price ?? 0);
      const unit = String(l.unit ?? l.pack_unit ?? item?.pack_unit ?? item?.unit ?? item?.unit_name ?? 'หน่วย');
      const lastPrice = l.last_price ? m2(l.last_price) : '-';
      return { name: th(item?.name ?? String(l.item_id)), qty, unit, price, amount: round3(qty * price), lastPrice };
    }), [lines, items, row.id]);

  const total = round3(docLines.reduce((sum, l) => sum + l.amount, 0));
  const subtotal = round3((total * 100) / 107);
  const vat = round3(total - subtotal);
  const n = th(docLines.length);
  const totalText = `${m2(total)} บาท (${bahtText(total)})`;
  const itemNames = docLines.map((l) => l.name).join(', ');
  const lineText = (l: (typeof docLines)[number]) => `${l.name} จำนวน ${th(l.qty)} ${l.unit} ราคาต่อหน่วย ${m2(l.price)} บาท`;
  const itemsText = docLines.map(lineText).join(', ');
  const project = `ซื้อ${s.category} ${itemNames} โดยวิธีเฉพาะเจาะจง`;
  const inspectorLine = `${s.inspector.name} ตำแหน่ง ${s.inspector.position}`;

  const handlePrint = () => {
    const old = document.title;
    const cleanNo = rawDocNo.replace(/[^a-zA-Z0-9_-]/g, '_');
    document.title = `PURCHASE_${cleanNo}_${docDate.replace(/-/g, '')}`;
    const restore = () => { document.title = old; };
    window.addEventListener('afterprint', restore, { once: true });
    window.print();
    setTimeout(restore, 4000);
  };

  /* ---------- reusable blocks ---------- */
  const memoHead = (subject: string) => (
    <>
      <div className="memo-top"><img className="garuda" src={GARUDA_DATA_URI} alt=""/><div className="memo-title">บันทึกข้อความ</div></div>
      <div className="hl"><b>ส่วนราชการ</b><span className="fill">{s.orgName} อำเภอ{s.district} จังหวัด{s.province} โทร.{th(s.phone)}</span></div>
      <div className="hl two">
        <div className="a"><b>ที่</b><span className="fill">{th(docRef)}</span></div>
        <div className="b2"><b>วันที่</b><span className="fill">{thDate(docDate)}</span></div>
      </div>
      <div className="hl"><b>เรื่อง</b><span className="fill">{subject}</span></div>
      <div className="hl to"><b>เรียน</b><span>{s.governor}</span></div>
    </>
  );
  const sig = (p: Person, role = '', right = false) => (
    <div className={`sig${right ? ' r' : ''}`}>
      <div>({p.name})</div>
      {p.position && <div>ตำแหน่ง {p.position}</div>}
      {role && <div>{role}</div>}
    </div>
  );
  const sigDirector = (right = false) => (
    <div className={`sig${right ? ' r' : ''}`}>
      <div>({s.director.name})</div>
      <div className="nw">{s.director.position} ปฏิบัติราชการแทน</div>
      <div className="nw">{s.governor}</div>
    </div>
  );
  const approve = (left: string[], right: string[]) => (
    <div className="appr">
      <div>เรียน {s.governor}{left.map((l, i) => <div key={i} className="ind2">{l}</div>)}<div>&nbsp;</div>{sig(s.headOfficer, 'หัวหน้าเจ้าหน้าที่')}</div>
      <div><div>&nbsp;</div>{right.map((l, i) => <div key={i} className="ind2">{l}</div>)}{sigDirector()}</div>
    </div>
  );

  /* ---------- settings panel ---------- */
  const setS = (k: keyof Settings) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setSettings((p) => ({ ...p, [k]: e.target.value }));
  const personField = (label: string, k: PersonKey) => (
    <label>
      <span>{label}</span>
      <input list="pb2-staff" value={s[k].name} placeholder="ชื่อ-สกุล" onChange={(e) => {
        const name = e.target.value;
        const st = staff.find((x) => x.full_name === name);
        setSettings((p) => ({ ...p, [k]: { name, position: st?.position ?? p[k].position } }));
      }}/>
      <input value={s[k].position} placeholder="ตำแหน่ง" onChange={(e) => {
        const position = e.target.value;
        setSettings((p) => ({ ...p, [k]: { ...p[k], position } }));
      }}/>
    </label>
  );

  const condList = [
    `กำหนดส่งมอบภายใน ${th(deliveryDays)} วัน นับถัดจากวันที่ผู้ขายได้รับใบสั่งซื้อ`,
    `ครบกำหนดส่งมอบวันที่ ${thDate(dueDate)}`,
    `สถานที่ส่งมอบ ${th(s.deliveryPlace)}`,
    `ระยะเวลารับประกัน ${th(s.warranty)}`,
    'สงวนสิทธิ์ค่าปรับกรณีส่งมอบเกินกำหนด โดยคิดค่าปรับเป็นรายวันในอัตราร้อยละ ๐.๒ ของราคาสิ่งของที่ยังไม่ได้รับมอบ แต่จะต้องไม่ต่ำกว่าวันละ ๑๐๐.๐๐ บาท',
    'ส่วนราชการสงวนสิทธิ์ที่จะไม่รับมอบ ถ้าปรากฏว่าสินค้านั้นมีลักษณะไม่ตรงตามรายการที่ระบุไว้ในใบสั่งซื้อ',
    'กรณีจ้างงาน ผู้รับจ้างจะต้องไม่เอางานทั้งหมดหรือบางส่วนแห่งสัญญานี้ไปจ้างช่วงอีกทอดหนึ่ง เว้นแต่การจ้างช่วงงานแต่บางส่วนที่ได้รับอนุญาตเป็นหนังสือจากผู้ว่าจ้างแล้ว การที่ผู้ว่าจ้างได้อนุญาตให้จ้างช่วงงานแต่บางส่วนดังกล่าวนั้น ไม่เป็นเหตุให้ผู้รับจ้างหลุดพ้นจากความรับผิดหรือพันธะหน้าที่ตามสัญญานี้ และผู้รับจ้างจะยังคงต้องรับผิดในความประมาทเลินเล่อของผู้รับจ้างช่วง หรือของตัวแทนหรือลูกจ้างของผู้รับจ้างช่วงนั้นทุกประการ กรณีผู้รับจ้างไปจ้างช่วงงานแต่บางส่วนโดยฝ่าฝืนความในวรรคหนึ่ง ผู้รับจ้างต้องชำระค่าปรับให้แก่ผู้ว่าจ้างเป็นจำนวนเงิน ในอัตราร้อยละ ๑๐ ของวงเงินของงานที่จ้างช่วงตามสัญญา ทั้งนี้ไม่ตัดสิทธิผู้ว่าจ้างในการบอกเลิกสัญญา',
    'การประเมินผลการปฏิบัติงานของผู้ประกอบการ หน่วยงานของรัฐสามารถนำผลการปฏิบัติงานแล้วเสร็จตามสัญญาหรือข้อตกลงของคู่สัญญาเพื่อนำมาประเมินผลการปฏิบัติงานของผู้ประกอบการ',
  ];

  /* หน้า 4 รายงานขอซื้อ — small=true คือหน้าที่ทำเพิ่ม (ตารางฟอนต์เล็กลง) */
  const reportPage = (small: boolean) => (
        <section className={`page page-compact${small ? ' page-fit' : ''}`}>
          {memoHead(`ขออนุมัติจัดซื้อ ${s.category} โดยวิธีเฉพาะเจาะจง`)}
          <p className="body">ด้วย {s.orgName} อำเภอ{s.district} จังหวัด{s.province} มีความประสงค์จะซื้อ{s.category} จำนวน {n} รายการ โดยวิธีเฉพาะเจาะจง จึงขอรายงานขอซื้อตามระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.๒๕๖๐ ข้อ ๒๒ ซึ่งมีรายละเอียด ดังต่อไปนี้</p>
          <p>๑. เหตุผลความจำเป็นที่ต้องซื้อ {th(s.purpose)}</p>
          <p>๒. รายละเอียดคุณลักษณะเฉพาะของพัสดุที่จะซื้อ/จ้าง และ ๓) ราคากลางของพัสดุที่จะซื้อหรือจ้าง เนื่องจากไม่มีราคาที่ได้มาจากการคำนวณตามหลักเกณฑ์ที่คณะกรรมการราคากลางกำหนด และไม่มีราคาที่ได้มาจากฐานข้อมูลอ้างอิงพัสดุที่กรมบัญชีกลางจัดทำและไม่มีราคามาตรฐานที่สำนักงบประมาณหรือหน่วยกลางอื่นกำหนด จึงใช้ราคาจากการสืบราคาจากท้องตลาด</p>

          <table className={`tb tb-official${small ? ' tb-small' : ''}`}>
            <colgroup>
              <col style={{ width: '6%' }} />
              <col style={{ width: '38%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '10%' }} />
            </colgroup>
            <thead>
              <tr>
                <th rowSpan={2}>ลำดับ</th>
                <th rowSpan={2}>รายการ</th>
                <th colSpan={3}>ความต้องการจัดหาครั้งนี้</th>
                <th rowSpan={2}>ราคา<br/>กลาง</th>
                <th rowSpan={2}>ราคาซื้อ<br/>หลังสุด</th>
              </tr>
              <tr>
                <th>จำนวนหน่วย</th>
                <th>ราคาต่อหน่วย</th>
                <th>ราคารวม</th>
              </tr>
            </thead>
            <tbody>
              {docLines.map((l, i) => (
                <tr key={i}>
                  <td className="ctr">{th(i + 1)}</td>
                  <td>{l.name}</td>
                  <td className="ctr">{th(l.qty)} {l.unit}</td>
                  <td className="num">{m2(l.price)}</td>
                  <td className="num">{m2(l.amount)}</td>
                  <td className="num">{m2(l.amount)}</td>
                  <td className="ctr">{l.lastPrice}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <p className="body">รวม {n} รายการ จำนวน {totalText}</p>
          <p>๔. วงเงินที่จะซื้อ/จ้าง จะซื้อในวงเงิน {totalText} ซึ่งเป็นราคารวมภาษีมูลค่าเพิ่ม ๗% ไว้ด้วยแล้ว โดยเบิกจ่ายจากเงินนอกงบประมาณจาก{s.budgetSource}</p>
          <p>๕. กำหนดเวลาที่ต้องการใช้พัสดุใช้งาน {thDate(dueDate)} กำหนดเวลาการส่งมอบภายใน {th(deliveryDays)} วัน นับถัดจากวันรับใบสั่งซื้อ/จ้าง<br/>สถานที่ส่งมอบ ณ {th(s.deliveryPlace)}</p>
          <p>๖. วิธีที่จะซื้อ และเหตุผลที่ต้องซื้อ <span className="auth-txt">{th(s.authorityText)}</span></p>
          <p>๗. หลักเกณฑ์การพิจารณาคัดเลือกข้อเสนอ การพิจารณาคัดเลือกข้อเสนอโดยใช้เกณฑ์ราคา</p>
          <p>๘. การขออนุมัติแต่งตั้งคณะกรรมการต่าง ๆ ขอแต่งตั้งรายชื่อดังต่อไปนี้เป็นผู้ตรวจรับพัสดุ ดังนี้</p>
          <p className="ind">- {inspectorLine} ผู้ตรวจรับพัสดุ</p>

          <table className={`tb tb-budget${small ? ' tb-small' : ''}`}>
            <colgroup>
              <col style={{ width: '19%' }} />
              <col style={{ width: '20%' }} />
              <col style={{ width: '21%' }} />
              <col style={{ width: '23%' }} />
              <col style={{ width: '17%' }} />
            </colgroup>
            <thead>
              <tr>
                <th>รหัสแผนงาน/โครงการ</th>
                <th>ยอดเงินที่ได้รับจัดสรร</th>
                <th>ยอดเงินที่จัดซื้อ/จ้าง แล้ว</th>
                <th>ยอดเงินที่ขอจัดซื้อ/จ้าง ครั้งนี้</th>
                <th>ยอดเงินคงเหลือ</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="ctr">-</td>
                <td className="ctr">-</td>
                <td className="ctr">-</td>
                <td className="ctr">-</td>
                <td className="ctr">-</td>
              </tr>
            </tbody>
          </table>

          <p className="body">จึงเรียนมาเพื่อโปรดพิจารณา หากเห็นชอบขอได้โปรด ๑. อนุมัติให้ดำเนินการ ตามรายละเอียดในรายงานขอซื้อดังกล่าวข้างต้น ๒. ลงนามในคำสั่งแต่งตั้งผู้ตรวจรับพัสดุ</p>
          {sig(s.officer, 'เจ้าหน้าที่', true)}
          {approve(
            ['- ตรวจสอบแล้วเห็นว่าพัสดุมีคุณลักษณะและราคาเหมาะสม', '- เห็นควรลงนามให้ความเห็นชอบ และอนุมัติการแต่งตั้งคณะกรรมการฯ'],
            [`คำสั่ง ${s.governor}`, '- เห็นชอบ/อนุมัติ'],
          )}
        </section>
  );

  return createPortal(
    <div className="pb2-root">
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap"/>
      <style>{CSS}</style>
      <div className="pb2-toolbar">
        <b>พิมพ์ใบจัดซื้อ Ver2 (ชุดเอกสาร 9 หน้า · ปรับฟอนต์และตารางมาตรฐานราชการ) — {th(rawDocNo)}</b>
        <span className="sp"/>
        <button onClick={() => setShowSettings((v) => !v)}><Settings2 size={14}/>ตั้งค่าเอกสาร</button>
        <button className="primary" onClick={handlePrint}><Printer size={14}/>พิมพ์ / PDF</button>
        <button onClick={onClose}><X size={14}/>ปิด</button>
      </div>

      {showSettings && (
        <div className="pb2-settings">
          <datalist id="pb2-staff">{staff.map((x) => <option key={x.id} value={x.full_name}/>)}</datalist>
          <label><span>เลขที่หนังสือ / ใบสั่งซื้อ</span><input value={docRef} onChange={(e) => setDocRef(e.target.value)}/></label>
          <label><span>เลขที่คำสั่ง / ประกาศ</span><input value={orderNo} onChange={(e) => setOrderNo(e.target.value)}/></label>
          <label><span>วันที่เอกสาร</span><input type="date" value={docDate} onChange={(e) => { setDocDate(e.target.value); setDueDate(addDays(e.target.value, deliveryDays)); }}/></label>
          <label><span>ระยะเวลาส่งมอบ (วัน)</span><input type="number" value={deliveryDays} onChange={(e) => { const d = Number(e.target.value) || 0; setDeliveryDays(d); setDueDate(addDays(docDate, d)); }}/></label>
          <label><span>วันครบกำหนดส่งมอบ</span><input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)}/></label>
          <label><span>ระยะเวลารับประกัน</span><input value={s.warranty} onChange={setS('warranty')}/></label>
          <label><span>ส่วนราชการ</span><input value={s.orgName} onChange={setS('orgName')}/></label>
          <label><span>คำนำหน้าเลขหนังสือ</span><input value={s.refPrefix} onChange={setS('refPrefix')}/></label>
          <label><span>อำเภอ</span><input value={s.district} onChange={setS('district')}/></label>
          <label><span>จังหวัด</span><input value={s.province} onChange={setS('province')}/></label>
          <label><span>โทรศัพท์</span><input value={s.phone} onChange={setS('phone')}/></label>
          <label><span>เรียน (ผู้มีอำนาจ)</span><input value={s.governor} onChange={setS('governor')}/></label>
          <label><span>ประเภทพัสดุ</span><input value={s.category} onChange={setS('category')}/></label>
          <label><span>แหล่งเงิน</span><input value={s.budgetSource} onChange={setS('budgetSource')}/></label>
          <label className="full"><span>ที่อยู่ส่วนราชการ</span><input value={s.orgAddress} onChange={setS('orgAddress')}/></label>
          <label className="full"><span>สถานที่ส่งมอบ</span><input value={s.deliveryPlace} onChange={setS('deliveryPlace')}/></label>
          <label className="full"><span>เหตุผลความจำเป็น</span><input value={s.purpose} onChange={setS('purpose')}/></label>
          {personField('เจ้าหน้าที่', 'officer')}
          {personField('หัวหน้าเจ้าหน้าที่ (ผู้สั่งซื้อ)', 'headOfficer')}
          {personField('ผู้อำนวยการ', 'director')}
          {personField('ผู้กำหนดคุณลักษณะ/ราคากลาง', 'specifier')}
          {personField('ผู้ตรวจรับพัสดุ', 'inspector')}
          <label className="full"><span>วิธีที่จะซื้อและเหตุผล (ข้อ 6)</span><textarea rows={4} value={s.authorityText} onChange={setS('authorityText')}/></label>
          <div className="full"><button onClick={() => setSettings(DEFAULT_SETTINGS)}>คืนค่าเริ่มต้น</button></div>
        </div>
      )}

      <div className="pb2-doc">
        {/* ===== หน้า 1 ขออนุมัติแต่งตั้งผู้กำหนดรายละเอียด ===== */}
        <section className="page">
          {memoHead('ขออนุมัติแต่งตั้งผู้กำหนดรายละเอียดคุณลักษณะเฉพาะและราคากลาง')}
          <p className="body">ด้วย{s.orgName} จะดำเนินการซื้อ{s.category} จำนวน {n} รายการ คือ {itemsText} ในวงเงิน {totalText} ด้วย{s.budgetSource}</p>
          <p className="body">ดังนั้น เพื่อให้การกำหนดรายละเอียดคุณลักษณะเฉพาะพัสดุและราคากลางดังกล่าว เป็นไปตามระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.๒๕๖๐ ข้อ ๒๑ และกำหนดราคากลางที่คำนวณได้ตามวิธีการตามมาตรา ๔ แห่งพระราชบัญญัติการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.๒๕๖๐ จึงขอแต่งตั้งเจ้าหน้าที่เพื่อจัดทำรายละเอียดคุณลักษณะเฉพาะพัสดุและราคากลางเพื่อใช้สำหรับการดำเนินการซื้อดังกล่าว คือ</p>
          <p className="ind">- {s.specifier.name} ตำแหน่ง {s.specifier.position} โดยให้มีหน้าที่จัดทำรายละเอียดคุณลักษณะเฉพาะพัสดุและราคากลางของการซื้อ{s.category} และกำหนดหลักเกณฑ์การพิจารณาคัดเลือกข้อเสนอ โดยให้มีรายละเอียดเป็นไปตามกฎหมาย ระเบียบ และคำสั่งที่เกี่ยวข้อง</p>
          <p className="body">จึงเรียนมาเพื่อโปรดพิจารณาอนุมัติ</p>
          {sig(s.officer, 'เจ้าหน้าที่', true)}
          {approve(['- เพื่อโปรดพิจารณาอนุมัติ'], ['- อนุมัติ'])}
        </section>

        {/* ===== หน้า 2 การกำหนดรายละเอียดคุณลักษณะเฉพาะ ===== */}
        <section className="page">
          <h1 className="t">การกำหนดรายละเอียดคุณลักษณะเฉพาะพัสดุ</h1>
          <p><b>ข้อมูลเกี่ยวกับโครงการ</b></p>
          <p>ชื่อโครงการ : งานซื้อ{s.category}</p>
          <p>เงินงบประมาณโครงการ {totalText}</p>
          <p>ราคากลาง {totalText}</p>
          <table className="tb tb-official">
            <colgroup>
              <col style={{ width: '6%' }} />
              <col style={{ width: '36%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '16%' }} />
              <col style={{ width: '15%' }} />
              <col style={{ width: '15%' }} />
            </colgroup>
            <thead><tr>
              <th>ที่</th>
              <th>รายการพัสดุที่จะขอซื้อ</th>
              <th>จำนวน<br/>(หน่วย)</th>
              <th>ราคามาตรฐาน<br/>หรือราคากลาง<br/>ต่อหน่วย<br/>(บาท)</th>
              <th>วงเงินรวมราคา<br/>กลาง<br/>(บาท)</th>
              <th>จำนวนเงินที่ขอ<br/>ซื้อ/จ้าง ครั้งนี้<br/>(บาท)</th>
            </tr></thead>
            <tbody>
              {docLines.map((l, i) => (
                <tr key={i}>
                  <td className="ctr">{th(i + 1)}</td>
                  <td>{l.name}</td>
                  <td className="ctr">{th(l.qty)} {l.unit}</td>
                  <td className="num">{m2(l.price)}</td>
                  <td className="num">{m2(l.amount)}</td>
                  <td className="num">{m2(l.amount)}</td>
                </tr>
              ))}
              <tr className="sum-row">
                <td colSpan={5} className="rt b">รวมเป็นเงินทั้งสิ้น ({bahtText(total)})</td>
                <td className="num b">{m2(total)}</td>
              </tr>
            </tbody>
          </table>
          <p style={{ marginTop: '.4cm' }}>กำหนดส่งมอบ ภายใน {th(deliveryDays)} วัน</p>
          <p>เกณฑ์พิจารณาคัดเลือกข้อเสนอ ( / ) เกณฑ์ราคา ( &nbsp; ) เกณฑ์ราคาประกอบเกณฑ์อื่น</p>
          <div className="sig r"><div>……………………………... ผู้กำหนด</div><div>({s.specifier.name})</div><div>{s.specifier.position}</div></div>
        </section>

        {/* ===== หน้า 3 ขอความเห็นชอบ ===== */}
        <section className="page">
          {memoHead('ขอความเห็นชอบการกำหนดคุณลักษณะเฉพาะพัสดุและราคากลาง')}
          <p className="body">ตามบันทึกที่ {th(docRef)} ลงวันที่ {thDate(docDate)} แต่งตั้งบุคคลกำหนดรายละเอียดคุณลักษณะเฉพาะพัสดุและราคากลาง ซื้อ{s.category} จำนวน {n} รายการนั้น</p>
          <p className="body">บัดนี้ {s.specifier.name} ได้ดำเนินการกำหนดรายละเอียดคุณลักษณะเฉพาะพัสดุดังกล่าว ตามกฎหมาย ระเบียบ และคำสั่งที่เกี่ยวข้อง และกำหนดหลักเกณฑ์การพิจารณาคัดเลือกข้อเสนอ โดยกำหนดใช้เกณฑ์ราคา และราคากลาง {totalText} โดยสืบราคาจากท้องตลาดตามรายละเอียดที่แนบ</p>
          <p className="body">จึงเรียนมาเพื่อโปรดพิจารณาเห็นชอบ</p>
          <div className="sig r"><div>(ลงชื่อ)..............................................ผู้กำหนด</div><div>({s.specifier.name})</div><div>ตำแหน่ง {s.specifier.position}</div></div>
          {approve(['- เห็นควรให้ความเห็นชอบ'], ['- อนุมัติ'])}
        </section>

        {/* ===== หน้า 4 รายงานขอซื้อ ===== */}
        {/* ===== หน้า 4 รายงานขอซื้อ ===== */}
        {reportPage(false)}

        {/* ===== หน้า 4 (ทำเพิ่ม) รายงานขอซื้อ — ตารางฟอนต์เล็กลง ===== */}
        {reportPage(true)}

        {/* ===== หน้า 6 คำสั่งแต่งตั้งผู้ตรวจรับ ===== */}
        <section className="page">
          <img className="garuda-c" src={GARUDA_DATA_URI} alt=""/>
          <div className="ctr b">คำสั่ง จังหวัด{s.province}</div>
          <div className="ctr">ที่ {th(orderNo)}</div>
          <div className="ctr">เรื่อง แต่งตั้ง ผู้ตรวจรับพัสดุ สำหรับการ{project}</div>
          <p className="body" style={{ marginTop: '.5cm' }}>ด้วยจังหวัด{s.province}โดย{s.orgName}จะดำเนินการจัดซื้อ{s.category} จำนวน {n} รายการ ดังนี้ {itemsText} และเพื่อให้การดำเนินการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐเป็นไปตามพระราชบัญญัติการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ. ๒๕๖๐ ระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.๒๕๖๐ ข้อ ๒๕(๕) และข้อ ๑๗๕ จึงขอแต่งตั้งรายชื่อต่อไปนี้เป็นเจ้าหน้าที่ตรวจรับพัสดุ ดังนี้</p>
          <p className="ind">{inspectorLine} ผู้ตรวจรับพัสดุ</p>
          <p className="ind"><b>อำนาจหน้าที่</b></p>
          <p className="body">ให้เจ้าหน้าที่มีอำนาจหน้าที่ตามที่กำหนดไว้ตามระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.๒๕๖๐ ข้อ ๑๗๕ และรายงานผลให้ทราบโดยเร็ว กรณีไม่สามารถดำเนินการได้ภายในกำหนดระยะเวลาดังกล่าว ให้รายงานผลต่อหัวหน้าหน่วยงานของรัฐให้ทราบและพิจารณาสั่งการต่อไป</p>
          <p className="ind" style={{ marginTop: '.6cm' }}>สั่ง ณ วันที่ {thDate(docDate)}</p>
          {sigDirector(true)}
        </section>

        {/* ===== หน้า 7 ประกาศผู้ชนะ ===== */}
        <section className="page">
          <img className="garuda-c" src={GARUDA_DATA_URI} alt=""/>
          <div className="ctr b">ประกาศ จังหวัด{s.province}</div>
          <div className="ctr">ที่ {th(orderNo)}</div>
          <div className="ctr">เรื่อง ประกาศผู้ชนะการเสนอราคา {project}</div>
          <p className="body" style={{ marginTop: '.5cm' }}>ตามที่ {s.orgName} ได้มีโครงการ {project} นั้น</p>
          <p className="body">{itemsText} ผู้ได้รับการคัดเลือก ได้แก่ {vendorName} โดยเสนอราคา เป็นเงินทั้งสิ้น {totalText} รวมภาษีมูลค่าเพิ่มและภาษีอื่น ค่าขนส่ง ค่าจดทะเบียน และค่าใช้จ่ายอื่นๆ ทั้งปวง</p>
          <p className="ind" style={{ marginTop: '.6cm' }}>ประกาศ ณ วันที่ {thDate(docDate)}</p>
          {sigDirector(true)}
        </section>

        {/* ===== หน้า 8 รายงานผลการพิจารณา ===== */}
        <section className="page">
          {memoHead('รายงานผลการพิจารณาและขออนุมัติสั่งซื้อสั่งจ้าง')}
          <p className="body">ขอรายงานผลการพิจารณา{project} ดังนี้</p>
          <table className="tb tb-consider">
            <colgroup>
              <col style={{ width: '46%' }} />
              <col style={{ width: '24%' }} />
              <col style={{ width: '14%' }} />
              <col style={{ width: '16%' }} />
            </colgroup>
            <thead><tr>
              <th>รายการพิจารณา</th>
              <th>รายชื่อผู้ยื่นข้อเสนอ</th>
              <th>ราคาที่เสนอ*</th>
              <th>ราคาที่ตกลงซื้อหรือ<br/>จ้าง*</th>
            </tr></thead>
            <tbody>
              <tr>
                <td className="consider-list">{itemNames} จำนวน {th(1)} ครั้ง</td>
                <td>{vendorName}</td>
                <td className="num">{m2(total)}</td>
                <td className="num">{m2(total)}</td>
              </tr>
              <tr><td colSpan={3} className="rt b">รวม</td><td className="num b">{m2(total)}</td></tr>
            </tbody>
          </table>
          <div className="small">* ราคาที่เสนอ และราคาที่ตกลงซื้อหรือจ้าง เป็นราคารวมภาษีมูลค่าเพิ่มและภาษีอื่น ค่าขนส่ง ค่าจดทะเบียน และค่าใช้จ่ายอื่นๆ ทั้งปวง</div>
          <p className="body">โดยเกณฑ์การพิจารณาผลการยื่นข้อเสนอครั้งนี้ จะพิจารณาตัดสินโดยใช้หลักเกณฑ์ราคา {s.orgName}พิจารณาแล้ว เห็นสมควรจัดซื้อจากผู้เสนอราคาดังกล่าว</p>
          <p className="body">จึงเรียนมาเพื่อโปรดพิจารณา หากเห็นชอบขอได้โปรดอนุมัติให้สั่งซื้อสั่งจ้างจากผู้เสนอราคาดังกล่าว</p>
          {sig(s.officer, 'เจ้าหน้าที่', true)}
          {approve(['- เห็นควรเห็นชอบและโปรดอนุมัติ', `สั่งซื้อ/จ้างจาก ${vendorName}`], [`คำสั่ง ${s.governor}`, '- เห็นชอบ/อนุมัติ'])}
        </section>

        {/* ===== หน้า 9 ใบสั่งซื้อ ===== */}
        <section className="page page-po">
          <h1 className="t">ใบสั่งซื้อ</h1>
          <div className="po-head">
            <div>
              <div><b>ผู้ขาย</b> {vendorName}</div>
              <div><b>ที่อยู่</b> {th(vendor.address ?? '')}</div>
              <div><b>โทรศัพท์</b> {th(vendor.phone ?? vendor.contact_phone ?? vendor.company_phone ?? '')}</div>
              <div><b>เลขประจำตัวผู้เสียภาษี</b> {th(vendor.tax_id ?? '')}</div>
            </div>
            <div>
              <div><b>ใบสั่งซื้อเลขที่</b> {th(docRef)}</div>
              <div><b>วันที่</b> {thDate(docDate)}</div>
              <div><b>ส่วนราชการ</b> {s.orgName}</div>
              <div><b>ที่อยู่</b> {th(s.orgAddress)}</div>
            </div>
          </div>
          <p className="body" style={{ marginBottom: '.2cm' }}>ตามที่ {vendorName} ได้เสนอราคาไว้ต่อ {s.orgName} ซึ่งได้รับราคาและตกลงซื้อ ตามรายการดังต่อไปนี้</p>
          <table className="tb tb-po">
            <colgroup>
              <col style={{ width: '7%' }} />
              <col style={{ width: '46%' }} />
              <col style={{ width: '9%' }} />
              <col style={{ width: '9%' }} />
              <col style={{ width: '14%' }} />
              <col style={{ width: '15%' }} />
            </colgroup>
            <thead>
              <tr>
                <th rowSpan={2}>ลำดับ</th>
                <th rowSpan={2}>รายการ</th>
                <th colSpan={4}>จำนวนที่ต้องการจัดหา</th>
              </tr>
              <tr>
                <th>จำนวน</th>
                <th>หน่วย</th>
                <th>ราคาต่อหน่วย</th>
                <th>ราคารวม</th>
              </tr>
            </thead>
            <tbody>
              {docLines.map((l, i) => (
                <tr key={i} className="po-item">
                  <td className="ctr">{th(i + 1)}</td>
                  <td>{l.name}</td>
                  <td className="ctr">{th(l.qty)}</td>
                  <td className="ctr">{l.unit}</td>
                  <td className="num">{m2(l.price)}</td>
                  <td className="num">{m2(l.amount)}</td>
                </tr>
              ))}
              <tr className="po-sum"><td colSpan={5} className="rt">รวมราคาสินค้า</td><td className="num">{m2(subtotal)}</td></tr>
              <tr className="po-sum"><td colSpan={5} className="rt">ภาษีมูลค่าเพิ่ม ๗%</td><td className="num">{m2(vat)}</td></tr>
              <tr className="po-sum"><td colSpan={5} className="rt b">รวมเป็นเงินทั้งสิ้น ({bahtText(total)})</td><td className="num b">{m2(total)}</td></tr>
            </tbody>
          </table>
          <p style={{ fontSize: '12pt', marginTop: '.2cm' }}><b>การซื้อ อยู่ภายใต้เงื่อนไขต่อไปนี้</b></p>
          {condList.map((c, i) => <div key={i} className="cond">{th(i + 1)}. {c}</div>)}
          <p className="small" style={{ marginTop: '.15cm' }}><b>หมายเหตุ :</b> ๑. บริษัท, ห้างร้าน ต้องส่งใบสั่งซื้อมาพร้อมกับใบส่งของทุกครั้ง หากไม่ส่งมา รพ. ไม่รับผิดชอบของที่สั่ง &nbsp; ๒. การติดอากรแสตมป์ให้เป็นไปตามประมวลกฎหมายรัษฎากร ({project})</p>
          <div className="two-sig">
            <div className="ctr">ลงชื่อ………………………ผู้สั่งซื้อ<br/>({s.headOfficer.name})<br/>ตำแหน่ง {s.headOfficer.position}<br/>วันที่ {thDate(docDate)}</div>
            <div className="ctr">ลงชื่อ………………………ผู้รับใบสั่งซื้อ<br/>(.........................................)<br/>วันที่ {thDate(docDate)}</div>
          </div>
        </section>
      </div>
    </div>,
    document.body,
  );
}

/* ---------- CSS ---------- */
const CSS = `
.pb2-root{position:fixed;inset:0;z-index:1000;background:#e5e7eb;overflow:auto}
.pb2-toolbar{position:sticky;top:0;z-index:2;display:flex;gap:8px;align-items:center;padding:10px 16px;background:#fff;border-bottom:1px solid #d1d5db;font-family:system-ui,sans-serif;font-size:14px}
.pb2-toolbar .sp{flex:1}
.pb2-toolbar button,.pb2-settings button{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;cursor:pointer;font-size:14px}
.pb2-toolbar .primary{background:#15803d;color:#fff;border-color:#15803d;font-weight:600}
.pb2-settings{max-width:210mm;margin:12px auto;background:#fff;border-radius:8px;padding:12px 16px;display:grid;grid-template-columns:repeat(2,1fr);gap:8px 16px;font-family:system-ui,sans-serif;font-size:13px}
.pb2-settings label{display:flex;flex-direction:column;gap:3px}
.pb2-settings input,.pb2-settings textarea{padding:4px 6px;border:1px solid #cbd5e1;border-radius:6px;font:inherit}
.pb2-settings .full{grid-column:1/-1}

.pb2-doc{font-family:'TH Sarabun New','THSarabunNew','Sarabun',sans-serif;font-size:14pt;line-height:1.35;color:#000;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.pb2-doc *{box-sizing:border-box}
.pb2-doc .page{width:210mm;min-height:296mm;margin:8mm auto;background:#fff;padding:10mm 12mm 10mm 14mm;box-shadow:0 1px 6px rgba(0,0,0,.25);break-after:page;page-break-after:always;-webkit-box-decoration-break:clone;box-decoration-break:clone}
.pb2-doc .page:last-child{break-after:auto;page-break-after:auto}
.pb2-doc .page.page-compact{font-size:12.5pt;line-height:1.28;padding-top:7mm;padding-bottom:7mm}
.pb2-doc .page.page-compact .sig{margin-top:.5cm}
.pb2-doc .page.page-compact .appr{margin-top:.2cm}
.pb2-doc .page.page-compact .auth-txt{font-size:11.5pt}
.pb2-doc .page.page-po{font-size:13pt;line-height:1.28}

.pb2-doc .b{font-weight:700}
.pb2-doc .memo-top{position:relative;height:2.2cm;margin-bottom:.2cm}
.pb2-doc .garuda{position:absolute;left:.1cm;top:0;height:2.05cm;width:auto;max-width:none}
.pb2-doc .memo-title{position:absolute;left:0;right:0;bottom:.08cm;text-align:center;font-size:16pt;font-weight:700;line-height:1.1}
.pb2-doc .garuda-c{display:block;margin:0 auto .2cm;height:2.8cm;width:auto;max-width:none}
.pb2-doc .hl{display:flex;align-items:baseline;gap:.25cm;margin-bottom:1px}
.pb2-doc .hl b{white-space:nowrap;font-weight:700}
.pb2-doc .fill{flex:1;border-bottom:1px solid #000;padding-left:.15cm}
.pb2-doc .hl.two>div{display:flex;align-items:baseline;gap:.25cm}
.pb2-doc .hl.two .a{flex:1.3}.pb2-doc .hl.two .b2{flex:1;margin-left:.5cm}
.pb2-doc .hl.to{margin-top:.12cm;margin-bottom:.15cm}
.pb2-doc p{margin:.12cm 0}
.pb2-doc p.body{text-indent:1.25cm}
.pb2-doc .ind{padding-left:1.25cm}
.pb2-doc .ind2{padding-left:.5cm}
.pb2-doc .ind3{padding-left:1.25cm;text-indent:-.4cm;margin-left:.4cm}
.pb2-doc .ctr{text-align:center}.pb2-doc .rt{text-align:right}.pb2-doc .num{text-align:right;white-space:nowrap}
.pb2-doc .sig{text-align:center;margin-top:.95cm;break-inside:avoid}
.pb2-doc .sig.r{width:9.5cm;margin-left:auto;margin-right:.2cm}
.pb2-doc .appr{display:flex;gap:.2cm;margin-top:.4cm;break-inside:avoid}
.pb2-doc .appr>div{flex:1;min-width:0}
.pb2-doc .nw{white-space:nowrap}

/* บังคับทุกตารางในเอกสารให้มีความกว้าง 100% พอดีขอบกระดาษ และล้าง padding สูงๆ จาก CSS กลาง */
.pb2-doc table.tb{
  width:100%!important;
  max-width:100%!important;
  min-width:0!important;
  table-layout:fixed!important;
  border-collapse:collapse!important;
  margin:.18cm 0!important;
  background:#fff!important;
}
.pb2-doc table.tb tr{
  height:auto!important;
}
.pb2-doc table.tb th,.pb2-doc table.tb td{
  border:1px solid #000!important;
  padding:2px 6px!important;
  height:auto!important;
  line-height:1.2!important;
  vertical-align:middle!important;
  background:transparent!important;
  color:#000!important;
  white-space:normal!important;
  word-break:break-word;
  overflow-wrap:anywhere;
}
.pb2-doc table.tb th{text-align:center!important;font-weight:700!important;line-height:1.2!important}
.pb2-doc table.tb td.num{white-space:nowrap!important;word-break:normal}

/* ตารางสไตล์ Tahoma 10pt/9pt ตาม PDF ต้นฉบับ (หน้า 2 และ หน้า 4) */
.pb2-doc table.tb.tb-official{font-family:'TH Sarabun New','Sarabun',sans-serif}
.pb2-doc table.tb.tb-official th{font-size:12pt!important;font-weight:700!important;padding:3px 4px!important}
.pb2-doc table.tb.tb-official td{font-size:12pt!important;line-height:1.25!important;padding:2.5px 5px!important}
.pb2-doc table.tb.tb-official tr.sum-row td{font-family:'TH Sarabun New','Sarabun',sans-serif;font-size:12pt!important;padding:3px 6px!important}

/* ตารางคุมงบประมาณ (หน้า 4) */
.pb2-doc table.tb.tb-budget th,.pb2-doc table.tb.tb-budget td{font-size:10.5pt!important;font-weight:400!important;padding:2px 4px!important}
.pb2-doc table.tb.tb-budget th{font-weight:700!important}

/* หน้า 4 ที่ทำเพิ่ม: ย่อทั้งหน้าให้พิมพ์ได้ใน 1 หน้า A4 (รวมบล็อกลงนามความเห็น) */
.pb2-doc .page.page-fit{font-size:12.5pt;line-height:1.15;padding:5mm 10mm 4mm 12mm;min-height:0!important;height:296mm!important}
.pb2-doc .page.page-fit .memo-top{height:1.7cm;margin-bottom:.1cm}
.pb2-doc .page.page-fit .garuda{height:1.6cm}
.pb2-doc .page.page-fit .memo-title{font-size:14pt}
.pb2-doc .page.page-fit p{margin:.05cm 0}
.pb2-doc .page.page-fit .hl.to{margin-top:.05cm;margin-bottom:.05cm}
.pb2-doc .page.page-fit .auth-txt{font-size:10pt;line-height:1.12}
.pb2-doc .page.page-fit .sig{margin-top:.35cm}
.pb2-doc .page.page-fit .appr{margin-top:.1cm}
.pb2-doc .page.page-fit table.tb{margin:.08cm 0!important}
.pb2-doc table.tb.tb-official.tb-small th{font-size:9.5pt!important;padding:1px 3px!important;line-height:1.1!important}
.pb2-doc table.tb.tb-official.tb-small td{font-size:9.5pt!important;line-height:1.1!important;padding:1px 4px!important}
.pb2-doc table.tb.tb-budget.tb-small th,.pb2-doc table.tb.tb-budget.tb-small td{font-size:8.5pt!important;padding:1px 3px!important;line-height:1.1!important}

/* ตารางรายงานผลการพิจารณา (หน้า 8) */
.pb2-doc table.tb.tb-consider th{font-size:12pt!important;padding:3px 5px!important}
.pb2-doc table.tb.tb-consider td{font-size:12pt!important;vertical-align:top!important;padding:4px 6px!important}
.pb2-doc table.tb.tb-consider td.consider-list{font-size:11.5pt!important;line-height:1.3!important}

/* ตารางใบสั่งซื้อ (หน้า 9) — บีบความสูงแถวให้กระชับพอดีตัวอักษรเหมือน PDF ราชการ */
.pb2-doc table.tb.tb-po th{font-size:12pt!important;padding:2px 5px!important;line-height:1.15!important}
.pb2-doc table.tb.tb-po tr.po-item td{font-family:'TH Sarabun New','Sarabun',sans-serif;font-size:13pt!important;padding:2px 6px!important;line-height:1.2!important}
.pb2-doc table.tb.tb-po tr.po-sum td{font-size:12pt!important;padding:1.5px 6px!important;line-height:1.15!important}

.pb2-doc .small{font-size:10.5pt;line-height:1.3}
.pb2-doc h1.t{font-size:14pt;font-weight:700;text-align:center;margin:.05cm 0 .3cm;line-height:1.2}
.pb2-doc .two-sig{display:flex;gap:.5cm;margin-top:.65cm;break-inside:avoid;font-size:12.5pt}
.pb2-doc .two-sig>div{flex:1}
.pb2-doc .cond{font-size:9.5pt;line-height:1.3;margin:.04cm 0;padding-left:.55cm;text-indent:-.55cm}
.pb2-doc .po-head{display:flex;gap:.6cm;margin-bottom:.2cm;font-size:13pt;line-height:1.3}
.pb2-doc .po-head>div{flex:1}
.pb2-doc .po-head div div{margin:0}

@media print{
  @page{size:A4;margin:0}
  html,body{margin:0!important;padding:0!important;background:#fff!important}
  body.pb2-printing>*:not(.pb2-root){display:none!important}
  .pb2-root{position:static;overflow:visible;background:#fff}
  .pb2-toolbar,.pb2-settings{display:none!important}
  .pb2-doc .page{margin:0;box-shadow:none}
}
`;