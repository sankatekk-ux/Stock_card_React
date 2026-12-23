import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Printer, X } from 'lucide-react';
import { GARUDA_DATA_URI } from './garudaImage';

type Row = Record<string, any>;
type Kind = 'ซื้อ' | 'จ้าง';
type Vat = 'included' | 'excluded' | 'none';
type Signer = { name: string; pos: string };
type Signers = { officer: Signer; inspector: Signer; head: Signer; director: Signer };
type Settings = { kind: Kind; subject: string; reason: string; vat: Vat; warranty: string; vendorTag: string; signers: Signers };

/* ───────────── ค่าคงที่ของหน่วยงาน (แก้ได้ที่นี่ที่เดียว) ───────────── */
const ORG = {
  name: 'โรงพยาบาลน้ำพอง',
  place: 'อำเภอน้ำพอง จังหวัดขอนแก่น',
  tel: '๐๔๓๔๔๑๐๑๑',
  address: '๑๒๒/๒ ถ.มิตรภาพ ตำบลน้ำพอง อำเภอน้ำพอง จังหวัดขอนแก่น',
  govTitle: 'ผู้ว่าราชการจังหวัดขอนแก่น',
  province: 'จังหวัดขอนแก่น',
  docPrefix: 'ขก ๐๐๓๓.๓๖.๑',
  fund: 'เงินบำรุงโรงพยาบาลน้ำพอง',
  directorLines: ['ผู้อำนวยการโรงพยาบาลน้ำพอง ปฏิบัติราชการแทน', 'ผู้ว่าราชการจังหวัดขอนแก่น'],
};
// อ้างอิงคำสั่งมอบอำนาจ — คัดตามไฟล์ตัวอย่าง (ตรวจปีของคำสั่งอีกครั้ง: ต้นฉบับเป็น ๒๕๖๗ แต่ลงวันที่ ๒๕๖๐)
const DELEGATION_REF = 'ที่ ๑/๒๕๖๗ ลงวันที่ ๒ มกราคม พ.ศ. ๒๕๖๐';

const DEFAULT_SIGNERS: Signers = {
  officer: { name: 'นายสันติ์ เกตดี', pos: 'นักเทคนิคการแพทย์ชำนาญการ' },
  inspector: { name: 'นายสมพงษ์ บุษราคัม', pos: 'เจ้าพนักงานวิทยาศาสตร์การแพทย์ชำนาญงาน' },
  head: { name: 'นายกิตกานต์ ชมภูเพ็ชร', pos: 'นักวิชาการพัสดุชำนาญการ' },
  director: { name: 'นายอุรส สิงห์งาม', pos: '' },
};
const SUBJECT_DEFAULT: Record<Kind, string> = {
  จ้าง: 'จ้างตรวจวิเคราะห์ทางห้องปฏิบัติการ',
  ซื้อ: 'ซื้อน้ำยาและวัสดุวิทยาศาสตร์ทางห้องปฏิบัติการ',
};
const DEFAULTS: Settings = {
  kind: 'ซื้อ',
  subject: SUBJECT_DEFAULT['ซื้อ'],
  reason: 'ใช้ตรวจวิเคราะห์ทางห้องปฏิบัติการและบริการคนไข้ ของโรงพยาบาลน้ำพอง',
  vat: 'included',
  warranty: '๑ ปี',
  vendorTag: '(ขายส่ง,ขายปลีก,ให้บริการ)',
  signers: DEFAULT_SIGNERS,
};
const STORE_KEY = 'labstock.purchasePrint.v1';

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

.tb.tb-sm th, .tb.tb-sm td{font-size:14pt;line-height:1.1}
.tb.tb-st th, .tb.tb-st td{font-size:12pt;line-height:1.1}

.tb th,.tb td{border:1px solid #000;padding:1px 6px;vertical-align:top}
.tb th{text-align:center;font-weight:700}
.tb td.rt.b{font-weight:700}
.tb td.items{font-size:12pt!important;line-height:1.15}
.small{font-size:9pt}


h1.t{font-size:16pt;font-weight:700;text-align:center;margin:.1cm 0 .3cm}
.two-sig{display:flex;gap:.5cm;margin-top:.8cm;break-inside:avoid}.two-sig>div{flex:1}
.cond{font-size:11.5pt;margin:.05cm 0;padding-left:.7cm;text-indent:-.7cm}
.po-head{display:flex;gap:.6cm;margin-bottom:.2cm}.po-head>div{flex:1}
.po-head div div{margin:0}
`;

/* ───────────── ส่วนประกอบ HTML ───────────── */
const sig = (s: Signer, role = '', right = false) =>
  `<div class="sig${right ? ' r' : ''}"><div>(${esc(s.name)})</div>${s.pos ? `<div>ตำแหน่ง ${esc(s.pos)}</div>` : ''}${role ? `<div>${esc(role)}</div>` : ''}</div>`;
const sigDirector = (S: Signers, right = false) =>
  `<div class="sig${right ? ' r' : ''}"><div>(${esc(S.director.name)})</div>${ORG.directorLines.map((l) => `<div class="nw">${esc(l)}</div>`).join('')}</div>`;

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
  days: number; expectedTh: string; projectCode: string;
};
type DocKey = 'appoint' | 'price' | 'agree' | 'report' | 'inspect' | 'winner' | 'result' | 'order' | 'summary';

function buildPages(c: Ctx): Record<DocKey, string> {
  const { S, no, pn, dateTh, vendor, t, days, expectedTh } = c;
  const sg = S.signers;
  const act = S.kind;
  const subject = S.subject;
  const n = thd(t.rows.length);
  const money = `${m2(t.total)} บาท (${bahtText(t.total)})`;
  const listInline = t.rows.map((r) => `${esc(r.name)} จำนวน ${qtyTh(r.qty)} ${esc(r.unit)} ราคาต่อหน่วย ${m2(r.price)} บาท`).join(', ');
  /*const listLines = t.rows.map((r) => `<div class="ind3">- ${esc(r.name)} จำนวน ${qtyTh(r.qty)} ${esc(r.unit)} ราคาต่อหน่วย ${m2(r.price)} บาท</div>`).join('');*/
  const vName = esc(vendor.name ?? '..................');
  const inspectorLine = `${esc(sg.inspector.name)} ตำแหน่ง ${esc(sg.inspector.pos)}`;

  const appoint = `<section class="page">${memoHead(no, dateTh, 'ขออนุมัติแต่งตั้งผู้กำหนดราคากลาง')}
<p class="body">ด้วย${ORG.name} จะดำเนินการ${esc(subject)} จำนวน ${n} รายการ คือ ${listInline} ในวงเงิน ${money} ด้วย${ORG.fund}</p>
<p class="body">ดังนั้น เพื่อให้การกำหนดราคากลาง ดังกล่าว เป็นไปตามระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.๒๕๖๐ ข้อ ๒๑ และกำหนดราคากลางที่คำนวณได้ตามวิธีการได้ตามมาตรา ๔ แห่งพระราชบัญญัติการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.๒๕๖๐ จึงขอแต่งตั้งเจ้าหน้าที่เพื่อกำหนดราคากลางเพื่อใช้สำหรับการดำเนินการ${act}ดังกล่าวคือ</p>
<p class="ind2">- ${inspectorLine} โดยให้มีหน้าที่กำหนดราคากลางของงาน${esc(subject)}และกำหนดหลักเกณฑ์การพิจารณาคัดเลือกข้อเสนอ โดยให้มีรายละเอียดเป็นไปตามกฎหมาย ระเบียบ และคำสั่งที่เกี่ยวข้อง</p>
<p class="body">จึงเรียนมาเพื่อโปรดพิจารณาอนุมัติ</p>
${sig(sg.officer, 'เจ้าหน้าที่', true)}
${approve(sg, ['- เพื่อโปรดพิจารณาอนุมัติ'], ['- อนุมัติ'])}
</section>`;

  const price = `<section class="page"><h1 class="t">ราคากลาง</h1>
<p>๑. ${esc(subject)} ต้องไม่ต่ำกว่ารายละเอียดดังนี้</p>
<p>เงินงบประมาณโครงการ ${money}</p>
<p>ราคากลาง ${money}</p>
<table class="tb tb-sm"><thead><tr><th style="width:1.1cm">ที่</th><th>รายการพัสดุที่จะขอ${act}</th><th style="width:2.4cm">จำนวน (หน่วย)</th><th style="width:3cm">ราคามาตรฐานหรือราคากลางต่อหน่วย (บาท)</th><th style="width:2.8cm">วงเงินรวมราคากลาง (บาท)</th><th style="width:3cm">จำนวนเงินที่ขอ${act} ครั้งนี้ (บาท)</th></tr></thead><tbody>
${t.rows.map((r, i) => `<tr><td class="ctr">${thd(i + 1)}</td><td>${esc(r.name)}</td><td class="ctr">${qtyTh(r.qty)} ${esc(r.unit)}</td><td class="num">${m2(r.price)}</td><td class="num">${m2(r.amount)}</td><td class="num">${m2(r.amount)}</td></tr>`).join('')}
${footRows(4, 2, t, S.vat)}</tbody></table>
<p>๒. เกณฑ์พิจารณาคัดเลือกข้อเสนอ เกณฑ์ราคา</p>
<div class="sig r"><div>……………………………... ผู้กำหนด</div><div>(${esc(sg.inspector.name)})</div><div>${esc(sg.inspector.pos)}</div></div>
</section>`;

  const agree = `<section class="page">${memoHead(no, dateTh, `ขอความเห็นชอบการกำหนดราคากลาง${subject}`)}
<p class="body">ตามบันทึกที่ ${esc(no)} ลงวันที่ ${dateTh} แต่งตั้งบุคคลกำหนดราคากลาง ${esc(subject)} จำนวน ${n} รายการนั้น</p>
<p class="body">บัดนี้ ${esc(sg.inspector.name)} ได้ดำเนินการกำหนดราคากลางดังกล่าว ตามกฎหมาย ระเบียบ และคำสั่งที่เกี่ยวข้องและกำหนดหลักเกณฑ์การพิจารณาคัดเลือกข้อเสนอ โดยกำหนดใช้เกณฑ์ราคาและราคากลาง ${money} โดยสืบราคาจากท้องตลาดตามรายละเอียดที่แนบ</p>
<p class="body">จึงเรียนมาเพื่อโปรดพิจารณาเห็นชอบ</p>
<div class="sig r"><div>(ลงชื่อ)..............................................ผู้กำหนด</div><div>(${esc(sg.inspector.name)})</div><div>ตำแหน่ง ${esc(sg.inspector.pos)}</div></div>
${approve(sg, ['- เห็นควรให้ความเห็นชอบ'], ['- อนุมัติ'])}
</section>`;

  const report = `<section class="page">${memoHead(no, dateTh, `รายงานขอ${subject}`)}
<p class="body">ด้วย ${ORG.name} ${ORG.place}มีความประสงค์จะ${esc(subject)} จำนวน ${n} รายการ โดยวิธีเฉพาะเจาะจง จึงขอรายงานจัดซื้อจัดจ้างตามระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและบริหารพัสดุภาครัฐ พ.ศ.๒๕๖๐ ข้อ ๒๒ ซึ่งมีรายละเอียด ดังต่อไปนี้</p>
<p class="ind2">๑. เหตุผลความจำเป็นที่ต้องซื้อ/จ้าง</p><p class="ind">${esc(S.reason)}</p>
<p class="ind2">๒. รายละเอียดของ${act === 'จ้าง' ? 'งานจ้าง' : 'พัสดุที่ซื้อ'}</p>${listInline}
<p class="ind2">๓. ราคากลางของพัสดุที่จะซื้อ/จ้างจำนวน ${money}</p>
<p class="ind2">๔. วงเงินที่จะ${act}</p><p class="ind">เงินนอกงบประมาณจาก${ORG.fund} จำนวน ${money}</p>
<p class="ind2">๕. กำหนดเวลาที่ต้องการใช้พัสดุนั้น หรือให้งานนั้นแล้วเสร็จ</p><p class="ind">กำหนดเวลาการส่งมอบพัสดุ หรือให้งานแล้วเสร็จภายใน ${thd(days)} วัน นับถัดจากวันลงนามในสัญญา</p>
<p class="ind2">๖. วิธีที่จะ${act} และเหตุผลที่ต้อง${act}</p>
<p class="body">ดำเนินการ${act}โดยวิธีเฉพาะเจาะจงเนื่องจากวงเงินขอ${act}ครั้งนี้ไม่เกิน ๕๐๐,๐๐๐ บาท ${ORG.name}จึงขออนุมัติขอซื้อหรือขอจ้างโดยวิธีเฉพาะเจาะจงตามนัยพระราชบัญญัติการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.๒๕๖๐ มาตรา ๕๖(๒)(ข) และระเบียบกระทรวงการคลังการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.๒๕๖๐ ข้อ ๒๔ ข้อ ๒๘(๓) และข้อ ๗๙ ส่วนที่ ๓ ข้อ ๙๒ ข้อ ๙๓ และกฎกระทรวงกำหนดวงเงินการจัดซื้อจัดจ้างพัสดุโดยวิธีเฉพาะเจาะจงวงเงินการจัดซื้อจัดจ้างที่ไม่ทำข้อตกลงเป็นหนังสือและวงเงินการจัดซื้อจัดจ้างในการตรวจรับพัสดุ พ.ศ.๒๕๖๐ ข้อ ๑ ข้อ ๔ ข้อ ๕ และตามคำสั่งจังหวัดขอนแก่น${DELEGATION_REF} (ผนวก ฉ)(แนบท้ายคำสั่งจังหวัดขอนแก่น) ผู้ว่าราชการจังหวัดขอนแก่นมอบอำนาจให้ผู้อำนวยการโรงพยาบาลชุมชนขนาดใหญ่ปฏิบัติราชการแทนในการจัดซื้อจัดจ้างและการบริหารพัสดุตามพระราชบัญญัติการบริหารพัสดุภาครัฐ พ.ศ.๒๕๖๐ ด้วยเงินบำรุงของหน่วยบริการสาธารณสุข ภายในวงเงินไม่เกิน ๒๐,๐๐๐,๐๐๐ บาท และการพิจารณาคัดเลือกข้อเสนอโดยใช้เกณฑ์ราคา และหนังสือสำนักปลัดกระทรวงสาธารณสุขด่วนที่สุด ที่ สธ๐๒๑๗/ว๓๐๐๑ ลงวันที่ ๑๖ ตุลาคม ๒๕๖๐ เรื่องขอส่งประกาศสำนักปลัดกระทรวงสาธารณสุขว่าด้วยแนวทางการปฏิบัติงานเพื่อตรวจสอบบุคลากรในหน่วยงานด้านการจัดซื้อจัดจ้าง พ.ศ. ๒๕๖๐</p>
<p class="ind2">๗. หลักเกณฑ์การพิจารณาคัดเลือกข้อเสนอ</p><p class="ind">การพิจารณาคัดเลือกข้อเสนอโดยใช้เกณฑ์ราคา</p>
<p class="ind2">๘. การขออนุมัติแต่งตั้งคณะกรรมการต่าง ๆ</p><p class="ind">${inspectorLine} ผู้ตรวจรับพัสดุ</p>
<p class="body">จึงเรียนมาเพื่อโปรดพิจารณา หากเห็นชอบขอได้โปรด</p>
<p class="ind">๑. อนุมัติให้ดำเนินการ ตามรายละเอียดในรายงานขอซื้อดังกล่าวข้างต้น<br/>๒. ลงนามในคำสั่งแต่งตั้งผู้ตรวจรับพัสดุ</p>
${sig(sg.officer, 'เจ้าหน้าที่', true)}
${approve(sg, ['- เห็นควรเห็นชอบและอนุมัติ', '๑. อนุมัติให้ดำเนินการตามรายละเอียด', 'ในรายงานขอซื้อ-ขอจ้างดังกล่าวข้างต้น', '๒. ลงนามในคำสั่งแต่งตั้งผู้ตรวจรับพัสดุ'], ['คำสั่ง ผู้ว่าราชการจังหวัดขอนแก่น', '- เห็นชอบ/อนุมัติ'])}
</section>`;

  const inspect = `<section class="page"><img class="garuda-c" src="${GARUDA_DATA_URI}" alt=""/>
<div class="ctr">คำสั่ง จังหวัดขอนแก่น</div><div class="ctr">ที่ ${pn}</div>
<div class="ctr">เรื่อง แต่งตั้ง ผู้ตรวจรับพัสดุ สำหรับการ${esc(subject)} จำนวน ${n} รายการ โดยวิธีเฉพาะเจาะจง</div>
<p class="body" style="margin-top:.5cm">ด้วยจังหวัดขอนแก่นโดย${ORG.name}จะดำเนินการจัด${esc(subject)} จำนวน ${n} รายการ ดังนี้ ${listInline} และเพื่อให้การดำเนินการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐเป็นไปตามพระราชบัญญัติการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ. ๒๕๖๐ ระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.๒๕๖๐ ข้อ ๒๕(๕) และข้อ ๑๗๕ จึงขอแต่งตั้งรายชื่อต่อไปนี้เป็นเจ้าหน้าที่ตรวจรับพัสดุดังนี้</p>
<p class="ind">${inspectorLine} ผู้ตรวจรับพัสดุ</p>
<p class="ind"><b>อำนาจหน้าที่</b></p>
<p class="body">ให้เจ้าหน้าที่มีอำนาจหน้าที่ตามที่กำหนดไว้ตามระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ.๒๕๖๐ ข้อ ๑๗๕ และรายงานผลให้ทราบโดยเร็วกรณีไม่สามารถดำเนินการได้ภายในกำหนดระยะเวลาดังกล่าวได้ให้รายงานผลต่อหัวหน้าหน่วยงานของรัฐให้ทราบและพิจารณาสั่งการต่อไป</p>
<p class="ind" style="margin-top:.6cm">สั่ง ณ วันที่ ${dateTh}</p>
${sigDirector(sg, true)}
</section>`;

  const winner = `<section class="page"><img class="garuda-c" src="${GARUDA_DATA_URI}" alt=""/>
<div class="ctr">ประกาศ จังหวัดขอนแก่น</div><div class="ctr">ที่ ${pn}</div>
<div class="ctr">เรื่อง ประกาศผู้ชนะการเสนอราคา ${esc(subject)} จำนวน ${n} รายการ โดยวิธีเฉพาะเจาะจง</div>
<p class="body" style="margin-top:.5cm">ตามที่ ${ORG.name} ได้มีโครงการ ${esc(subject)} ${t.rows.map((r) => esc(r.name)).join(', ')} โดยวิธีเฉพาะเจาะจง นั้น</p>
<p class="body">${listInline} ผู้ได้รับการคัดเลือก ได้แก่ ${vName} ${esc(S.vendorTag)} โดยเสนอราคา เป็นเงินทั้งสิ้น ${money} รวมภาษีมูลค่าเพิ่มและภาษีอื่น ค่าขนส่ง ค่าจดทะเบียน และค่าใช้จ่ายอื่นๆ ทั้งปวง</p>
<p class="ind" style="margin-top:.6cm">สั่ง ณ วันที่ ${dateTh}</p>
${sigDirector(sg, true)}
</section>`;

  const result = `<section class="page">${memoHead(no, dateTh, 'รายงานผลการพิจารณาและขออนุมัติสั่งซื้อสั่งจ้าง')}
<p class="body">ขอรายงานผลการพิจารณา${esc(subject)} จำนวน ${n} รายการ โดยวิธีเฉพาะเจาะจง ดังนี้</p>
<table class="tb"><thead><tr><th>รายการพิจารณา</th><th style="width:4cm">รายชื่อผู้ยื่นข้อเสนอ</th><th style="width:2.7cm">ราคาที่เสนอ*</th><th style="width:3cm">ราคาที่ตกลงซื้อหรือจ้าง*</th></tr></thead><tbody>
<tr><td class="items">${listInline}</td><td>${vName}</td><td class="num">${m2(t.total)}</td><td class="num">${m2(t.total)}</td></tr>
<tr><td colspan="3" class="rt">รวม</td><td class="num">${m2(t.total)}</td></tr></tbody></table>
<div class="small">* ราคาที่เสนอ และราคาที่ตกลงซื้อหรือจ้าง เป็นราคารวมภาษีมูลค่าเพิ่มและภาษีอื่น ค่าขนส่ง ค่าจดทะเบียน และค่าใช้จ่ายอื่นๆ ทั้งปวง</div>
<p class="body">โดยเกณฑ์การพิจารณาผลการยื่นข้อเสนอครั้งนี้ จะพิจารณาตัดสินโดยใช้หลักเกณฑ์ราคา ${ORG.name}พิจารณาแล้ว เห็นสมควรจัดซื้อจากผู้เสนอราคาดังกล่าว</p>
<p class="body">จึงเรียนมาเพื่อโปรดพิจารณา หากเห็นชอบขอได้โปรดอนุมัติให้สั่งซื้อสั่งจ้างจากผู้เสนอราคาดังกล่าว</p>
${sig(sg.officer, 'เจ้าหน้าที่', true)}
${approve(sg, ['- เห็นควรเห็นชอบและโปรดอนุมัติ', `สั่งซื้อ/จ้างจาก ${vName}`], ['คำสั่ง ผู้ว่าราชการจังหวัดขอนแก่น', '- เห็นชอบ/อนุมัติ'])}
</section>`;

  const orderTitle = act === 'จ้าง' ? 'ใบสั่งจ้าง' : 'ใบสั่งซื้อ';
  const cond = [
    `กำหนดส่งมอบภายใน ${thd(days)} วัน นับถัดจากวันที่ผู้รับ${act === 'จ้าง' ? 'จ้าง' : 'ขาย'}ได้รับใบสั่งซื้อ/จ้าง`,
    `ครบกำหนดส่งมอบวันที่ ${expectedTh}`,
    `สถานที่ส่งมอบ ${ORG.name} ${ORG.address.split(' ตำบล')[0]}`,
    `ระยะเวลารับประกัน ${esc(S.warranty)}`,
    'สงวนสิทธิ์ค่าปรับกรณีส่งมอบเกินกำหนด โดยคิดค่าปรับเป็นรายวันในอัตราร้อยละ ๐.๒ ของราคาสิ่งของที่ยังไม่ได้รับมอบ แต่จะต้องไม่ต่ำกว่าวันละ ๑๐๐.๐๐ บาท',
    'ส่วนราชการสงวนสิทธิ์ที่จะไม่รับมอบ กรณีถ้าปรากฏว่าสินค้านั้นมีลักษณะไม่ตรงตามรายการที่ระบุไว้ในใบสั่งซื้อ',
    'กรณีจ้างงานผู้รับจ้างจะต้องไม่เอางานทั้งหมดหรือบางส่วนแห่งสัญญานี้ไปจ้างช่วงอีกทอดหนึ่ง เว้นแต่การจ้างช่วงงานบางส่วนที่ได้รับอนุญาตเป็นหนังสือจากผู้ว่าจ้างแล้ว การที่ผู้ว่าจ้างได้อนุญาตให้จ้างช่วงงานบางส่วนดังกล่าวนั้นไม่เป็นเหตุให้ผู้รับจ้างหลุดพ้นจากความรับผิดหรือพันธะหน้าที่ตามสัญญานี้ และผู้รับจ้างจะยังคงต้องรับผิดในความประมาทเลินเล่อของผู้รับจ้างช่วง หรือของตัวแทนหรือลูกจ้างของผู้รับจ้างช่วงนั้นทุกประการ กรณีผู้รับจ้างไปจ้างช่วงงานบางส่วนโดยฝ่าฝืนความในวรรคหนึ่ง ผู้รับจ้างต้องชำระค่าปรับให้แก่ผู้ว่าจ้างเป็นจำนวนเงิน ในอัตราร้อยละ ๑๐ ของวงเงินของงานที่จ้างช่วงตามสัญญา ทั้งนี้ไม่ตัดสิทธิผู้ว่าจ้างในการบอกเลิกสัญญา',
    'การประเมินผลการปฏิบัติงานของผู้ประกอบการ หน่วยงานของรัฐสามารถนำผลการปฏิบัติงานแล้วเสร็จตามสัญญาหรือข้อตกลงของคู่สัญญาเพื่อนำมาประเมินผลการปฏิบัติงานของผู้ประกอบการ',
  ];
  const condHtml = cond.filter((_, i) => act === 'จ้าง' || i !== 6).map((x, i) => `<div class="cond">${thd(i + 1)}. ${x}</div>`).join('');
  const vatBlock = t.rows.length
    ? `<tr><td colspan="4" class="rt">รวมเป็นเงิน</td><td colspan="2" class="num">${m2(t.subtotal)}</td></tr><tr><td colspan="4" class="rt">ภาษีมูลค่าเพิ่ม${S.vat === 'none' ? ' (ไม่มี)' : ' ๗%'}</td><td colspan="2" class="num">${m2(t.vatAmt)}</td></tr><tr><td colspan="4" class="rt b">รวมเป็นเงินทั้งสิ้น (${bahtText(t.total)})</td><td colspan="2" class="num b">${m2(t.total)}</td></tr>`
    : '';
  const order = `<section class="page"><h1 class="t">${orderTitle}</h1>
<div class="po-head"><div>
<div><b>ผู้รับ${act === 'จ้าง' ? 'จ้าง' : 'ขาย'}</b> ${vName}</div><div><b>ที่อยู่</b> ${esc(vendor.address ?? '')}</div><div><b>โทรศัพท์</b> ${esc(vendor.phone ?? vendor.contact_phone ?? vendor.company_phone ?? '')}</div><div><b>เลขประจำตัวผู้เสียภาษี</b> ${esc(vendor.tax_id ?? '')}</div></div>
<div><div><b>${orderTitle}เลขที่</b> ${esc(no)}</div><div><b>วันที่</b> ${dateTh}</div><div><b>ส่วนราชการ</b> ${ORG.name}</div><div><b>ที่อยู่</b> ${ORG.address}</div></div></div>
<p>ตามที่ ${vName} ได้เสนอราคาไว้ต่อ ${ORG.name} ซึ่งได้รับราคาและตกลง${act} ตามรายการดังต่อไปนี้</p>
<table class="tb tb-st"><thead><tr><th style="width:1.1cm">ลำดับ</th><th>รายการ</th><th style="width:1.8cm">จำนวน</th><th style="width:1.8cm">หน่วย</th><th style="width:2.8cm">ราคาต่อหน่วย (บาท)</th><th style="width:3cm">จำนวนเงิน (บาท)</th></tr></thead><tbody>
${t.rows.map((r, i) => `<tr><td class="ctr">${thd(i + 1)}</td><td>${esc(r.name)}</td><td class="ctr">${qtyTh(r.qty)}</td><td class="ctr">${esc(r.unit)}</td><td class="num">${m2(r.price)}</td><td class="num">${m2(r.amount)}</td></tr>`).join('')}
${vatBlock}</tbody></table>
<p><b>การซื้อ/จ้าง อยู่ภายใต้เงื่อนไขต่อไปนี้</b></p>${condHtml}
<p class="small"><b>หมายเหตุ :</b> ๑. การติดอากรแสตมป์ให้เป็นไปตามประมวลกฎหมายรัษฎากร หากต้องการให้ใบสั่งซื้อมีผลตามกฎหมาย &nbsp; ๒. ใบสั่งซื้อสั่งจ้างนี้อ้างอิงตามโครงการ ${esc(subject)} จำนวน ${n} รายการ โดยวิธีเฉพาะเจาะจง${c.projectCode ? ` (รหัสโครงการ ${esc(c.projectCode)})` : ''}</p>
<div class="two-sig"><div class="ctr">ลงชื่อ………………………ผู้สั่ง${act}<br/>(${esc(sg.head.name)})<br/>ตำแหน่ง ${esc(sg.head.pos)}<br/>วันที่ ${dateTh}</div><div class="ctr">ลงชื่อ………………………ผู้รับใบสั่ง${act}<br/>(.........................................)<br/>วันที่ ${dateTh}</div></div>
</section>`;

  const summary = `<section class="page"><h1 class="t">รายงานผลการพิจารณาจัด${act}</h1>
<p>ตามบันทึกขออนุมัติจัด${act} ที่ ${esc(no)} ลงวันที่ ${dateTh}</p>
<table class="tb"><thead><tr><th style="width:1.4cm">ลำดับ</th><th>รายการ</th><th style="width:2.4cm">จำนวนหน่วย</th><th style="width:3cm">ราคาที่เสนอ (บาท)</th><th style="width:3cm">ราคาที่ตกลงซื้อ (บาท)</th></tr></thead><tbody>
${t.rows.map((r, i) => `<tr><td class="ctr">${thd(i + 1)}</td><td>${esc(r.name)}</td><td class="ctr">${qtyTh(r.qty)} ${esc(r.unit)}</td><td class="num">${m2(r.amount)}</td><td class="num">${m2(r.amount)}</td></tr>`).join('')}
${footRows(3, 2, t, S.vat)}</tbody></table>
<p>รวม ${n} รายการ จำนวน ${money}</p>
<div class="two-sig"><div class="ctr">&nbsp;<br/>(${esc(sg.officer.name)})<br/>ตำแหน่ง ${esc(sg.officer.pos)}<br/>เจ้าหน้าที่</div><div class="ctr">&nbsp;<br/>(${esc(sg.head.name)})<br/>ตำแหน่ง ${esc(sg.head.pos)}<br/>หัวหน้าเจ้าหน้าที่</div></div>
</section>`;

  return { appoint, price, agree, report, inspect, winner, result, order, summary };
}

const DOC_LABELS = (k: Kind): [DocKey, string][] => [
  ['appoint', 'บันทึกขออนุมัติแต่งตั้งผู้กำหนดราคากลาง'],
  ['price', 'ราคากลาง'],
  ['agree', 'ขอความเห็นชอบการกำหนดราคากลาง'],
  ['report', `รายงานขอ${k}`],
  ['inspect', 'คำสั่งแต่งตั้งผู้ตรวจรับพัสดุ'],
  ['winner', 'ประกาศผู้ชนะการเสนอราคา'],
  ['result', 'รายงานผลการพิจารณาและขออนุมัติสั่งซื้อสั่งจ้าง'],
  ['order', k === 'จ้าง' ? 'ใบสั่งจ้าง' : 'ใบสั่งซื้อ'],
  ['summary', `รายงานผลการพิจารณาจัด${k}`],
];
const ALL_KEYS: DocKey[] = ['appoint', 'price', 'agree', 'report', 'inspect', 'winner', 'result', 'order', 'summary'];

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

export default function PurchasePrintModal({ row, lines, items, vendors, staff, onClose }: { row: Row; lines: Row[]; items: Row[]; vendors: Row[]; staff: Row[]; onClose: () => void }) {
  const remarks = String(row.remarks ?? row.note ?? '');
  const meta = (label: string) => remarks.match(new RegExp(label + '\\s*:\\s*([^\\n]+)'))?.[1]?.trim() ?? '';
  const purchaseNo = meta('Purchase number ที่ระบุ') || String(row.purchase_number ?? row.order_number ?? row.doc_no ?? '');
  const orderDate = String(row.order_date ?? row.ordered_on ?? '').slice(0, 10);
  const metaDays = parseInt(meta('ระยะเวลาส่งมอบ'), 10);
  const metaExpected = meta('กำหนดส่งมอบ').slice(0, 10);

  const [S, setS] = useState<Settings>(loadSettings);
  const [docDate, setDocDate] = useState(orderDate);
  const [days, setDays] = useState<number>(Number.isFinite(metaDays) ? metaDays : 60);
  const [picked, setPicked] = useState<Set<DocKey>>(new Set(ALL_KEYS));
  const frameRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch { /* ignore */ }
  }, [S]);

  const vendor = vendors.find((v) => String(v.id) === String(row.vendor_id)) ?? { name: row.vendor_name };
  const poLines = lines.filter((l) => String(l.purchase_order_id) === String(row.id));
  const t = useMemo(() => {
    const rows = poLines.map((l) => {
      const item = items.find((x) => String(x.id) === String(l.item_id));
      const qty = Number(l.pack_qty ?? l.quantity ?? 0);
      const price = Number(l.unit_price ?? 0);
      return { name: String(item?.name ?? l.item_id ?? ''), qty, unit: 'Pack', price, amount: round3(qty * price) };
    });
    return calc(rows, S.vat);
  }, [poLines, items, S.vat]);

  const html = useMemo(() => {
    const expected = metaExpected && days === (Number.isFinite(metaDays) ? metaDays : -1) ? metaExpected : addDays(docDate, days);
    const pages = buildPages({
      S, t, vendor, days,
      no: `${ORG.docPrefix}/${thd(purchaseNo)}`,
      pn: thd(purchaseNo),
      dateTh: thDate(docDate),
      expectedTh: thDate(expected),
      projectCode: meta('รหัสโครงการ').replace('—', ''),
    });
    const body = ALL_KEYS.filter((k) => picked.has(k)).map((k) => pages[k]).join('\n');
    return `<!doctype html><html lang="th"><head><meta charset="utf-8"/><title>PURCHASE_BUNDLE_${esc(purchaseNo.replace('/', '_'))}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"/><link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap" rel="stylesheet"/>
<style>${CSS}</style></head><body>${body || '<div style="padding:40px;text-align:center">เลือกเอกสารอย่างน้อย ๑ รายการ</div>'}</body></html>`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [S, t, vendor, days, docDate, picked, purchaseNo]);

  const doPrint = () => {
    const win = frameRef.current?.contentWindow;
    if (!win) return;
    const old = document.title;
    document.title = `PURCHASE_BUNDLE_${purchaseNo.replace('/', '_')}`;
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
      {key !== 'director' && <input style={{ ...inp, marginTop: 4 }} value={S.signers[key].pos} onChange={(e) => setSigner(key, { pos: e.target.value })} placeholder="ตำแหน่ง" />}
    </div>
  );
  const labels = DOC_LABELS(S.kind);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="modal" style={{ width: '97vw', maxWidth: 1400, height: '94vh', maxHeight: '94vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div className="modal-actions" style={{ justifyContent: 'space-between', marginTop: 0, marginBottom: 8 }}>
          <strong>พิมพ์ใบจัดซื้อ · {purchaseNo || row.id}</strong>
          <div className="simple-actions">
            <button className="action-btn action-primary" onClick={doPrint}><Printer size={14} />พิมพ์ / บันทึก PDF</button>
            <button className="action-btn" onClick={onClose}><X size={14} />ปิด</button>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '340px 1fr', gap: 12, flex: 1, minHeight: 0 }}>
          <div style={{ overflow: 'auto', paddingRight: 6 }}>
            <label style={lbl}>ประเภท</label>
            <select style={inp} value={S.kind} onChange={(e) => { const k = e.target.value as Kind; setS((s) => ({ ...s, kind: k, subject: s.subject === SUBJECT_DEFAULT[s.kind] ? SUBJECT_DEFAULT[k] : s.subject })); }}>
              <option value="ซื้อ">จัดซื้อ (ใบสั่งซื้อ)</option>
              <option value="จ้าง">จัดจ้าง (ใบสั่งจ้าง)</option>
            </select>
            <label style={lbl}>ชื่อโครงการ / เรื่อง</label>
            <input style={inp} value={S.subject} onChange={(e) => setS({ ...S, subject: e.target.value })} />
            <label style={lbl}>เหตุผลความจำเป็น</label>
            <textarea style={inp} rows={3} value={S.reason} onChange={(e) => setS({ ...S, reason: e.target.value })} />
            <label style={lbl}>วันที่เอกสาร</label>
            <input style={inp} type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} />
            <label style={lbl}>ส่งมอบภายใน (วัน)</label>
            <input style={inp} type="number" min={0} value={days} onChange={(e) => setDays(Number(e.target.value))} />
            <label style={lbl}>ราคาในใบสั่งซื้อ</label>
            <select style={inp} value={S.vat} onChange={(e) => setS({ ...S, vat: e.target.value as Vat })}>
              <option value="included">รวมภาษีมูลค่าเพิ่ม ๗% แล้ว</option>
              <option value="excluded">ยังไม่รวมภาษีมูลค่าเพิ่ม (บวกเพิ่ม ๗%)</option>
              <option value="none">ไม่มีภาษีมูลค่าเพิ่ม</option>
            </select>
            <label style={lbl}>ระยะเวลารับประกัน</label>
            <input style={inp} value={S.warranty} onChange={(e) => setS({ ...S, warranty: e.target.value })} />
            <label style={lbl}>ลักษณะธุรกิจผู้ขาย (ต่อท้ายชื่อในประกาศ)</label>
            <input style={inp} value={S.vendorTag} onChange={(e) => setS({ ...S, vendorTag: e.target.value })} />
            {signerBlock('officer', 'เจ้าหน้าที่ (ผู้เสนอเรื่อง)')}
            {signerBlock('inspector', 'ผู้กำหนดราคากลาง / ผู้ตรวจรับพัสดุ')}
            {signerBlock('head', 'หัวหน้าเจ้าหน้าที่ (พัสดุ)')}
            {signerBlock('director', 'ผู้อำนวยการ (ปฏิบัติราชการแทนผู้ว่าฯ)')}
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