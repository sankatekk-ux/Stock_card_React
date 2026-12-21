import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Check, RefreshCw, Save, Trash2 } from 'lucide-react';
import { AuthContext, type AppProfile, type Role } from './AuthGate';
import { supabase } from './lib/supabase';

type UserRow = AppProfile & { created_at: string; approved_at: string | null };
type Dept = { id: string; name: string };
const roleLabel: Record<Role, string> = { pending: 'รออนุมัติ', user: 'User', admin: 'Admin' };

export function UsersAdminPage() {
  const auth = useContext(AuthContext);
  const [rows, setRows] = useState<UserRow[]>([]);
  const [depts, setDepts] = useState<Dept[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Partial<UserRow>>>({});
  const [filter, setFilter] = useState<'all' | Role>('all');
  const [busyId, setBusyId] = useState('');
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    const [u, d] = await Promise.all([
      supabase.from('app_users').select('*').order('created_at', { ascending: false }),
      supabase.rpc('app_public_departments'),
    ]);
    if (u.error) setMsg(u.error.message);
    setRows((u.data ?? []) as UserRow[]);
    setDepts((d.data ?? []) as Dept[]);
    setDrafts({});
  }, []);
  useEffect(() => { void load(); }, [load]);

  const deptName = useMemo(() => new Map(depts.map((d) => [String(d.id), d.name])), [depts]);
  const pendingCount = rows.filter((r) => r.role === 'pending').length;
  const view = rows.filter((r) => filter === 'all' || r.role === filter);

  const val = <K extends keyof UserRow>(r: UserRow, k: K) => (drafts[r.id]?.[k] ?? r[k]) as UserRow[K];
  const patch = (id: string, p: Partial<UserRow>) => setDrafts((s) => ({ ...s, [id]: { ...s[id], ...p } }));

  const save = async (r: UserRow, override?: Partial<UserRow>) => {
    const next = { ...r, ...drafts[r.id], ...override };
    if (next.role === 'user' && !next.department_id) { setMsg('สิทธิ User ต้องระบุหน่วยงาน'); return; }
    setBusyId(r.id); setMsg('');
    const { error } = await supabase.rpc('app_admin_set_user', {
      p_user_id: r.id, p_role: next.role, p_department_id: next.department_id || null,
      p_is_active: next.is_active, p_first_name: next.first_name, p_last_name: next.last_name,
      p_position: next.position || null,
    });
    setBusyId('');
    if (error) { setMsg(error.message); return; }
    setMsg(`บันทึกสิทธิของ ${next.username} แล้ว`);
    if (r.id === auth?.profile?.id) await auth?.reloadProfile();
    await load();
  };

  const remove = async (r: UserRow) => {
    if (!window.confirm(`ลบผู้ใช้ "${r.username}" ถาวร?`)) return;
    const { error } = await supabase.rpc('app_admin_delete_user', { p_user_id: r.id });
    if (error) { setMsg(error.message); return; }
    setMsg(`ลบ ${r.username} แล้ว`);
    await load();
  };

  return <section className="users-admin">
    <div className="users-toolbar">
      <div className="users-filter">
        {(['all', 'pending', 'user', 'admin'] as const).map((f) =>
          <button key={f} className={filter === f ? 'active' : ''} onClick={() => setFilter(f)}>
            {f === 'all' ? 'ทั้งหมด' : roleLabel[f]}{f === 'pending' && pendingCount > 0 ? ` (${pendingCount})` : ''}
          </button>)}
      </div>
      <button onClick={() => void load()}><RefreshCw size={15} /> รีเฟรช</button>
    </div>
    {msg && <div className="users-msg">{msg}</div>}

    <div className="users-table-wrap">
      <table className="users-table">
        <thead><tr>
          <th>Username</th><th>ชื่อ</th><th>นามสกุล</th><th>ตำแหน่ง</th><th>หน่วยงาน</th>
          <th>สิทธิ</th><th>ใช้งาน</th><th>สมัครเมื่อ</th><th></th>
        </tr></thead>
        <tbody>
          {view.map((r) => {
            const dirty = Boolean(drafts[r.id]);
            const isMe = r.id === auth?.profile?.id;
            return <tr key={r.id} className={r.role === 'pending' ? 'row-pending' : ''}>
              <td><strong>{r.username}</strong>{isMe && <small> (คุณ)</small>}</td>
              <td><input value={val(r, 'first_name')} onChange={(e) => patch(r.id, { first_name: e.target.value })} /></td>
              <td><input value={val(r, 'last_name')} onChange={(e) => patch(r.id, { last_name: e.target.value })} /></td>
              <td><input value={val(r, 'position') ?? ''} onChange={(e) => patch(r.id, { position: e.target.value })} /></td>
              <td>
                <select value={val(r, 'department_id') ?? ''} onChange={(e) => patch(r.id, { department_id: e.target.value || null })}>
                  <option value="">— ไม่ระบุ —</option>
                  {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </td>
              <td>
                <select value={val(r, 'role')} onChange={(e) => patch(r.id, { role: e.target.value as Role })}>
                  <option value="pending">รออนุมัติ</option>
                  <option value="user">User</option>
                  <option value="admin">Admin</option>
                </select>
              </td>
              <td><input type="checkbox" checked={val(r, 'is_active')} onChange={(e) => patch(r.id, { is_active: e.target.checked })} /></td>
              <td>{new Date(r.created_at).toLocaleDateString('th-TH')}</td>
              <td className="users-actions">
                {r.role === 'pending' && !dirty &&
                  <button title="อนุมัติเป็น User" disabled={busyId === r.id || !r.department_id}
                    onClick={() => void save(r, { role: 'user' })}><Check size={15} /> อนุมัติ</button>}
                <button title="บันทึก" disabled={!dirty || busyId === r.id} onClick={() => void save(r)}><Save size={15} /></button>
                {!isMe && <button title="ลบ" className="danger" onClick={() => void remove(r)}><Trash2 size={15} /></button>}
              </td>
            </tr>;
          })}
          {view.length === 0 && <tr><td colSpan={9} className="users-empty">ไม่มีข้อมูล</td></tr>}
        </tbody>
      </table>
    </div>
    <p className="auth-muted">หน่วยงานที่แสดง: {deptName.size} หน่วยงาน · User จะเห็นเฉพาะใบเบิกและรายงานของหน่วยงานที่กำหนด</p>
  </section>;
}

