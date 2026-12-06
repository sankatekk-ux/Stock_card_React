import { createClient } from '@supabase/supabase-js';

// ใช้ publishable key ที่ผู้ใช้ให้ ซึ่งออกแบบให้ส่งไปยังเบราว์เซอร์ได้; สิทธิ์จริงต้องถูกจำกัดด้วย RLS
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://ublmwnjohlwqdxnsnjdy.supabase.co';
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_hacQvUmwAcU_uH-h6P0PtQ_bZJwMqUi';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

export type ConnectionState = 'checking' | 'ready' | 'permission' | 'error';

export async function checkSupabase(): Promise<{ state: ConnectionState; message: string; rowCount?: number }> {
  const { data, error } = await supabase.from('inventory_balances').select('item_id,warehouse_id,on_hand_qty,available_qty,updated_at').limit(1);
  if (!error) return { state: 'ready', message: 'อ่านยอดคงคลังสาธารณะที่ไม่ระบุตัวบุคคลได้', rowCount: data?.length ?? 0 };
  if (error.code === '42501' || /permission denied|row.level security/i.test(error.message)) {
    return { state: 'permission', message: 'คีย์ใช้งานได้ แต่สิทธิ์อ่าน inventory_balances ยังไม่อนุญาต (ตรวจ GRANT และ RLS)' };
  }
  if (error.code === 'PGRST205' || /could not find the table/i.test(error.message)) {
    return { state: 'error', message: 'ไม่พบตาราง inventory_balances ใน schema ที่เปิดให้ API เข้าถึง' };
  }
  return { state: 'error', message: error.message };
}
