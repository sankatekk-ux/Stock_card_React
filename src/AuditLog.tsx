import { useState } from 'react';
import { History, MessageSquare, X } from 'lucide-react';
import { supabase } from './lib/supabase';

type Row = Record<string, any>;
export type AuditAction = 'DELETE' | 'CANCEL' | 'REVERSE' | 'NOTE';

export const AUDIT_LABEL: Record<string, string> = { DELETE: 'ลบ', CANCEL: 'ยกเลิก', REVERSE: 'กลับรายการ', NOTE: 'หมายเหตุ' };

// ชื่อ/เลขที่ที่ใช้แสดงในประวัติ (บันทึกไว้ ณ เวลาที่ลบ เพื่อให้รู้ว่าลบรายการอะไรแม้รายการถูกซ่อนแล้ว)
export const recordLabel = (row: Row) => String(row.doc_no ?? row.code ?? row.name ?? row.full_name ?? row.id ?? '');

const fmtDateTime = (v?: string | null) => (v ? new Date(v).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

/** บันทึกเหตุผลการลบ/ยกเลิกลงตาราง record_audit_log — คืนค่า null เมื่อสำเร็จ หรือข้อความ error */
export async function logRecordAudit(p: { entity: string; recordId: string; label: string; action: AuditAction; reason: string }): Promise<string | null> {
  try {
    const { data: u } = await supabase.auth.getUser();
    const user = u?.user;
    const { error } = await supabase.from('record_audit_log').insert({
      entity: p.entity,
      record_id: p.recordId,
      record_label: p.label || null,
      action: p.action,
      reason: p.reason.trim(),
      actor_email: user?.email ?? null,
      actor_name: (user?.user_metadata as Row | undefined)?.full_name ?? (user?.user_metadata as Row | undefined)?.name ?? null,
    });
    return error ? error.message : null;
  } catch (e) {
    return e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ';
  }
}

/** ความเห็นล่าสุดของรายการ (logs ต้องเรียงใหม่→เก่า ซึ่ง App โหลดมาแบบนี้อยู่แล้ว) */
export const latestAuditNote = (logs: Row[] | undefined, entity: string, recordId: string) =>
  (logs ?? []).find((l) => l.entity === entity && String(l.record_id) === String(recordId));

const QUICK_REASONS = ['บันทึกผิดพลาด', 'บันทึกซ้ำ', 'ผู้ขายยกเลิก/คืนสินค้า', 'ข้อมูลไม่ถูกต้อง แก้ไขแล้วบันทึกใหม่'];

/** กล่องกรอกเหตุผล (บังคับ) ก่อนลบ/ยกเลิก */
export function ReasonDialog({ title, subtitle, hint, confirmLabel, danger = false, busy = false, onConfirm, onClose }: {
  title: string; subtitle?: string; hint?: string; confirmLabel: string; danger?: boolean; busy?: boolean;
  onConfirm: (reason: string) => void; onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const ok = reason.trim().length >= 3;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <section className="modal" style={{ maxWidth: 520, width: '94vw' }}>
        <div className="modal-actions" style={{ justifyContent: 'space-between', marginTop: 0, marginBottom: 8 }}>
          <strong>{title}</strong>
          <button type="button" className="action-btn" onClick={onClose} disabled={busy}><X size={14} />ปิด</button>
        </div>
        {subtitle && <div style={{ fontWeight: 700, marginBottom: 4 }}>{subtitle}</div>}
        {hint && <div className="small-note" style={{ marginBottom: 8 }}>{hint}</div>}
        <label style={{ display: 'block', fontSize: 13, fontWeight: 650, margin: '6px 0 4px' }}>เหตุผล / ความเห็น *</label>
        <textarea autoFocus rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="เช่น บันทึกผิดพลาด / ซ้ำกับเลขที่ …" style={{ width: '100%', padding: 10, border: '1px solid #d4ded7', borderRadius: 8, font: 'inherit' }} />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '8px 0 12px' }}>
          {QUICK_REASONS.map((q) => <button key={q} type="button" className="action-btn" style={{ padding: '4px 9px', fontSize: 12.5 }} onClick={() => setReason(q)}>{q}</button>)}
        </div>
        <div className="simple-actions" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="action-btn" onClick={onClose} disabled={busy}>ไม่ดำเนินการ</button>
          <button type="button" className={danger ? 'action-btn danger-action' : 'action-btn action-primary'} disabled={!ok || busy}
            style={danger ? { background: '#b42318', color: '#fff', borderColor: '#b42318' } : undefined}
            onClick={() => onConfirm(reason.trim())}>{busy ? 'กำลังบันทึก…' : confirmLabel}</button>
        </div>
      </section>
    </div>
  );
}

/** แสดงความเห็นใต้สถานะของเอกสาร + ปุ่มใส่เหตุผลสำหรับเอกสารที่ยกเลิก/กลับรายการแล้วแต่ยังไม่มีความเห็น */
export function AuditNote({ logs, entity, row, onAdd }: { logs?: Row[]; entity: string; row: Row; onAdd?: (row: Row) => void }) {
  const n = latestAuditNote(logs, entity, String(row.id));
  if (n) {
    return (
      <div className="audit-note" title={`${fmtDateTime(n.created_at)} · ${n.actor_name || n.actor_email || ''}`}>
        <MessageSquare size={12} /> {AUDIT_LABEL[n.action] ?? n.action}: {n.reason}
        <small> · {n.actor_name || n.actor_email || '—'} · {fmtDateTime(n.created_at)}</small>
      </div>
    );
  }
  if (onAdd && ['CANCELLED', 'REVERSED'].includes(String(row.status ?? '').toUpperCase())) {
    return <button type="button" className="audit-add" onClick={() => onAdd(row)}><MessageSquare size={12} /> ใส่เหตุผลที่{String(row.status).toUpperCase() === 'REVERSED' ? 'กลับรายการ' : 'ยกเลิก'}</button>;
  }
  return null;
}

/** ประวัติรายการที่ถูกลบ/ยกเลิก ของหน้านั้น ๆ */
export function AuditHistoryPanel({ entity, logs, ready }: { entity: string; logs: Row[]; ready: boolean }) {
  const rows = logs.filter((l) => l.entity === entity);
  return (
    <details className="card data-card" style={{ marginTop: 14 }} open={rows.length > 0 && rows.length <= 5}>
      <summary style={{ cursor: 'pointer', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
        <History size={15} /> ประวัติการลบ / ยกเลิก ({ready ? rows.length : '—'})
      </summary>
      {!ready ? (
        <div className="small-note" style={{ marginTop: 10 }}>ยังไม่ได้สร้างตาราง record_audit_log — รันไฟล์ RECORD_AUDIT_LOG.sql ใน Supabase ก่อน จึงจะเก็บและแสดงเหตุผลได้</div>
      ) : rows.length === 0 ? (
        <div className="small-note" style={{ marginTop: 10 }}>ยังไม่มีรายการที่ถูกลบหรือยกเลิกในหน้านี้</div>
      ) : (
        <div className="table-wrap" style={{ marginTop: 10 }}>
          <table className="data-table">
            <thead><tr><th>วันเวลา</th><th>การดำเนินการ</th><th>รายการ</th><th>เหตุผล / ความเห็น</th><th>ผู้ดำเนินการ</th></tr></thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(l.created_at)}</td>
                  <td><span className="status-chip">{AUDIT_LABEL[l.action] ?? l.action}</span></td>
                  <td>{l.record_label || l.record_id}</td>
                  <td style={{ whiteSpace: 'normal' }}>{l.reason}</td>
                  <td>{l.actor_name || l.actor_email || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}