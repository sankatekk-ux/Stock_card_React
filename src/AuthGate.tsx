import { createContext, useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Clock, LogIn, LogOut, RefreshCw, UserPlus, X } from 'lucide-react';
import { supabase } from './lib/supabase';

export type Role = 'pending' | 'user' | 'admin';
export type AppProfile = {
  id: string; username: string; first_name: string; last_name: string;
  position: string | null; department_id: string | null; role: Role; is_active: boolean;
};

export type AuthState = {
  isLoggedIn: boolean;          // login แล้ว + ได้รับอนุมัติ
  isAdmin: boolean;
  role: Role | null;
  profile: AppProfile | null;
  departmentId: string | null;
  userEmail: string;            // คงชื่อเดิมไว้ให้โค้ดเก่าใช้ได้ (เก็บชื่อที่แสดง)
  displayName: string;
  openLogin: () => void;
  signOut: () => Promise<void>;
  reloadProfile: () => Promise<void>;
};

export const AuthContext = createContext<AuthState | null>(null);

const EMAIL_DOMAIN = 'labstock.local'; // เอาขีดล่างออกให้เหลือแค่นี้พอครับ


/** ถ้าผู้ใช้กรอกอีเมลจริง ใช้อีเมลนั้นเลย ถ้ากรอกชื่อผู้ใช้ จะแปลงเป็นอีเมลภายใน */
export async function usernameToEmail(username: string) {
  const norm = username.trim().toLowerCase();

  // กรอกเป็นอีเมลอยู่แล้ว เช่น sankatekk@gmail.com
  if (/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(norm)) {
    return norm;
  }

  // กรอกเป็นชื่อผู้ใช้ธรรมดา เช่น admin01 ให้เหลือเฉพาะ a-z และ 0-9
  const clean = Array.from(norm)
    .map((c) => (/[a-z0-9]/.test(c) ? c : `x${c.charCodeAt(0)}x`))
    .join('')
    .slice(0, 40);
  return `u${clean}@${EMAIL_DOMAIN}`;
}

export function AuthGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<AppProfile | null>(null);
  const [ready, setReady] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) { setProfile(null); return; }
    setProfileLoading(true);
    const { data } = await supabase.from('app_users').select('*').eq('id', s.user.id).maybeSingle();
    setProfile((data as AppProfile) ?? null);
    setProfileLoading(false);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      await loadProfile(data.session);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setTimeout(() => void loadProfile(s), 0); // กัน deadlock ของ supabase-js
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  useEffect(() => { if (session) setLoginOpen(false); }, [session]);

  const approved = !!profile && profile.is_active && (profile.role === 'user' || profile.role === 'admin');
  const displayName = profile ? `${profile.first_name} ${profile.last_name}`.trim() || profile.username : '';

  const signOut = useCallback(async () => { await supabase.auth.signOut(); setProfile(null); }, []);
  const reloadProfile = useCallback(async () => { await loadProfile(session); }, [loadProfile, session]);

  const value = useMemo<AuthState>(() => ({
    isLoggedIn: Boolean(session && approved),
    isAdmin: Boolean(session && approved && profile?.role === 'admin'),
    role: profile?.role ?? null,
    profile,
    departmentId: profile?.department_id ?? null,
    userEmail: displayName,
    displayName,
    openLogin: () => setLoginOpen(true),
    signOut,
    reloadProfile,
  }), [session, approved, profile, displayName, signOut, reloadProfile]);

  if (!ready || (session && profileLoading && !profile)) {
    return <div className="auth-center"><div className="auth-card">กำลังตรวจสอบสิทธิการใช้งาน...</div></div>;
  }

  if (session && !approved) {
    return <AuthContext.Provider value={value}>
      <PendingScreen profile={profile} onReload={reloadProfile} onSignOut={signOut} />
    </AuthContext.Provider>;
  }

  return <AuthContext.Provider value={value}>
    {children}
    {loginOpen && !session && <LoginModal onClose={() => setLoginOpen(false)} />}
  </AuthContext.Provider>;
}
export default AuthGate;

/* ---------------- หน้ารออนุมัติ ---------------- */
function PendingScreen({ profile, onReload, onSignOut }: { profile: AppProfile | null; onReload: () => Promise<void>; onSignOut: () => Promise<void> }) {
  const suspended = profile && !profile.is_active;
  return <div className="auth-center">
    <div className="auth-card">
      <Clock size={36} />
      <h2>{suspended ? 'บัญชีถูกระงับการใช้งาน' : 'รอ Admin อนุมัติสิทธิการใช้งาน'}</h2>
      {profile && <p><strong>{profile.first_name} {profile.last_name}</strong><br />
        ชื่อผู้ใช้: {profile.username}{profile.position ? ` · ${profile.position}` : ''}</p>}
      <p className="auth-muted">{suspended ? 'กรุณาติดต่อผู้ดูแลระบบ' : 'เมื่อได้รับอนุมัติแล้ว กด "ตรวจสอบอีกครั้ง" เพื่อเข้าใช้งาน'}</p>
      <div className="auth-actions">
        <button type="button" onClick={() => void onReload()}><RefreshCw size={16} /> ตรวจสอบอีกครั้ง</button>
        <button type="button" className="ghost" onClick={() => void onSignOut()}><LogOut size={16} /> ออกจากระบบ</button>
      </div>
    </div>
  </div>;
}

/* ---------------- ล็อกอิน / สมัครสมาชิก ---------------- */
function LoginModal({ onClose }: { onClose: () => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (mode === 'register' && departments.length === 0) {
      supabase.rpc('app_public_departments').then(({ data }) => setDepartments((data ?? []) as { id: string; name: string }[]));
    }
  }, [mode, departments.length]);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? '').trim();
    const username = get('username');
    const password = String(f.get('password') ?? '');
    if (!username) return setError('กรุณากรอกชื่อผู้ใช้');
    if (password.length < 6) return setError('รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร');

    setBusy(true);
    try {
      const email = await usernameToEmail(username);
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw new Error('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
      } else {
        if (password !== String(f.get('password2') ?? '')) throw new Error('ยืนยันรหัสผ่านไม่ตรงกัน');
        if (!get('first_name') || !get('last_name')) throw new Error('กรุณากรอกชื่อและนามสกุล');
        if (!get('department_id')) throw new Error('กรุณาเลือกหน่วยงาน');
        const { error } = await supabase.auth.signUp({
          email, password,
          options: { data: {
            username: username.toLowerCase(),
            first_name: get('first_name'), last_name: get('last_name'),
            position: get('position'), department_id: get('department_id'),
          } },
        });
        if (error) throw new Error(/registered|exists/i.test(error.message) ? 'ชื่อผู้ใช้นี้ถูกใช้แล้ว' : error.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return <div className="auth-backdrop" onMouseDown={onClose}>
    <form className="auth-card auth-form" onMouseDown={(e) => e.stopPropagation()} onSubmit={submit}>
      <button type="button" className="auth-close" onClick={onClose}><X size={18} /></button>
      <div className="auth-tabs">
        <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setError(''); }}>เข้าสู่ระบบ</button>
        <button type="button" className={mode === 'register' ? 'active' : ''} onClick={() => { setMode('register'); setError(''); }}>สมัครสมาชิก</button>
      </div>

      <label>ชื่อผู้ใช้ (Username) *<input name="username" autoComplete="username" required autoFocus /></label>
      <label>รหัสผ่าน *<input name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required /></label>

      {mode === 'register' && <>
        <label>ยืนยันรหัสผ่าน *<input name="password2" type="password" autoComplete="new-password" required /></label>
        <div className="auth-row">
          <label>ชื่อ *<input name="first_name" required /></label>
          <label>นามสกุล *<input name="last_name" required /></label>
        </div>
        <label>ตำแหน่ง<input name="position" /></label>
        <label>หน่วยงาน *
          <select name="department_id" required defaultValue="">
            <option value="" disabled>เลือกหน่วยงานเบิก</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
        <p className="auth-muted">หลังสมัคร ต้องรอ Admin อนุมัติสิทธิก่อนจึงจะใช้งานได้</p>
      </>}

      {error && <div className="auth-error">{error}</div>}
      <button type="submit" className="auth-submit" disabled={busy}>
        {mode === 'login' ? <><LogIn size={16} /> เข้าสู่ระบบ</> : <><UserPlus size={16} /> สมัครสมาชิก</>}
      </button>
    </form>
  </div>;
}