// ใบสั่งซื้อ/จ้าง (A4 แนวตั้ง) — พิมพ์ผ่าน iframe ซ่อน ไม่พึ่ง CSS ของแอป
type Row = Record<string, any>;

// ข้อความคงที่ตามแบบฟอร์ม แก้ได้ที่นี่
const REF_PREFIX = 'ขก 0033.36.1';
const OFFICER = { name: 'นายสันติ์ เกตดี', position: 'นักเทคนิคการแพทย์ชำนาญการ' };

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

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]);
const fmt = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 3 });


export function printPurchaseOrderSlip(row: Row, lines: Row[], items: Row[], vendors: Row[]) {
  const docLines = lines.filter((l) => String(l.purchase_order_id) === String(row.id)).map((l) => {
    const item = items.find((x) => String(x.id) === String(l.item_id));
    const qty = Number(l.pack_qty ?? l.quantity ?? 0);
    const price = Number(l.unit_price ?? 0);
    return { name: item?.name ?? String(l.item_id), qty, price, amount: Math.round(qty * price * 1000) / 1000 };
  });
  const total = Math.round(docLines.reduce((s, l) => s + l.amount, 0) * 1000) / 1000;
  const vendor = vendors.find((x) => String(x.id) === String(row.vendor_id))?.name ?? row.vendor_name ?? '..................';
  const d = row.ordered_on ? new Date(String(row.ordered_on).slice(0, 10) + 'T00:00:00') : null;
  const date = d ? d.toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' }) : '....................';
  const fy = Number(row.fiscal_year) || (d ? d.getFullYear() + 543 + (d.getMonth() >= 9 ? 1 : 0) : '');
  const docNo = String(row.doc_no ?? '');
  const orderNo = docNo.includes('/') || !fy ? docNo : `${docNo}/${fy}`;
  const monthYear = d
    ? `ประจำเดือน ${d.toLocaleDateString('th-TH', { year: 'numeric', month: 'long' })}`
    : 'ประจำเดือน ....................';
  const rows = docLines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.name)}</td><td>${l.qty.toLocaleString('en-US')}</td><td>${fmt(l.price)}</td><td>${fmt(l.amount)}</td></tr>`).join('');
  const html = `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>ใบสั่งซื้อ ${esc(orderNo)}</title>


<style>
@import url('https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap');
@page{size:A4 portrait;margin:12mm 13mm}
body{margin:0;font-family:'TH Sarabun New','Sarabun',sans-serif;font-size:15pt;line-height:1.45;color:#000}
h1{font-size:15pt;font-weight:400;text-align:center;margin:6mm 0 9mm}
.head{display:flex;justify-content:space-between}
.org{width:62mm}
.date{margin:8mm 0 4mm 56%}
.indent{margin:4mm 0 6mm 14mm}
table{width:100%;border-collapse:collapse;font-family:'TH Sarabun New',Arial,'Sarabun',sans-serif;font-size:13pt}
th,td{border:1px solid #000;padding:1px 2px;text-align:left;vertical-align:top}
tr{page-break-inside:avoid}
th,td{text-align:center}
td:nth-child(2){text-align:left}
.cols{display:flex;gap:8mm;margin-top:10mm;page-break-inside:avoid}
.terms{width:47%;font-size:10.5pt;padding-left:3mm}
.terms b{font-weight:400;font-size:12pt}
.signs{flex:1;text-align:center}
.signs>div{margin-bottom:9mm}
.note{margin-top:20mm;font-size:10pt;page-break-inside:avoid}
.page-break {
  break-before: page;
  page-break-before: always;
}
  /* บังคับความสูงขั้นต่ำทุกแถว */
tr {
  height: 8mm;
}

/* หรือกำหนดแยกเฉพาะแถวหัวตาราง / แถวเนื้อหา */
th {
  height: 9mm;
}
td {
  height: 5mm;
  vertical-align: middle; /* จัดข้อความให้อยู่กึ่งกลางแนวตั้ง */
}
</style>

</head><body>
<h1>ใบสั่งซื้อ/จ้าง</h1>
<div class="head"><div>ที่ ${REF_PREFIX}/ ${esc(orderNo)}</div>
<div class="org">โรงพยาบาลน้ำพอง<br />122/2 ถ. มิตรภาพ อำเภอน้ำพอง<br />จังหวัดขอนแก่น โทร. 40310</div></div>
<div class="date">วันที่&nbsp;&nbsp; ${date}</div>
<div>เรียน ผู้จัดการ&nbsp; ${esc(vendor)}</div>
<div class="indent">โรงพยาบาลน้ำพอง ขอจัดซื้อ/จ้าง รายการต่อไปนี้</div>
<table><colgroup><col style="width:10%"><col style="width:43%"><col style="width:15%"><col style="width:16%"><col style="width:16%"></colgroup>
<thead><tr><th>ลำดับที่</th><th>รายการ</th><th>จำนวน (Pack)</th><th>ราคา/Pack (บาท)</th><th>ราคารวม (บาท)</th></tr></thead><tbody>${rows}</tbody></table>
<div>รวม&nbsp; ${docLines.length} รายการ เป็นเงิน ${fmt(total)}&nbsp; บาท (${bahtText(total)})</div>
<div class="cols"><div class="terms"><b>เงื่อนไขในการสั่งซื้อ/จ้าง</b><br />
1.กำหนดส่ง มอบภายใน 60 วัน นับแต่วันที่ได้รับใบสั่งนี้<br />
ส่งมอบวันที่ &nbsp;. นับจากผู้ขาย/ผู้รับจ้างได้รับใบสั่ง<br />
2. สถานที่ส่งมอบ ณ โรงพยาบาลน้ำพอง<br />
3. ระยะเวลารับประกัน 1 ปี นับแต่วันที่โรงพยาบาลน้ำพองได้ตรวจรับไว้<br />
4. สงวนสิทธิ์ค่าปรับในการส่งมอบเกินเวลาที่กำหนด คิดเป็นรายวัน ดังนี้<br />
4.1 ซื้อ ในอัตราร้อยละ 0.2 ของราคาพัสดุ ที่ยังไม่ได้รับมอบ<br />
4.2 จ้าง ในอัตราร้อยละ 0.1 ของราคางานจ้าง แต่จะต้องไม่ต่ำกว่า วันละ 100 บาท</div>
<div class="signs">
<div>ลงชื่อ .............................. เจ้าหน้าที่พัสดุ<br />(${OFFICER.name})<br />${OFFICER.position}</div>
<div>ลงชื่อ .........................หัวหน้าเจ้าหน้าที่พัสดุ<br />(${'&nbsp;'.repeat(40)})</div>
<div>ลงชื่อ .............................. ผู้ขาย</div></div></div>
<div class="note">หมายเหตุ&nbsp; 1. บริษัท, ห้างร้าน ต้องส่งใบสั่งซื้อมาพร้อมกับใบส่งของทุกครั้ง หากไม่ส่งมา รพ. ไม่รับผิดชอบของที่สั่ง<br />
2. กรณี จ้างทำของ ให้ปิดอากรแสตมป์ 1 บาท ต่อค่าจ้าง 1,000 บาท ค่าอากรแสตมป์ ที่มีจำนวนไม่ถึง 1 บาท หรือเศษของบาท ได้รับการยกเว้นอากร<br />ตามพระราชกฤษฎี (ฉบับที่ 10) พ.ศ. 2500 มาตรา 6 (11)</div>

// แบบตรวจรับเช่าเครื่อง 
<h1 class="page-break">โรงพยาบาลน้ำพอง <br/>สรุปจำนวนการตรวจวิเคราะห์ <br /> ${monthYear}</h1>
<table><colgroup><col style="width:10%"><col style="width:43%"><col style="width:15%"><col style="width:16%"><col style="width:16%"></colgroup>
<thead><tr><th>ลำดับที่</th><th>รายการ</th><th>จำนวน (ราย)</th><th>ราคาต่อหน่วย(บาท)</th><th>ราคารวม (บาท)</th></tr></thead><tbody>${rows}</tbody></table>
<div>รวม&nbsp; ${docLines.length} รายการ เป็นเงิน ${fmt(total)}&nbsp; บาท (${bahtText(total)})</div>

<div class="cols"><div class="terms"><b></b></div>
<div class="signs">
<div>ลงชื่อ .............................. เจ้าหน้าที่พัสดุ<br />(${OFFICER.name})<br />${OFFICER.position}</div>

</body></html>`;

  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0';
  document.body.appendChild(frame);
  const win = frame.contentWindow!;
  const doc = frame.contentDocument!;

  doc.open(); doc.write(html); doc.close();
  // ต้องผูก event หลัง doc.open() เพราะ open() จะล้าง handler ของหน้าต่างทิ้ง
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    win.focus();
    win.print();
    setTimeout(() => frame.remove(), 60000);
  };
  const trigger = () => { void doc.fonts.ready.then(go, go); };
  if (doc.readyState === 'complete') trigger(); else win.addEventListener('load', trigger);
  
}