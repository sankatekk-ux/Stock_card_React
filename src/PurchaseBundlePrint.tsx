import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Printer, X } from 'lucide-react';
import { GARUDA_DATA_URI } from './garudaImage';

type Row = Record<string, any>;
type Kind = 'ซื้อ' | 'จ้าง';
type Vat = 'included' | 'excluded' | 'none';
type Signer = { name: string; pos: string };
type Signers = { officer: Signer; specifier: Signer; inspector: Signer; head: Signer; director: Signer };
type Settings = {
  kind: Kind; category: string; budgetSource: string; purpose: string; warranty: string;
  deliveryPlace: string; authorityText: string; vat: Vat; signers: Signers;
};

/* ───────────── ค่าคงที่ของหน่วยงาน (แก้ได้ที่นี่ที่เดียว) ───────────── */
const ORG = {
  name: 'โรงพยาบาลน้ำพอง',
  district: 'น้ำพอง',
  province: 'ขอนแก่น',
  place: 'อำเภอน้ำพอง จังหวัดขอนแก่น',
  tel: '๐๔๓๔๔๑๐๑๑',
  address: '๑๒๒/๒ ถ.มิตรภาพ ตำบลน้ำพอง อำเภอน้ำพอง จังหวัดขอนแก่น',
  govTitle: 'ผู้ว่าราชการจังหวัดขอนแก่น',
  docPrefix: 'ขก ๐๐๓๓.๓๖.๑',
};

const DEFAULT_SIGNERS: Signers = {
  officer: { name: 'นายสันติ์ เกตดี', pos: 'นักเทคนิคการแพทย์ชำนาญการ' },
  specifier: { name: 'นายสมพงษ์ บุษราคัม', pos: 'เจ้าพนักงานวิทยาศาสตร์การแพทย์ชำนาญงาน' },
  inspector: { name: 'นายสมพงษ์ บุษราคัม', pos: 'เจ้าพนักงานวิทยาศาสตร์การแพทย์ชำนาญงาน' },
  head: { name: 'นายกิตกานต์ ชมภูเพ็ชร', pos: 'นักวิชาการพัสดุชำนาญการ' },
  director: { name: 'นายอุรส สิงห์งาม', pos: 'ผู้อำนวยการโรงพยาบาลน้ำพอง' },
};
const DEFAULTS: Settings = {
  kind: 'ซื้อ',
  category: 'วัสดุวิทยาศาสตร์การแพทย์',
  budgetSource: 'เงินบำรุงโรงพยาบาลน้ำพอง',
  purpose: 'ใช้ตรวจวิเคราะห์ทางห้องปฏิบัติการและบริการคนไข้ของโรงพยาบาลน้ำพอง',
  warranty: '1 ปี',
  deliveryPlace: 'โรงพยาบาลน้ำพอง 122/2 ถ.มิตรภาพ',
  authorityText:
    'ดำเนินการซื้อโดยวิธีเฉพาะเจาะจงเนื่องจากวงเงินขอซื้อหรือขอจ้างครั้งนี้ไม่เกิน 500,000 บาท โรงพยาบาลน้ำพองจึงขออนุมัติขอซื้อหรือขอจ้างโดยวิธีเฉพาะเจาะจงตามนัยพระราชบัญญัติการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.2560 มาตรา 56(2)(ข) และระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.2560 ข้อ 24 ข้อ 28(3) และข้อ 39 กฎกระทรวงกำหนดวงเงินการจัดซื้อจัดจ้างพัสดุโดยวิธีเฉพาะเจาะจง วงเงินการจัดซื้อจัดจ้างที่ไม่ทำข้อตกลงเป็นหนังสือ และวงเงินการจัดซื้อจัดจ้างในการตรวจรับพัสดุ พ.ศ.2560 ข้อ 1 ข้อ 4 ข้อ 5 และตามคำสั่งจังหวัดขอนแก่นที่ 4871/2565 ลงวันที่ 25 ตุลาคม พ.ศ. 2565 (ผนวก ฉ)(แนบท้ายคำสั่งจังหวัดขอนแก่น) ผู้ว่าราชการจังหวัดขอนแก่นมอบอำนาจให้ผู้อำนวยการโรงพยาบาลชุมชนปฏิบัติราชการแทนในการจัดซื้อจัดจ้างและการบริหารพัสดุตามพระราชบัญญัติการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.2560 ด้วยเงินบำรุงของหน่วยบริการสาธารณสุข ภายในวงเงินไม่เกิน 20,000,000 บาท และการพิจารณาคัดเลือกข้อเสนอโดยใช้เกณฑ์ราคา และหนังสือสำนักงานปลัดกระทรวงสาธารณสุข ด่วนที่สุด ที่ สธ 0217/ว3001 ลงวันที่ 16 ตุลาคม 2560',
  vat: 'included',
  signers: DEFAULT_SIGNERS,
};
const STORE_KEY = 'labstock.purchaseBundlePrint.v1';

/* ───────────── ตัวช่วยตัวเลข/วันที่ภาษาไทย ───────────── */
const thd = (v: string | number) => String(v).replace(/\d/g, (d) => '๐๑๒๓๔๕๖๗๘๙'[Number(d)]);
const round3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000; // ราคา/ยอดเงินเก็บทศนิยมได้ 3 ตำแหน่ง
const m2 = (n: number) => thd(n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 3 }));
const qtyTh = (n: number) => thd(Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 }));
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]);
const MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const thDate = (iso?: string | null) => {
  const m = String(iso ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${thd(Number(m[3]))} ${MONTHS[Number(m[2]) - 1]} ${thd(Number(m[1]) + 543)}` : '..................';
};
const addDays = (iso: string, days: number) => {
  const m = String(iso ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Number(days || 0)));
  return d.toISOString().slice(0, 10);
};

const TH_NUM = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
const TH_POS = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];
function intToThai(n: number, afterMillion = false): string {
  if (n <= 0) return '';
  if (n >= 1_000_000) return intToThai(Math.floor(n / 1_000_000)) + 'ล้าน' + intToThai(n % 1_000_000, true);
  const s = String(n);
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const d = Number(s[i]);
    const pos = s.length - i - 1;
    if (d === 0) continue;
    if (pos === 0 && d === 1 && (s.length > 1 || afterMillion)) out += 'เอ็ด';
    else if (pos === 1 && d === 2) out += 'ยี่สิบ';
    else if (pos === 1 && d === 1) out += 'สิบ';
    else out += TH_NUM[d] + TH_POS[pos];
  }
  return out;
}
function bahtText(amount: number): string {
  const satang = Math.round(Number(amount || 0) * 100);
  const baht = Math.floor(satang / 100);
  const st = satang % 100;
  return `${baht === 0 ? 'ศูนย์' : intToThai(baht)}บาท${st ? intToThai(st) + 'สตางค์' : 'ถ้วน'}`;
}

/* ───────────── คำนวณยอดเงิน ───────────── */
type Calc = { rows: { name: string; qty: number; unit: string; price: number; amount: number }[]; sum: number; subtotal: number; vatAmt: number; total: number };
function calc(rows: Calc['rows'], vat: Vat): Calc {
  const sum = round3(rows.reduce((s, r) => s + r.amount, 0));
  if (vat === 'included') {
    const subtotal = round3(sum / 1.07);
    return { rows, sum, subtotal, vatAmt: round3(sum - subtotal), total: sum };
  }
  if (vat === 'excluded') {
    const vatAmt = round3(sum * 0.07);
    return { rows, sum, subtotal: sum, vatAmt, total: round3(sum + vatAmt) };
  }
  return { rows, sum, subtotal: sum, vatAmt: 0, total: sum };
}

const tx = (v: unknown) => thd(esc(v)); // escape แล้วแปลงเลขอารบิกเป็นเลขไทย (ใช้กับข้อความที่ผู้ใช้กรอก/ข้อมูลจากฐานข้อมูล)
const fiscalYearBE = (iso: string) => {
  const m = String(iso ?? '').match(/^(\d{4})-(\d{2})/);
  return m ? Number(m[1]) + 543 + (Number(m[2]) >= 10 ? 1 : 0) : new Date().getFullYear() + 543;
};

/* ───────────── CSS ของเอกสาร ───────────── */
const CSS = `
@page{size:A4;margin:0}
*{box-sizing:border-box}
html,body{margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:'TH Sarabun New','THSarabunNew','Sarabun',sans-serif;font-size:15pt;line-height:1.2;color:#000;background:#e5e7eb}
.page{width:210mm;min-height:296mm;margin:8mm auto;background:#fff;padding:9mm 11mm 10mm 13mm;break-after:page;page-break-after:always;-webkit-box-decoration-break:clone;box-decoration-break:clone}
.page:last-child{break-after:auto;page-break-after:auto}
@media screen{.page{box-shadow:0 1px 6px rgba(0,0,0,.25)}}
@media print{body{background:#fff}.page{margin:0}}
.b{font-weight:700}
.memo-top{position:relative;height:2.3cm;margin-bottom:.2cm}
.garuda{position:absolute;left:.2cm;top:0;height:2.1cm}
.memo-title{position:absolute;left:0;right:0;bottom:.1cm;text-align:center;font-size:16pt;font-weight:700;line-height:1.1}
.garuda-c{display:block;margin:0 auto .2cm;height:3cm}
.hl{display:flex;align-items:baseline;gap:.25cm}
.hl b{white-space:nowrap;font-weight:400}
.fill{flex:1;border-bottom:1px solid #000;padding-left:.15cm}
.hl.two>div{display:flex;align-items:baseline;gap:.25cm}
.hl.two .a{flex:1.3}.hl.two .b2{flex:1;margin-left:.5cm}
.hl.to{margin-top:.1cm}
p{margin:.12cm 0}
p.body{text-indent:1.25cm}
.ind{padding-left:1.25cm}.ind2{padding-left:.5cm}.ind3{padding-left:1.25cm;text-indent:-.4cm;margin-left:.4cm}
.ctr{text-align:center}.rt{text-align:right}.num{text-align:right;white-space:nowrap}
.sig{text-align:center;margin-top:1.1cm;break-inside:avoid}
.sig.r{width:9.5cm;margin-left:auto;margin-right:.2cm}
.appr{display:flex;gap:.2cm;margin-top:.4cm;break-inside:avoid}
.appr>div{flex:1;min-width:0}.nw{white-space:nowrap}
.tb{width:100%;border-collapse:collapse;margin:.2cm 0}
.tb th,.tb td{border:1px solid #000;padding:1px 6px;vertical-align:top}
.tb th{text-align:center;font-weight:700}
.tb td.rt.b{font-weight:700}
.small{font-size:12pt}
h1.t{font-size:16pt;font-weight:700;text-align:center;margin:.1cm 0 .3cm}
.two-sig{display:flex;gap:.5cm;margin-top:.8cm;break-inside:avoid}.two-sig>div{flex:1}
.cond{font-size:11.5pt;margin:.05cm 0;padding-left:.7cm;text-indent:-.7cm}
.po-head{display:flex;gap:.6cm;margin-bottom:.2cm}.po-head>div{flex:1}
.po-head div div{margin:0}
`;

/* ───────────── ส่วนประกอบ HTML ───────────── */
const directorLines = (S: Signers) => [`${S.director.pos || `ผู้อำนวยการ${ORG.name}`} ปฏิบัติราชการแทน`, ORG.govTitle];

const sig = (s: Signer, role = '', right = false) =>
  `<div class="sig${right ? ' r' : ''}"><div>(${esc(s.name)})</div>${s.pos ? `<div>ตำแหน่ง ${esc(s.pos)}</div>` : ''}${role ? `<div>${esc(role)}</div>` : ''}</div>`;
const sigDirector = (S: Signers, right = false) =>
  `<div class="sig${right ? ' r' : ''}"><div>(${esc(S.director.name)})</div>${directorLines(S).map((l) => `<div class="nw">${esc(l)}</div>`).join('')}</div>`;

// บล็อกลงนามหัวหน้าเจ้าหน้าที่ (ซ้าย) และผู้อำนวยการ (ขวา) พร้อมความเห็น
const approve = (S: Signers, leftLines: string[], rightLines: string[]) => `
<div class="appr">
  <div>เรียน ${ORG.govTitle}${leftLines.map((l) => `<div class="ind2">${l}</div>`).join('')}${sig(S.head, 'หัวหน้าเจ้าหน้าที่')}</div>
  <div><div>&nbsp;</div>${rightLines.map((l) => `<div class="ind2">${l}</div>`).join('')}${sigDirector(S)}</div>
</div>`;

const memoHead = (docNo: string, dateTh: string, subject: string) => `
<div class="memo-top"><img class="garuda" src="${GARUDA_DATA_URI}" alt=""/><div class="memo-title">บันทึกข้อความ</div></div>
<div class="hl"><b>ส่วนราชการ</b><span class="fill">${ORG.name} ${ORG.place} โทร.${ORG.tel}</span></div>
<div class="hl two"><div class="a"><b>ที่</b><span class="fill">${esc(docNo)}</span></div><div class="b2"><b>วันที่</b><span class="fill">${dateTh}</span></div></div>
<div class="hl"><b>เรื่อง</b><span class="fill">${esc(subject)}</span></div>
<div class="hl to"><b>เรียน</b><span>${ORG.govTitle}</span></div>`;

const footRows = (span: number, cells: number, t: Calc, vat: Vat) => {
  const vals = (v: string) => Array.from({ length: cells }, () => `<td class="num">${v}</td>`).join('');
  const lab = (s: string, bold = false) => `<td colspan="${span}" class="rt${bold ? ' b' : ''}">${s}</td>`;
  const totalRow = `<tr>${lab(`รวมเป็นเงินทั้งสิ้น (${bahtText(t.total)})`, true)}${vals(m2(t.total))}</tr>`;
  if (vat !== 'excluded') return totalRow;
  return `<tr>${lab('รวมเป็นเงิน')}${vals(m2(t.subtotal))}</tr><tr>${lab('ภาษีมูลค่าเพิ่ม ๗%')}${vals(m2(t.vatAmt))}</tr>${totalRow}`;
};

/* ───────────── ข้อมูลที่ใช้สร้างเอกสาร ───────────── */
type Ctx = {
  S: Settings; no: string; pn: string; dateTh: string; vendor: Row; t: Calc;
  days: number; expectedTh: string;
};
type DocKey = 'appoint' | 'spec' | 'agree' | 'report' | 'inspect' | 'winner' | 'result' | 'order';

function buildPages(c: Ctx): Record<DocKey, string> {
  const { S, no, pn, dateTh, vendor, t, days, expectedTh } = c;
  const sg = S.signers;
  const act = S.kind;
  const cat = esc(S.category);
  const n = thd(t.rows.length);
  const money = `${m2(t.total)} บาท (${bahtText(t.total)})`;
  const lineText = (r: Calc['rows'][number]) => `${esc(r.name)} จำนวน ${qtyTh(r.qty)} ${esc(r.unit)} ราคาต่อหน่วย ${m2(r.price)} บาท`;
  const listInline = t.rows.map(lineText).join(', ');
  const listLines = t.rows.map((r) => `<div class="ind3">- ${lineText(r)}</div>`).join('');
  const itemNames = t.rows.map((r) => esc(r.name)).join(', ');
  const project = `${act}${cat} ${itemNames} โดยวิธีเฉพาะเจาะจง`;
  const vName = esc(vendor.name ?? '..................');
  const inspectorLine = `${esc(sg.inspector.name)} ตำแหน่ง ${esc(sg.inspector.pos)}`;

  const appoint = `<section class="page">${memoHead(no, dateTh, 'ขออนุมัติแต่งตั้งผู้กำหนดรายละเอียดคุณลักษณะเฉพาะและราคากลาง')}
<p class="body">ด้วย${ORG.name} จะดำเนินการ${act}${cat} จำนวน ${n} รายการ คือ ${listInline} ในวงเงิน ${money} ด้วย${esc(S.budgetSource)}</p>
<p class="body">ดังนั้น เพื่อให้การกำหนดรายละเอียดคุณลักษณะเฉพาะพัสดุและราคากลางดังกล่าว เป็นไปตามระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.๒๕๖๐ ข้อ ๒๑ และกำหนดราคากลางที่คำนวณได้ตามวิธีการตามมาตรา ๔ แห่งพระราชบัญญัติการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.๒๕๖๐ จึงขอแต่งตั้งเจ้าหน้าที่เพื่อจัดทำรายละเอียดคุณลักษณะเฉพาะพัสดุและราคากลางเพื่อใช้สำหรับการดำเนินการ${act}ดังกล่าว คือ</p>
<p class="ind2">- ${esc(sg.specifier.name)} ตำแหน่ง ${esc(sg.specifier.pos)} โดยให้มีหน้าที่จัดทำรายละเอียดคุณลักษณะเฉพาะพัสดุและราคากลางของการ${act}${cat} และกำหนดหลักเกณฑ์การพิจารณาคัดเลือกข้อเสนอ โดยให้มีรายละเอียดเป็นไปตามกฎหมาย ระเบียบ และคำสั่งที่เกี่ยวข้อง</p>
<p class="body">จึงเรียนมาเพื่อโปรดพิจารณาอนุมัติ</p>
${sig(sg.officer, 'เจ้าหน้าที่', true)}
${approve(sg, ['- เพื่อโปรดพิจารณาอนุมัติ'], ['- อนุมัติ'])}
</section>`;

  const spec = `<section class="page"><h1 class="t">การกำหนดรายละเอียดคุณลักษณะเฉพาะพัสดุ</h1>
<p><b>ข้อมูลเกี่ยวกับโครงการ</b></p>
<p>ชื่อโครงการ : งาน${act}${cat}</p>
<p>เงินงบประมาณโครงการ ${money}</p>
<p>ราคากลาง ${money}</p>
<table class="tb"><thead><tr><th style="width:1.1cm">ที่</th><th>รายการพัสดุที่จะขอ${act}</th><th style="width:2.4cm">จำนวน (หน่วย)</th><th style="width:3cm">ราคามาตรฐานหรือราคากลางต่อหน่วย (บาท)</th><th style="width:2.8cm">วงเงินรวมราคากลาง (บาท)</th><th style="width:3cm">จำนวนเงินที่ขอ${act} ครั้งนี้ (บาท)</th></tr></thead><tbody>
${t.rows.map((r, i) => `<tr><td class="ctr">${thd(i + 1)}</td><td>${esc(r.name)}</td><td class="ctr">${qtyTh(r.qty)} ${esc(r.unit)}</td><td class="num">${m2(r.price)}</td><td class="num">${m2(r.amount)}</td><td class="num">${m2(r.amount)}</td></tr>`).join('')}
${footRows(4, 2, t, S.vat)}</tbody></table>
<p>กำหนดส่งมอบ ภายใน ${thd(days)} วัน</p>
<p>เกณฑ์พิจารณาคัดเลือกข้อเสนอ ( / ) เกณฑ์ราคา ( &nbsp; ) เกณฑ์ราคาประกอบเกณฑ์อื่น</p>
<div class="sig r"><div>……………………………... ผู้กำหนด</div><div>(${esc(sg.specifier.name)})</div><div>${esc(sg.specifier.pos)}</div></div>
</section>`;

  const agree = `<section class="page">${memoHead(no, dateTh, 'ขอความเห็นชอบการกำหนดคุณลักษณะเฉพาะพัสดุและราคากลาง')}
<p class="body">ตามบันทึกที่ ${esc(no)} ลงวันที่ ${dateTh} แต่งตั้งบุคคลกำหนดรายละเอียดคุณลักษณะเฉพาะพัสดุและราคากลาง ${act}${cat} จำนวน ${n} รายการนั้น</p>
<p class="body">บัดนี้ ${esc(sg.specifier.name)} ได้ดำเนินการกำหนดรายละเอียดคุณลักษณะเฉพาะพัสดุดังกล่าว ตามกฎหมาย ระเบียบ และคำสั่งที่เกี่ยวข้อง และกำหนดหลักเกณฑ์การพิจารณาคัดเลือกข้อเสนอ โดยกำหนดใช้เกณฑ์ราคา และราคากลาง ${money} โดยสืบราคาจากท้องตลาดตามรายละเอียดที่แนบ</p>
<p class="body">จึงเรียนมาเพื่อโปรดพิจารณาเห็นชอบ</p>
<div class="sig r"><div>(ลงชื่อ)..............................................ผู้กำหนด</div><div>(${esc(sg.specifier.name)})</div><div>ตำแหน่ง ${esc(sg.specifier.pos)}</div></div>
${approve(sg, ['- เห็นควรให้ความเห็นชอบ'], ['- อนุมัติ'])}
</section>`;

  const report = `<section class="page">${memoHead(no, dateTh, `รายงานขอ${act}${S.category}`)}
<p class="body">ด้วย ${ORG.name} อำเภอ${ORG.district} จังหวัด${ORG.province} มีความประสงค์จะ${act}${cat} จำนวน ${n} รายการ โดยวิธีเฉพาะเจาะจง จึงขอรายงานขอ${act}ตามระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.๒๕๖๐ ข้อ ๒๒ ซึ่งมีรายละเอียด ดังต่อไปนี้</p>
<p class="ind2">๑. เหตุผลความจำเป็นที่ต้อง${act}</p><p class="ind">${tx(S.purpose)}</p>
<p class="ind2">๒. รายละเอียดของ${act === 'จ้าง' ? 'งานจ้าง' : 'พัสดุที่ซื้อ'}</p>${listLines}
<p class="ind2">๓. ราคากลางของพัสดุที่จะ${act} จำนวน ${money}</p>
<p class="ind2">๔. วงเงินที่จะ${act}</p><p class="ind">เงินนอกงบประมาณจาก${esc(S.budgetSource)} จำนวน ${money}</p>
<p class="ind2">๕. กำหนดเวลาที่ต้องการใช้พัสดุนั้น หรือให้งานนั้นแล้วเสร็จ</p><p class="ind">กำหนดเวลาการส่งมอบพัสดุ หรือให้งานแล้วเสร็จภายใน ${thd(days)} วัน นับถัดจากวันลงนามในสัญญา</p>
<p class="ind2">๖. วิธีที่จะ${act} และเหตุผลที่ต้อง${act}</p><p class="body">${tx(S.authorityText)}</p>
<p class="ind2">๗. หลักเกณฑ์การพิจารณาคัดเลือกข้อเสนอ</p><p class="ind">การพิจารณาคัดเลือกข้อเสนอโดยใช้เกณฑ์ราคา</p>
<p class="ind2">๘. การขออนุมัติแต่งตั้งคณะกรรมการต่าง ๆ</p><p class="ind">${inspectorLine} ผู้ตรวจรับพัสดุ</p>
</section>
<section class="page">
<p class="body">จึงเรียนมาเพื่อโปรดพิจารณา หากเห็นชอบขอได้โปรด</p>
<p class="ind">๑. อนุมัติให้ดำเนินการ ตามรายละเอียดในรายงานขอ${act}ดังกล่าวข้างต้น<br/>๒. ลงนามในคำสั่งแต่งตั้งผู้ตรวจรับพัสดุ</p>
${sig(sg.officer, 'เจ้าหน้าที่', true)}
${approve(sg, ['- เห็นควรเห็นชอบและอนุมัติ', '๑. อนุมัติให้ดำเนินการตามรายละเอียด', 'ในรายงานขอซื้อ-ขอจ้างดังกล่าวข้างต้น', '๒. ลงนามในคำสั่งแต่งตั้งผู้ตรวจรับพัสดุ'], [`คำสั่ง ${ORG.govTitle}`, '- เห็นชอบ/อนุมัติ'])}
</section>`;

  const inspect = `<section class="page"><img class="garuda-c" src="${GARUDA_DATA_URI}" alt=""/>
<div class="ctr">คำสั่ง จังหวัด${ORG.province}</div><div class="ctr">ที่ ${pn}</div>
<div class="ctr">เรื่อง แต่งตั้ง ผู้ตรวจรับพัสดุ สำหรับการ${project}</div>
<p class="body" style="margin-top:.5cm">ด้วยจังหวัด${ORG.province}โดย${ORG.name}จะดำเนินการจัด${act}${cat} จำนวน ${n} รายการ ดังนี้ ${listInline} และเพื่อให้การดำเนินการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐเป็นไปตามพระราชบัญญัติการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ. ๒๕๖๐ ระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.๒๕๖๐ ข้อ ๒๕(๕) และข้อ ๑๗๕ จึงขอแต่งตั้งรายชื่อต่อไปนี้เป็นเจ้าหน้าที่ตรวจรับพัสดุ ดังนี้</p>
<p class="ind">${inspectorLine} ผู้ตรวจรับพัสดุ</p>
<p class="ind"><b>อำนาจหน้าที่</b></p>
<p class="body">ให้เจ้าหน้าที่มีอำนาจหน้าที่ตามที่กำหนดไว้ตามระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.๒๕๖๐ ข้อ ๑๗๕ และรายงานผลให้ทราบโดยเร็ว กรณีไม่สามารถดำเนินการได้ภายในกำหนดระยะเวลาดังกล่าว ให้รายงานผลต่อหัวหน้าหน่วยงานของรัฐให้ทราบและพิจารณาสั่งการต่อไป</p>
<p class="ind" style="margin-top:.6cm">สั่ง ณ วันที่ ${dateTh}</p>
${sigDirector(sg, true)}
</section>`;

  const winner = `<section class="page"><img class="garuda-c" src="${GARUDA_DATA_URI}" alt=""/>
<div class="ctr">ประกาศ จังหวัด${ORG.province}</div><div class="ctr">ที่ ${pn}</div>
<div class="ctr">เรื่อง ประกาศผู้ชนะการเสนอราคา ${project}</div>
<p class="body" style="margin-top:.5cm">ตามที่ ${ORG.name} ได้มีโครงการ ${project} นั้น</p>
<p class="body">${listInline} ผู้ได้รับการคัดเลือก ได้แก่ ${vName} โดยเสนอราคา เป็นเงินทั้งสิ้น ${money} รวมภาษีมูลค่าเพิ่มและภาษีอื่น ค่าขนส่ง ค่าจดทะเบียน และค่าใช้จ่ายอื่นๆ ทั้งปวง</p>
<p class="ind" style="margin-top:.6cm">ประกาศ ณ วันที่ ${dateTh}</p>
${sigDirector(sg, true)}
</section>`;

  const result = `<section class="page">${memoHead(no, dateTh, 'รายงานผลการพิจารณาและขออนุมัติสั่งซื้อสั่งจ้าง')}
<p class="body">ขอรายงานผลการพิจารณา${project} ดังนี้</p>
<table class="tb"><thead><tr><th>รายการพิจารณา</th><th style="width:4cm">รายชื่อผู้ยื่นข้อเสนอ</th><th style="width:2.7cm">ราคาที่เสนอ*</th><th style="width:3cm">ราคาที่ตกลงซื้อหรือจ้าง*</th></tr></thead><tbody>
<tr><td>${t.rows.map(lineText).join(', ')} จำนวน ${thd(1)} ครั้ง</td><td>${vName}</td><td class="num">${m2(t.total)}</td><td class="num">${m2(t.total)}</td></tr>
<tr><td colspan="3" class="rt">รวม</td><td class="num">${m2(t.total)}</td></tr></tbody></table>
<div class="small">* ราคาที่เสนอ และราคาที่ตกลงซื้อหรือจ้าง เป็นราคารวมภาษีมูลค่าเพิ่มและภาษีอื่น ค่าขนส่ง ค่าจดทะเบียน และค่าใช้จ่ายอื่นๆ ทั้งปวง</div>
<p class="body">โดยเกณฑ์การพิจารณาผลการยื่นข้อเสนอครั้งนี้ จะพิจารณาตัดสินโดยใช้หลักเกณฑ์ราคา ${ORG.name}พิจารณาแล้ว เห็นสมควรจัด${act}จากผู้เสนอราคาดังกล่าว</p>
<p class="body">จึงเรียนมาเพื่อโปรดพิจารณา หากเห็นชอบขอได้โปรดอนุมัติให้สั่งซื้อสั่งจ้างจากผู้เสนอราคาดังกล่าว</p>
${sig(sg.officer, 'เจ้าหน้าที่', true)}
${approve(sg, ['- เห็นควรเห็นชอบและโปรดอนุมัติ', `สั่งซื้อ/จ้างจาก ${vName}`], [`คำสั่ง ${ORG.govTitle}`, '- เห็นชอบ/อนุมัติ'])}
</section>`;

  const orderTitle = act === 'จ้าง' ? 'ใบสั่งจ้าง' : 'ใบสั่งซื้อ';
  const cond = [
    `กำหนดส่งมอบภายใน ${thd(days)} วัน นับถัดจากวันที่ผู้${act === 'จ้าง' ? 'รับจ้าง' : 'ขาย'}ได้รับใบสั่งซื้อ`,
    `ครบกำหนดส่งมอบวันที่ ${expectedTh}`,
    `สถานที่ส่งมอบ ${tx(S.deliveryPlace)}`,
    `ระยะเวลารับประกัน ${tx(S.warranty)}`,
    'สงวนสิทธิ์ค่าปรับกรณีส่งมอบเกินกำหนด โดยคิดค่าปรับเป็นรายวันในอัตราร้อยละ ๐.๒ ของราคาสิ่งของที่ยังไม่ได้รับมอบ แต่จะต้องไม่ต่ำกว่าวันละ ๑๐๐.๐๐ บาท',
    'ส่วนราชการสงวนสิทธิ์ที่จะไม่รับมอบ ถ้าปรากฏว่าสินค้านั้นมีลักษณะไม่ตรงตามรายการที่ระบุไว้ในใบสั่งซื้อ',
    'กรณีจ้างงาน ผู้รับจ้างจะต้องไม่เอางานทั้งหมดหรือบางส่วนแห่งสัญญานี้ไปจ้างช่วงอีกทอดหนึ่ง เว้นแต่การจ้างช่วงงานแต่บางส่วนที่ได้รับอนุญาตเป็นหนังสือจากผู้ว่าจ้างแล้ว การที่ผู้ว่าจ้างได้อนุญาตให้จ้างช่วงงานแต่บางส่วนดังกล่าวนั้น ไม่เป็นเหตุให้ผู้รับจ้างหลุดพ้นจากความรับผิดหรือพันธะหน้าที่ตามสัญญานี้ และผู้รับจ้างจะยังคงต้องรับผิดในความประมาทเลินเล่อของผู้รับจ้างช่วง หรือของตัวแทนหรือลูกจ้างของผู้รับจ้างช่วงนั้นทุกประการ กรณีผู้รับจ้างไปจ้างช่วงงานแต่บางส่วนโดยฝ่าฝืนความในวรรคหนึ่ง ผู้รับจ้างต้องชำระค่าปรับให้แก่ผู้ว่าจ้างเป็นจำนวนเงิน ในอัตราร้อยละ ๑๐ ของวงเงินของงานที่จ้างช่วงตามสัญญา ทั้งนี้ไม่ตัดสิทธิผู้ว่าจ้างในการบอกเลิกสัญญา',
    'การประเมินผลการปฏิบัติงานของผู้ประกอบการ หน่วยงานของรัฐสามารถนำผลการปฏิบัติงานแล้วเสร็จตามสัญญาหรือข้อตกลงของคู่สัญญาเพื่อนำมาประเมินผลการปฏิบัติงานของผู้ประกอบการ',
  ];
  const condHtml = cond.map((x, i) => `<div class="cond">${thd(i + 1)}. ${x}</div>`).join('');
  const vatBlock = t.rows.length
    ? `<tr><td colspan="4" class="rt">รวมเป็นเงิน</td><td colspan="2" class="num">${m2(t.subtotal)}</td></tr><tr><td colspan="4" class="rt">ภาษีมูลค่าเพิ่ม${S.vat === 'none' ? ' (ไม่มี)' : ' ๗%'}</td><td colspan="2" class="num">${m2(t.vatAmt)}</td></tr><tr><td colspan="4" class="rt b">รวมเป็นเงินทั้งสิ้น (${bahtText(t.total)})</td><td colspan="2" class="num b">${m2(t.total)}</td></tr>`
    : '';
  const order = `<section class="page"><h1 class="t">${orderTitle}</h1>
<div class="po-head"><div>
<div><b>ผู้${act === 'จ้าง' ? 'รับจ้าง' : 'ขาย'}</b> ${vName}</div><div><b>ที่อยู่</b> ${tx(vendor.address ?? '')}</div><div><b>โทรศัพท์</b> ${tx(vendor.phone ?? vendor.contact_phone ?? vendor.company_phone ?? '')}</div><div><b>เลขประจำตัวผู้เสียภาษี</b> ${tx(vendor.tax_id ?? '')}</div></div>
<div><div><b>${orderTitle}เลขที่</b> ${esc(no)}</div><div><b>วันที่</b> ${dateTh}</div><div><b>ส่วนราชการ</b> ${ORG.name}</div><div><b>ที่อยู่</b> ${ORG.address}</div></div></div>
<p>ตามที่ ${vName} ได้เสนอราคาไว้ต่อ ${ORG.name} ซึ่งได้รับราคาและตกลง${act} ตามรายการดังต่อไปนี้</p>
<table class="tb"><thead><tr><th style="width:1.1cm">ลำดับ</th><th>รายการ</th><th style="width:1.8cm">จำนวน</th><th style="width:1.8cm">หน่วย</th><th style="width:2.8cm">ราคาต่อหน่วย (บาท)</th><th style="width:3cm">จำนวนเงิน (บาท)</th></tr></thead><tbody>
${t.rows.map((r, i) => `<tr><td class="ctr">${thd(i + 1)}</td><td>${esc(r.name)}</td><td class="ctr">${qtyTh(r.qty)}</td><td class="ctr">${esc(r.unit)}</td><td class="num">${m2(r.price)}</td><td class="num">${m2(r.amount)}</td></tr>`).join('')}
${vatBlock}</tbody></table>
<p><b>การ${act} อยู่ภายใต้เงื่อนไขต่อไปนี้</b></p>${condHtml}
<p class="small"><b>หมายเหตุ :</b> ๑. การติดอากรแสตมป์ให้เป็นไปตามประมวลกฎหมายรัษฎากร หากต้องการให้ใบสั่งซื้อมีผลตามกฎหมาย &nbsp; ๒. ใบสั่งซื้อสั่งจ้างนี้อ้างอิงตามโครงการ ${project}</p>
<div class="two-sig"><div class="ctr">ลงชื่อ………………………ผู้สั่ง${act}<br/>(${esc(sg.head.name)})<br/>ตำแหน่ง ${esc(sg.head.pos)}<br/>วันที่ ${dateTh}</div><div class="ctr">ลงชื่อ………………………ผู้รับใบสั่ง${act}<br/>(.........................................)<br/>วันที่ ${dateTh}</div></div>
</section>`;

  return { appoint, spec, agree, report, inspect, winner, result, order };
}

const DOC_LABELS = (k: Kind): [DocKey, string][] => [
  ['appoint', 'บันทึกขออนุมัติแต่งตั้งผู้กำหนดรายละเอียดคุณลักษณะเฉพาะและราคากลาง'],
  ['spec', 'การกำหนดรายละเอียดคุณลักษณะเฉพาะพัสดุ'],
  ['agree', 'ขอความเห็นชอบการกำหนดคุณลักษณะเฉพาะพัสดุและราคากลาง'],
  ['report', `รายงานขอ${k}`],
  ['inspect', 'คำสั่งแต่งตั้งผู้ตรวจรับพัสดุ'],
  ['winner', 'ประกาศผู้ชนะการเสนอราคา'],
  ['result', 'รายงานผลการพิจารณาและขออนุมัติสั่งซื้อสั่งจ้าง'],
  ['order', k === 'จ้าง' ? 'ใบสั่งจ้าง' : 'ใบสั่งซื้อ'],
];
const ALL_KEYS: DocKey[] = ['appoint', 'spec', 'agree', 'report', 'inspect', 'winner', 'result', 'order'];

/* ───────────── หน้าต่างพิมพ์ ───────────── */
function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return DEFAULTS;
    const p = JSON.parse(raw);
    return { ...DEFAULTS, ...p, signers: { ...DEFAULT_SIGNERS, ...(p.signers ?? {}) } };
  } catch {
    return DEFAULTS;
  }
}

export default function PurchaseBundlePrintModal({ row, lines, items, vendors, staff, onClose }: { row: Row; lines: Row[]; items: Row[]; vendors: Row[]; staff: Row[]; onClose: () => void }) {
  const remarks = String(row.note ?? row.remarks ?? '');
  const meta = (label: string) => remarks.match(new RegExp(label + '\\s*:\\s*([^\\n]+)'))?.[1]?.trim() ?? '';
  const docNo = String(row.purchase_number || row.order_number || row.doc_no || row.id || '').trim();
  const initDate = String(row.ordered_on || row.order_date || new Date().toISOString()).slice(0, 10);
  let initFy = Number(row.fiscal_year) || fiscalYearBE(initDate);
  if (initFy < 2400) initFy += 543;
  const metaDays = parseInt(meta('ระยะเวลาส่งมอบ'), 10);
  const metaExpected = meta('กำหนดส่งมอบ').match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? '';

  const [S, setS] = useState<Settings>(loadSettings);
  const [docDate, setDocDate] = useState(initDate);
  // ถ้าเลขที่มีปีต่อท้ายอยู่แล้ว (เช่น 5304/2569) ไม่ต่อปีซ้ำ
  const fullNo = /\/\d{4}$/.test(docNo) ? docNo : `${docNo}/${initFy}`;
  const [docRef, setDocRef] = useState(`${ORG.docPrefix}/${fullNo}`);
  const [orderNo, setOrderNo] = useState(fullNo);
  const [days, setDays] = useState<number>(Number.isFinite(metaDays) ? metaDays : 60);
  const [picked, setPicked] = useState<Set<DocKey>>(new Set(ALL_KEYS));
  const frameRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch { /* ignore */ }
  }, [S]);

  const vendor = useMemo<Row>(
    () => vendors.find((v) => String(v.id) === String(row.vendor_id)) ?? { name: row.vendor_name },
    [vendors, row.vendor_id, row.vendor_name],
  );
  const poLines = useMemo(() => lines.filter((l) => String(l.purchase_order_id) === String(row.id)), [lines, row.id]);
  const t = useMemo(() => {
    const rows = poLines.map((l) => {
      const item = items.find((x) => String(x.id) === String(l.item_id));
      const qty = Number(l.pack_qty ?? l.quantity ?? 0);
      const price = Number(l.unit_price ?? 0);
      const unit = String(l.unit ?? l.pack_unit ?? item?.pack_unit ?? item?.unit ?? item?.unit_name ?? 'หน่วย');
      return { name: String(item?.name ?? l.item_id ?? ''), qty, unit, price, amount: round3(qty * price) };
    });
    return calc(rows, S.vat);
  }, [poLines, items, S.vat]);

  const html = useMemo(() => {
    const expected = metaExpected && days === (Number.isFinite(metaDays) ? metaDays : -1) ? metaExpected : addDays(docDate, days);
    const pages = buildPages({
      S, t, vendor, days,
      no: thd(docRef),
      pn: thd(orderNo),
      dateTh: thDate(docDate),
      expectedTh: thDate(expected),
    });
    const body = ALL_KEYS.filter((k) => picked.has(k)).map((k) => pages[k]).join('\n');
    const title = `PURCHASE_BUNDLE_${docNo.replace(/[\/\\]/g, '_')}_${docDate.replace(/-/g, '')}`;
    return `<!doctype html><html lang="th"><head><meta charset="utf-8"/><title>${esc(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"/><link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap" rel="stylesheet"/>
<style>${CSS}</style></head><body>${body || '<div style="padding:40px;text-align:center">เลือกเอกสารอย่างน้อย ๑ รายการ</div>'}</body></html>`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [S, t, vendor, days, docDate, docRef, orderNo, picked, docNo]);

  const doPrint = () => {
    const win = frameRef.current?.contentWindow;
    if (!win) return;
    const old = document.title;
    document.title = `PURCHASE_BUNDLE_${docNo.replace(/[\/\\]/g, '_')}_${docDate.replace(/-/g, '')}`;
    const restore = () => { document.title = old; };
    win.addEventListener('afterprint', restore, { once: true });
    win.focus();
    win.print();
    setTimeout(restore, 4000);
  };

  const setSigner = (key: keyof Signers, patch: Partial<Signer>) => setS((s) => ({ ...s, signers: { ...s.signers, [key]: { ...s.signers[key], ...patch } } }));
  const inp: CSSProperties = { width: '100%', padding: '5px 8px', border: '1px solid #cfd8d3', borderRadius: 6, fontSize: 13, background: '#fff' };
  const lbl: CSSProperties = { display: 'block', fontSize: 12, color: '#52625b', margin: '8px 0 3px' };
  const signerBlock = (key: keyof Signers, title: string) => (
    <div style={{ borderTop: '1px solid #e2e8e4', marginTop: 8, paddingTop: 6 }}>
      <label style={lbl}>{title}</label>
      <select style={inp} value="" onChange={(e) => { const s = staff[Number(e.target.value)]; if (s) setSigner(key, { name: String(s.full_name ?? ''), pos: String(s.job_title ?? s.position ?? '') }); }}>
        <option value="">— เลือกจากทะเบียนเจ้าหน้าที่ —</option>
        {staff.map((s, i) => <option key={s.id ?? i} value={i}>{s.full_name}{s.job_title ? ` · ${s.job_title}` : ''}</option>)}
      </select>
      <input style={{ ...inp, marginTop: 4 }} value={S.signers[key].name} onChange={(e) => setSigner(key, { name: e.target.value })} placeholder="ชื่อ (รวมคำนำหน้า)" />
      <input style={{ ...inp, marginTop: 4 }} value={S.signers[key].pos} onChange={(e) => setSigner(key, { pos: e.target.value })} placeholder="ตำแหน่ง" />
    </div>
  );
  const labels = DOC_LABELS(S.kind);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="modal" style={{ width: '97vw', maxWidth: 1400, height: '94vh', maxHeight: '94vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div className="modal-actions" style={{ justifyContent: 'space-between', marginTop: 0, marginBottom: 8 }}>
          <strong>พิมพ์ใบจัดซื้อ (ชุดเอกสารคุณลักษณะเฉพาะ) · {docNo || row.id}</strong>
          <div className="simple-actions">
            <button className="action-btn action-primary" onClick={doPrint}><Printer size={14} />พิมพ์ / บันทึก PDF</button>
            <button className="action-btn" onClick={onClose}><X size={14} />ปิด</button>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '340px 1fr', gap: 12, flex: 1, minHeight: 0 }}>
          <div style={{ overflow: 'auto', paddingRight: 6 }}>
            <label style={lbl}>ประเภท</label>
            <select style={inp} value={S.kind} onChange={(e) => setS({ ...S, kind: e.target.value as Kind })}>
              <option value="ซื้อ">จัดซื้อ (ใบสั่งซื้อ)</option>
              <option value="จ้าง">จัดจ้าง (ใบสั่งจ้าง)</option>
            </select>
            <label style={lbl}>เลขที่หนังสือ / ใบสั่งซื้อ</label>
            <input style={inp} value={docRef} onChange={(e) => setDocRef(e.target.value)} />
            <label style={lbl}>เลขที่คำสั่ง / ประกาศ</label>
            <input style={inp} value={orderNo} onChange={(e) => setOrderNo(e.target.value)} />
            <label style={lbl}>ประเภทพัสดุ</label>
            <input style={inp} value={S.category} onChange={(e) => setS({ ...S, category: e.target.value })} />
            <label style={lbl}>แหล่งเงิน</label>
            <input style={inp} value={S.budgetSource} onChange={(e) => setS({ ...S, budgetSource: e.target.value })} />
            <label style={lbl}>เหตุผลความจำเป็น</label>
            <textarea style={inp} rows={3} value={S.purpose} onChange={(e) => setS({ ...S, purpose: e.target.value })} />
            <label style={lbl}>วิธีที่จะซื้อและเหตุผล (ข้อ ๖)</label>
            <textarea style={inp} rows={5} value={S.authorityText} onChange={(e) => setS({ ...S, authorityText: e.target.value })} />
            <label style={lbl}>วันที่เอกสาร</label>
            <input style={inp} type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} />
            <label style={lbl}>ส่งมอบภายใน (วัน)</label>
            <input style={inp} type="number" min={0} value={days} onChange={(e) => setDays(Number(e.target.value))} />
            <label style={lbl}>สถานที่ส่งมอบ</label>
            <input style={inp} value={S.deliveryPlace} onChange={(e) => setS({ ...S, deliveryPlace: e.target.value })} />
            <label style={lbl}>ราคาในใบสั่งซื้อ</label>
            <select style={inp} value={S.vat} onChange={(e) => setS({ ...S, vat: e.target.value as Vat })}>
              <option value="included">รวมภาษีมูลค่าเพิ่ม ๗% แล้ว</option>
              <option value="excluded">ยังไม่รวมภาษีมูลค่าเพิ่ม (บวกเพิ่ม ๗%)</option>
              <option value="none">ไม่มีภาษีมูลค่าเพิ่ม</option>
            </select>
            <label style={lbl}>ระยะเวลารับประกัน</label>
            <input style={inp} value={S.warranty} onChange={(e) => setS({ ...S, warranty: e.target.value })} />
            {signerBlock('officer', 'เจ้าหน้าที่ (ผู้เสนอเรื่อง)')}
            {signerBlock('head', 'หัวหน้าเจ้าหน้าที่ (ผู้สั่งซื้อ)')}
            {signerBlock('director', 'ผู้อำนวยการ (ปฏิบัติราชการแทนผู้ว่าฯ)')}
            {signerBlock('specifier', 'ผู้กำหนดคุณลักษณะ/ราคากลาง')}
            {signerBlock('inspector', 'ผู้ตรวจรับพัสดุ')}
            <div style={{ marginTop: 8 }}>
              <button className="action-btn" onClick={() => setS(DEFAULTS)}>คืนค่าเริ่มต้น</button>
            </div>
            <div style={{ borderTop: '1px solid #e2e8e4', marginTop: 10, paddingTop: 6 }}>
              <label style={lbl}>เอกสารที่จะพิมพ์</label>
              {labels.map(([k, text]) => (
                <label key={k} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, margin: '3px 0' }}>
                  <input type="checkbox" checked={picked.has(k)} onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(k); else n.delete(k); return n; })} />{text}
                </label>
              ))}
            </div>
            {poLines.length === 0 && <p style={{ color: '#b45309', fontSize: 12 }}>ใบสั่งซื้อนี้ยังไม่มีรายการสินค้า</p>}
          </div>
          <iframe ref={frameRef} title="ตัวอย่างใบจัดซื้อ" srcDoc={html} style={{ width: '100%', height: '100%', border: '1px solid #d9e0dc', borderRadius: 8, background: '#e5e7eb' }} />
        </div>
      </section>
    </div>
  );
}