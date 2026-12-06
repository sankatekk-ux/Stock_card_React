import { createContext, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { ArrowRight, FlaskConical, LoaderCircle, LockKeyhole, LogIn, ShieldCheck, X } from 'lucide-react';
import { supabase } from './lib/supabase';

export const AuthContext = createContext<{
  userEmail: string;
  isLoggedIn: boolean;
  signOut: () => Promise<void>;
  openLogin: () => void;
} | null>(null);

export default function AuthGate({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setChecking(false);
    });
    void supabase.auth.getSession().then(({ data }) => {
      if (active) {
        setUser(data.session?.user ?? null);
        setChecking(false);
      }
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);

  const signOut = async () => {
    await supabase.auth.signOut();
    setUser(null);
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (signInError) setError(signInError.message === 'Invalid login credentials' ? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' : signInError.message);
    else setLoginOpen(false);
    setBusy(false);
  };

  const value = {
    userEmail: user?.email ?? '',
    isLoggedIn: Boolean(user),
    signOut,
    openLogin: () => { setError(''); setLoginOpen(true); },
  };
  return <AuthContext.Provider value={value}>
    {children}
    {checking && <div className="auth-check-chip"><LoaderCircle size={13} className="spin" />กำลังตรวจสอบสถานะ</div>}
    {loginOpen && <div className="auth-screen auth-overlay" onMouseDown={(e) => e.target === e.currentTarget && setLoginOpen(false)}><section className="auth-card login-dialog"><div className="login-dialog-top"><div className="auth-brand"><span className="auth-logo"><FlaskConical size={20} /></span><span>LAB<strong>STOCK</strong></span></div><button className="icon-button" onClick={() => setLoginOpen(false)} aria-label="ปิด"><X size={18} /></button></div><div className="auth-card-icon"><LockKeyhole size={20} /></div><div className="auth-heading"><h1>เข้าสู่ระบบเพื่อแก้ไขข้อมูล</h1><p>บุคคลทั่วไปดูข้อมูลคลังที่เปิดเผยได้โดยไม่ต้องล็อกอิน</p></div><form onSubmit={submit} className="auth-form"><label>อีเมล<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@organization.go.th" /></label><label>รหัสผ่าน<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="กรอกรหัสผ่าน" /></label>{error && <div className="auth-error">{error}</div>}<button className="auth-submit" type="submit" disabled={busy}>{busy ? <LoaderCircle size={16} className="spin" /> : <LogIn size={16} />}เข้าสู่ระบบ<ArrowRight size={15} /></button></form><div className="auth-security"><ShieldCheck size={15} /><span>ทุกบัญชีที่เข้าสู่ระบบได้รับสิทธิ์ตาม policy ของ Supabase</span></div><p className="auth-no-signup">ไม่มีสมัครสมาชิกสาธารณะ · เจ้าของ Supabase เป็นผู้เพิ่มบัญชี</p></section></div>}
  </AuthContext.Provider>;
}
