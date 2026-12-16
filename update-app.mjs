import fs from 'node:fs';
import path from 'node:path';

const candidates = ['src/App.tsx', 'App.tsx'];
const target = candidates.find((p) => fs.existsSync(path.resolve(p)));

if (!target) {
  console.error('ไม่พบไฟล์ src/App.tsx หรือ App.tsx ในโฟลเดอร์ปัจจุบัน');
  process.exit(1);
}

const fullPath = path.resolve(target);
let code = fs.readFileSync(fullPath, 'utf8').replace(/\r\n/g, '\n');

if (code.includes('performIssueStatusChange')) {
  console.log('ไฟล์ ' + target + ' ถูกอัปเดตไว้เรียบร้อยแล้ว');
  process.exit(0);
}

const patches = [
  [
    `  const [noteTarget, setNoteTarget] = useState<{ page: Page; row: Row } | null>(null);`,
    `  const [noteTarget, setNoteTarget] = useState<{ page: Page; row: Row } | null>(null);
  const [issueConfirmTarget, setIssueConfirmTarget] = useState<{ action: 'unapprove' | 'cancel' | 'reverse'; row: Row } | null>(null);`,
  ],
  [
    `    finally { setBusy(false); }
  }
  const groupNames = [...new Set((auth?.isLoggedIn ? nav : nav.filter((entry) => entry.key === 'stock')).map((entry) => entry.group))];`,
    `    finally { setBusy(false); }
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
  const groupNames = [...new Set((auth?.isLoggedIn ? nav : nav.filter((entry) => entry.key === 'stock')).map((entry) => entry.group))];`,
  ],
  [
    `{activePage === 'issues' && <DocumentTable page="issues" rows={filteredRows('app_issues')} onOpen={(row) => setPrintDoc({kind:'issue',row})} onPrint={() => window.print()} onIssueAction={issueAction} onEdit={(row)=>setEditingRecord({page:'issues',row})}`,
    `{activePage === 'issues' && <DocumentTable page="issues" rows={filteredRows('app_issues')} onOpen={(row) => setPrintDoc({kind:'issue',row})} onPrint={() => window.print()} onIssueAction={issueAction} onIssueStatusAction={(action, row) => setIssueConfirmTarget({ action, row })} onEdit={(row)=>setEditingRecord({page:'issues',row})}`,
  ],
  [
    `confirmLabel="บันทึกเหตุผล" busy={busy} onConfirm={(reason)=>void saveAuditNote(reason)} onClose={()=>setNoteTarget(null)}/>}`,
    `confirmLabel="บันทึกเหตุผล" busy={busy} onConfirm={(reason)=>void saveAuditNote(reason)} onClose={()=>setNoteTarget(null)}/>}
    {issueConfirmTarget && <ReasonDialog title={issueConfirmTarget.action === 'unapprove' ? 'ย้อนใบเบิกกลับเป็นฉบับร่าง' : issueConfirmTarget.action === 'cancel' ? 'ยกเลิกใบเบิกจ่าย' : 'กลับรายการใบเบิกจ่าย (คืนยอดคลัง)'} subtitle={'ใบเบิกจ่าย · ' + recordLabel(issueConfirmTarget.row)} hint={issueConfirmTarget.action === 'unapprove' ? 'สถานะจะกลับเป็น DRAFT เพื่อแก้ไขหรือลบได้ (ยอดคลังยังไม่เปลี่ยนแปลง)' : issueConfirmTarget.action === 'cancel' ? 'ใบเบิกจะเปลี่ยนเป็นสถานะยกเลิก และไม่สามารถจ่ายของได้อีก' : 'ระบบจะคืนยอดคงคลัง คืนยอด Lot และบันทึกรายการกลับรายการใน Stock Card โดยอัตโนมัติ'} confirmLabel={issueConfirmTarget.action === 'unapprove' ? 'ยืนยันย้อนเป็นร่าง' : issueConfirmTarget.action === 'cancel' ? 'ยืนยันยกเลิก' : 'ยืนยันกลับรายการ'} danger={issueConfirmTarget.action !== 'unapprove'} busy={busy} onConfirm={(reason) => void performIssueStatusChange(reason)} onClose={() => setIssueConfirmTarget(null)}/>}`,
  ],
  [
    `function DocumentTable({ page, rows, onOpen, onPrintPurchase, onPrintBundle, onPrintBundleV2, onPrintReceipt, onPrint, onIssueAction, onEdit, onDelete, auditLogs, onAuditNote, busy=false }: { auditLogs?:Row[]; onAuditNote?:(row:Row)=>void; page:'orders'|'receipts'|'issues'; rows:Row[]; onOpen:(row:Row)=>void; onPrintPurchase?:(row:Row)=>void; onPrintBundle?:(row:Row)=>void; onPrintBundleV2?:(row:Row)=>void; onPrintReceipt?:(row:Row)=>void; onPrint:()=>void; onEdit:(row:Row)=>void; onDelete:(row:Row)=>void; onIssueAction?:(action:'approve'|'post',id:string)=>void; busy?:boolean }) {`,
    `function DocumentTable({ page, rows, onOpen, onPrintPurchase, onPrintBundle, onPrintBundleV2, onPrintReceipt, onPrint, onIssueAction, onIssueStatusAction, onEdit, onDelete, auditLogs, onAuditNote, busy=false }: { auditLogs?:Row[]; onAuditNote?:(row:Row)=>void; page:'orders'|'receipts'|'issues'; rows:Row[]; onOpen:(row:Row)=>void; onPrintPurchase?:(row:Row)=>void; onPrintBundle?:(row:Row)=>void; onPrintBundleV2?:(row:Row)=>void; onPrintReceipt?:(row:Row)=>void; onPrint:()=>void; onEdit:(row:Row)=>void; onDelete:(row:Row)=>void; onIssueAction?:(action:'approve'|'post',id:string)=>void; onIssueStatusAction?:(action:'unapprove'|'cancel'|'reverse',row:Row)=>void; busy?:boolean }) {`,
  ],
  [
    `{page==='issues'&&row.status==='DRAFT'&&<button disabled={busy} onClick={()=>onIssueAction?.('approve',String(row.id))}>อนุมัติ</button>}{page==='issues'&&row.status==='APPROVED'&&<button disabled={busy} onClick={()=>onIssueAction?.('post',String(row.id))}>จ่ายของ</button>}`,
    `{page==='issues'&&row.status==='DRAFT'&&<button disabled={busy} onClick={()=>onIssueAction?.('approve',String(row.id))}>อนุมัติ</button>}{page==='issues'&&row.status==='APPROVED'&&<><button disabled={busy} onClick={()=>onIssueAction?.('post',String(row.id))}>จ่ายของ</button><button disabled={busy} onClick={()=>onIssueStatusAction?.('unapprove',row)}>ย้อนเป็นร่าง</button><button disabled={busy} className="danger-action" onClick={()=>onIssueStatusAction?.('cancel',row)}>ยกเลิก</button></>}{page==='issues'&&row.status==='POSTED'&&<button disabled={busy} className="danger-action" onClick={()=>onIssueStatusAction?.('reverse',row)}>กลับรายการ</button>}`,
  ],
  [
    `    movements.forEach((m) => {
      if (m.kind !== 'issue') return;
      const qty = Number(m.qty_out ?? m.quantity_out ?? 0);
      if (!(qty > 0)) return;
      const iss = issueById.get(String(m.source_id || m.reference_id)) ?? issueByDoc.get(String(m.doc_no));
      if (!iss) return;`,
    `    movements.forEach((m) => {
      if (m.kind !== 'issue' || isCancelledMovement(m)) return;
      const qty = Number(m.qty_out ?? m.quantity_out ?? 0);
      if (!(qty > 0)) return;
      const iss = issueById.get(String(m.source_id || m.reference_id)) ?? issueByDoc.get(String(m.doc_no));
      if (!iss || ['CANCELLED', 'REVERSED'].includes(String(iss.status ?? '').toUpperCase())) return;`,
  ],
  [
    `{row.status==='APPROVED'?'อนุมัติแล้ว แต่ยังไม่จ่ายของ':row.status==='CANCELLED'?'ยกเลิก · ไม่มีการตัดยอดคลัง':'ฉบับร่าง · ยังไม่อนุมัติและยังไม่ตัดยอดคลัง'}`,
    `{row.status==='APPROVED'?'อนุมัติแล้ว แต่ยังไม่จ่ายของ':row.status==='CANCELLED'?'ยกเลิก · ไม่มีการตัดยอดคลัง':row.status==='REVERSED'?'กลับรายการแล้ว · คืนยอดคลังเรียบร้อยแล้ว':'ฉบับร่าง · ยังไม่อนุมัติและยังไม่ตัดยอดคลัง'}`,
  ],
];

patches.forEach(([findStr, replaceStr], idx) => {
  if (!code.includes(findStr)) {
    console.error('ไม่พบจุดแก้ไขที่ ' + (idx + 1));
    process.exit(1);
  }
  code = code.replace(findStr, replaceStr);
});

fs.writeFileSync(fullPath, code, 'utf8');
console.log('อัปเดตไฟล์ ' + target + ' ครบทั้ง ' + patches.length + ' จุดเรียบร้อยแล้ว');
