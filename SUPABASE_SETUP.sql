-- =============================================================
-- Supabase: เปิดดูยอดคลังสาธารณะ + ให้ผู้ใช้ที่ล็อกอินเขียนข้อมูล
-- =============================================================
-- ก่อนรัน: สำรองฐานข้อมูลและตรวจชื่อ table/column ให้ตรง schema จริง
-- ตรวจ RLS policies เดิมด้วย: policy แบบ permissive รวมสิทธิ์ด้วย OR; อย่าคิดว่า
-- policy ใหม่จะลบล้าง policy เดิม หากพบ policy anon ที่ไม่ตั้งใจ ให้ลบ/แก้ก่อน
-- เปิดไฟล์นี้ใน Supabase Dashboard > SQL Editor แล้วรันในฐานะเจ้าของโปรเจกต์
--
-- ผู้ไม่ล็อกอิน (anon): อ่านได้เฉพาะ item_id, warehouse_id, on_hand_qty,
-- reserved_qty, available_qty และ updated_at ใน inventory_balances
-- ผู้ล็อกอินทุกบัญชี (authenticated): CRUD ตารางงานที่ระบุไว้ด้านล่าง
-- audit_logs: ให้ authenticated อ่านได้ แต่ client แก้/ลบไม่ได้
-- ไม่เปิดชื่อ/เบอร์ผู้ติดต่อ ลายเซ็น อีเมล audit หรือต้นทุนให้สาธารณะ
-- ไม่ใช้ role admin แล้ว; ผู้ล็อกอินทุกบัญชีมีสิทธิ์ตาม policies ด้านล่าง
--
-- หมายเหตุ: direct write เข้า inventory_balances อาจทำให้ยอดไม่ตรงเอกสารรับ/จ่าย
-- เมื่อ schema เอกสารครบ ควรเปลี่ยนเป็น RPC transaction สำหรับรับเข้าและเบิกจ่าย
-- =============================================================

grant usage on schema public to anon, authenticated;

-- ยอดคงคลัง: public อ่านได้เฉพาะคอลัมน์ที่ไม่ใช่ข้อมูลระบุตัวบุคคล/ต้นทุน
alter table public.inventory_balances enable row level security;
revoke all on table public.inventory_balances from public, anon, authenticated;
revoke select (id, item_id, warehouse_id, on_hand_qty, reserved_qty, available_qty, average_unit_cost, inventory_value, last_movement_at, updated_at, updated_by)
  on table public.inventory_balances from public, anon;
revoke insert (id, item_id, warehouse_id, on_hand_qty, reserved_qty, available_qty, average_unit_cost, inventory_value, last_movement_at, updated_at, updated_by)
  on table public.inventory_balances from public, anon;
revoke update (id, item_id, warehouse_id, on_hand_qty, reserved_qty, available_qty, average_unit_cost, inventory_value, last_movement_at, updated_at, updated_by)
  on table public.inventory_balances from public, anon;
revoke references (id, item_id, warehouse_id, on_hand_qty, reserved_qty, available_qty, average_unit_cost, inventory_value, last_movement_at, updated_at, updated_by)
  on table public.inventory_balances from public, anon;
grant select (item_id, warehouse_id, on_hand_qty, reserved_qty, available_qty, updated_at)
  on table public.inventory_balances to anon;
grant select, insert, update, delete on table public.inventory_balances to authenticated;

drop policy if exists public_read_inventory_balances on public.inventory_balances;
create policy public_read_inventory_balances
  on public.inventory_balances for select to anon, authenticated
  using (true);
drop policy if exists signed_in_manage_inventory_balances on public.inventory_balances;
create policy signed_in_manage_inventory_balances
  on public.inventory_balances for all to authenticated
  using (true) with check (true);

-- ตารางที่มีใน CSV: anon ไม่มีสิทธิ์; ผู้ล็อกอินทุกคน CRUD ได้
-- departments, signatures และ actual counts เปิดให้เฉพาะ authenticated
do $$
declare
  v_table text;
  v_columns text;
  v_privilege text;
begin
  foreach v_table in array array[
    'actual_stock_counts',
    'departments',
    'issue_lines',
    'issue_lot_allocations',
    'issue_signatures'
  ] loop
    if to_regclass(format('public.%I', v_table)) is not null then
      execute format('alter table public.%I enable row level security', v_table);
      execute format('revoke all on table public.%I from public, anon, authenticated', v_table);
      select string_agg(format('%I', c.column_name), ', ') into v_columns
        from information_schema.columns c
        where c.table_schema = 'public' and c.table_name = v_table;
      foreach v_privilege in array array['select', 'insert', 'update', 'references'] loop
        execute format('revoke %s (%s) on table public.%I from public, anon', v_privilege, v_columns, v_table);
      end loop;
      execute format('grant select, insert, update, delete on table public.%I to authenticated', v_table);
      execute format('drop policy if exists signed_in_manage on public.%I', v_table);
      execute format(
        'create policy signed_in_manage on public.%I for all to authenticated using (true) with check (true)',
        v_table
      );
    end if;
  end loop;
end;
$$;

-- Audit trail: อ่านได้หลังล็อกอินเท่านั้น; client ไม่มีสิทธิ์ insert/update/delete
do $$
begin
  if to_regclass('public.audit_logs') is not null then
    alter table public.audit_logs enable row level security;
    revoke all on table public.audit_logs from public, anon, authenticated;
    revoke select (id, entity, record_id, action, reason, before_json, after_json, actor_email, created_at) on table public.audit_logs from public, anon;
    revoke insert (id, entity, record_id, action, reason, before_json, after_json, actor_email, created_at) on table public.audit_logs from public, anon;
    revoke update (id, entity, record_id, action, reason, before_json, after_json, actor_email, created_at) on table public.audit_logs from public, anon;
    revoke references (id, entity, record_id, action, reason, before_json, after_json, actor_email, created_at) on table public.audit_logs from public, anon;
    grant select on table public.audit_logs to authenticated;
    drop policy if exists signed_in_read_audit_logs on public.audit_logs;
    create policy signed_in_read_audit_logs
      on public.audit_logs for select to authenticated using (true);
  end if;
end;
$$;


-- =============================================================
-- LABSTOCK workflow tables (idempotent extension)
-- This section is additive: it does not alter or delete legacy data.
-- Run this complete file again in Supabase SQL Editor after reviewing it.
-- Public users receive only the safe app_public_stock view; all writes and
-- internal business data require an authenticated Supabase user.
-- =============================================================

create sequence if not exists public.app_po_doc_seq;
create sequence if not exists public.app_receipt_doc_seq;
create sequence if not exists public.app_issue_doc_seq;
create sequence if not exists public.app_opening_doc_seq;

do $$ begin
  create type public.app_stock_movement_kind as enum ('opening', 'receipt', 'issue');
exception when duplicate_object then null;
end $$;

create table if not exists public.app_items (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  category text,
  unit text not null,
  reorder_level numeric(14,4) not null default 0 check (reorder_level >= 0),
  description text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.app_vendors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  tax_id text,
  contact_name text,
  phone text,
  address text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.app_departments (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  contact_name text,
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.app_staff (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  job_title text,
  department_name text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.app_purchase_orders (
  id uuid primary key default gen_random_uuid(),
  doc_no text not null unique default ('PO-' || lpad((extract(year from current_date)::int + 543)::text,4,'0') || '-' || lpad(nextval('public.app_po_doc_seq')::text, 6, '0')),
  vendor_id uuid references public.app_vendors(id),
  vendor_name text not null,
  ordered_on date not null default current_date,
  status text not null default 'ordered' check (status in ('ordered','part_received','received','cancelled')),
  note text,
  created_by text not null default coalesce(auth.jwt()->>'email', 'authenticated-user'),
  created_at timestamptz not null default now()
);
create table if not exists public.app_purchase_order_lines (
  id uuid primary key default gen_random_uuid(),
  purchase_order_id uuid not null references public.app_purchase_orders(id) on delete cascade,
  item_id uuid not null references public.app_items(id),
  quantity numeric(14,4) not null check (quantity > 0),
  received_quantity numeric(14,4) not null default 0 check (received_quantity >= 0),
  unit_price numeric(14,2) not null default 0 check (unit_price >= 0),
  unique (purchase_order_id, item_id)
);
create table if not exists public.app_receipts (
  id uuid primary key default gen_random_uuid(),
  doc_no text not null unique default ('RCV-' || lpad((extract(year from current_date)::int + 543)::text,4,'0') || '-' || lpad(nextval('public.app_receipt_doc_seq')::text, 6, '0')),
  purchase_order_id uuid references public.app_purchase_orders(id),
  vendor_name text,
  received_on date not null default current_date,
  status text not null default 'received' check (status in ('received','cancelled')),
  note text,
  created_by text not null default coalesce(auth.jwt()->>'email', 'authenticated-user'),
  created_at timestamptz not null default now()
);
create table if not exists public.app_receipt_lines (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.app_receipts(id) on delete cascade,
  item_id uuid not null references public.app_items(id),
  quantity numeric(14,4) not null check (quantity > 0),
  lot_no text,
  expires_on date
);
create table if not exists public.app_issues (
  id uuid primary key default gen_random_uuid(),
  doc_no text not null unique default ('ISS-' || lpad((extract(year from current_date)::int + 543)::text,4,'0') || '-' || lpad(nextval('public.app_issue_doc_seq')::text, 6, '0')),
  department_id uuid references public.app_departments(id),
  department_name text not null,
  requester_name text not null,
  issued_on date not null default current_date,
  status text not null default 'issued' check (status in ('issued','cancelled')),
  note text,
  created_by text not null default coalesce(auth.jwt()->>'email', 'authenticated-user'),
  created_at timestamptz not null default now()
);
create table if not exists public.app_issue_lines (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references public.app_issues(id) on delete cascade,
  item_id uuid not null references public.app_items(id),
  quantity numeric(14,4) not null check (quantity > 0)
);
create table if not exists public.app_stock_balances (
  item_id uuid primary key references public.app_items(id),
  on_hand_qty numeric(14,4) not null default 0 check (on_hand_qty >= 0),
  updated_at timestamptz not null default now()
);
create table if not exists public.app_stock_movements (
  id uuid primary key default gen_random_uuid(),
  doc_no text not null,
  kind public.app_stock_movement_kind not null,
  source_id uuid,
  item_id uuid not null references public.app_items(id),
  movement_date date not null default current_date,
  qty_in numeric(14,4) not null default 0 check (qty_in >= 0),
  qty_out numeric(14,4) not null default 0 check (qty_out >= 0),
  balance_after numeric(14,4) not null check (balance_after >= 0),
  note text,
  created_by text not null default coalesce(auth.jwt()->>'email', 'authenticated-user'),
  created_at timestamptz not null default now(),
  check ((qty_in > 0 and qty_out = 0) or (qty_out > 0 and qty_in = 0))
);
create index if not exists app_stock_movements_item_date_idx on public.app_stock_movements(item_id, movement_date, created_at);
create index if not exists app_orders_ordered_on_idx on public.app_purchase_orders(ordered_on);
create index if not exists app_issues_issued_on_idx on public.app_issues(issued_on);

-- Atomic PO creation. A single line per form submission; repeated items can
-- be entered on separate orders or combined later in a richer multi-line form.
create or replace function public.app_create_purchase_order(
  p_vendor_id uuid, p_ordered_on date, p_note text, p_lines jsonb
) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_vendor text; v_line record;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'At least one order line is required'; end if;
  select name into v_vendor from public.app_vendors where id = p_vendor_id and active;
  if v_vendor is null then raise exception 'Select an active vendor'; end if;
  insert into public.app_purchase_orders(vendor_id, vendor_name, ordered_on, note)
    values (p_vendor_id, v_vendor, coalesce(p_ordered_on, current_date), p_note) returning id into v_id;
  for v_line in select * from jsonb_to_recordset(p_lines) as x(item_id uuid, quantity numeric, unit_price numeric) loop
    if v_line.quantity is null or v_line.quantity <= 0 or v_line.unit_price is null or v_line.unit_price < 0 then raise exception 'Invalid order quantity or unit price'; end if;
    insert into public.app_purchase_order_lines(purchase_order_id, item_id, quantity, unit_price)
      values (v_id, v_line.item_id, v_line.quantity, v_line.unit_price);
  end loop;
  return v_id;
end $$;

-- A receipt, its lines, PO received quantities, stock balance and stock-card
-- movement rows commit or roll back together.
create or replace function public.app_record_receipt(
  p_purchase_order_id uuid, p_received_on date, p_note text, p_lines jsonb
) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_doc text; v_vendor text; v_line record; v_balance numeric; v_ordered numeric; v_received numeric;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'At least one receipt line is required'; end if;
  if p_purchase_order_id is not null then
    select vendor_name into v_vendor from public.app_purchase_orders where id = p_purchase_order_id and status <> 'cancelled' for update;
    if v_vendor is null then raise exception 'Purchase order not found or cancelled'; end if;
  end if;
  insert into public.app_receipts(purchase_order_id, vendor_name, received_on, note)
    values (p_purchase_order_id, v_vendor, coalesce(p_received_on,current_date), p_note) returning id, doc_no into v_id, v_doc;
  for v_line in select * from jsonb_to_recordset(p_lines) as x(item_id uuid, quantity numeric, lot_no text, expires_on date) loop
    if v_line.quantity is null or v_line.quantity <= 0 then raise exception 'Receipt quantity must be positive'; end if;
    perform 1 from public.app_items where id = v_line.item_id and active;
    if not found then raise exception 'Item not found or inactive'; end if;
    if p_purchase_order_id is not null then
      select quantity, received_quantity into v_ordered, v_received
      from public.app_purchase_order_lines where purchase_order_id = p_purchase_order_id and item_id = v_line.item_id for update;
      if not found then raise exception 'Item is not present on the selected purchase order'; end if;
      if v_received + v_line.quantity > v_ordered then raise exception 'Received quantity exceeds the outstanding purchase order quantity'; end if;
      update public.app_purchase_order_lines set received_quantity = received_quantity + v_line.quantity
        where purchase_order_id = p_purchase_order_id and item_id = v_line.item_id;
    end if;
    insert into public.app_receipt_lines(receipt_id,item_id,quantity,lot_no,expires_on)
      values (v_id,v_line.item_id,v_line.quantity,v_line.lot_no,v_line.expires_on);
    insert into public.app_stock_balances as existing(item_id,on_hand_qty,updated_at) values (v_line.item_id,v_line.quantity,now())
      on conflict (item_id) do update set on_hand_qty = existing.on_hand_qty + excluded.on_hand_qty, updated_at = now()
      returning on_hand_qty into v_balance;
    insert into public.app_stock_movements(doc_no,kind,source_id,item_id,movement_date,qty_in,qty_out,balance_after,note)
      values (v_doc,'receipt',v_id,v_line.item_id,coalesce(p_received_on,current_date),v_line.quantity,0,v_balance,p_note);
  end loop;
  if p_purchase_order_id is not null then
    update public.app_purchase_orders po set status = case
      when not exists (select 1 from public.app_purchase_order_lines l where l.purchase_order_id = po.id and l.received_quantity < l.quantity) then 'received'
      when exists (select 1 from public.app_purchase_order_lines l where l.purchase_order_id = po.id and l.received_quantity > 0) then 'part_received'
      else 'ordered' end where po.id = p_purchase_order_id;
  end if;
  return v_id;
end $$;

-- Issue creation checks stock and deducts it inside one transaction.
create or replace function public.app_record_issue(
  p_department_id uuid, p_department_name text, p_requester_name text, p_issued_on date, p_note text, p_lines jsonb
) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_doc text; v_line record; v_balance numeric;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if nullif(trim(p_department_name),'') is null or nullif(trim(p_requester_name),'') is null then raise exception 'Department and requester are required'; end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'At least one issue line is required'; end if;
  insert into public.app_issues(department_id,department_name,requester_name,issued_on,note)
    values (p_department_id,trim(p_department_name),trim(p_requester_name),coalesce(p_issued_on,current_date),p_note) returning id,doc_no into v_id,v_doc;
  for v_line in select * from jsonb_to_recordset(p_lines) as x(item_id uuid, quantity numeric) loop
    if v_line.quantity is null or v_line.quantity <= 0 then raise exception 'Issue quantity must be positive'; end if;
    perform 1 from public.app_items where id = v_line.item_id and active;
    if not found then raise exception 'Item not found or inactive'; end if;
    insert into public.app_stock_balances(item_id,on_hand_qty) values (v_line.item_id,0) on conflict do nothing;
    select on_hand_qty into v_balance from public.app_stock_balances where item_id = v_line.item_id for update;
    if v_balance < v_line.quantity then raise exception 'Insufficient stock for item % (available %, requested %)', v_line.item_id, v_balance, v_line.quantity; end if;
    update public.app_stock_balances set on_hand_qty = on_hand_qty - v_line.quantity, updated_at = now() where item_id = v_line.item_id returning on_hand_qty into v_balance;
    insert into public.app_issue_lines(issue_id,item_id,quantity) values (v_id,v_line.item_id,v_line.quantity);
    insert into public.app_stock_movements(doc_no,kind,source_id,item_id,movement_date,qty_in,qty_out,balance_after,note)
      values (v_doc,'issue',v_id,v_line.item_id,coalesce(p_issued_on,current_date),0,v_line.quantity,v_balance,p_note);
  end loop;
  return v_id;
end $$;

-- Opening balance is an auditable additive stock movement, not a direct
-- browser edit to the balance table.
create or replace function public.app_record_opening(
  p_item_id uuid, p_quantity numeric, p_as_of date, p_note text
) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_doc text; v_id uuid; v_balance numeric;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'Opening quantity must be positive'; end if;
  perform 1 from public.app_items where id = p_item_id and active;
  if not found then raise exception 'Item not found or inactive'; end if;
  insert into public.app_stock_balances as existing(item_id,on_hand_qty) values (p_item_id,p_quantity)
    on conflict (item_id) do update set on_hand_qty = existing.on_hand_qty + excluded.on_hand_qty, updated_at = now()
    returning on_hand_qty into v_balance;
  v_doc := 'OPEN-' || lpad((extract(year from coalesce(p_as_of,current_date))::int + 543)::text,4,'0') || '-' || lpad(nextval('public.app_opening_doc_seq')::text,6,'0');
  insert into public.app_stock_movements(doc_no,kind,item_id,movement_date,qty_in,qty_out,balance_after,note)
    values (v_doc,'opening',p_item_id,coalesce(p_as_of,current_date),p_quantity,0,v_balance,p_note) returning id into v_id;
  return v_id;
end $$;

-- RLS: authenticated users manage the workflow tables; anon cannot access
-- internal tables. Functions above are the controlled write path for stock.
do $$
declare v_table text;
begin
  foreach v_table in array array[
    'app_items','app_vendors','app_departments','app_staff','app_purchase_orders',
    'app_purchase_order_lines','app_receipts','app_receipt_lines','app_issues',
    'app_issue_lines','app_stock_balances','app_stock_movements'
  ] loop
    execute format('alter table public.%I enable row level security',v_table);
    execute format('revoke all on table public.%I from public, anon',v_table);
    execute format('grant select, insert, update, delete on table public.%I to authenticated',v_table);
    execute format('drop policy if exists app_authenticated_all on public.%I',v_table);
    execute format('create policy app_authenticated_all on public.%I for all to authenticated using (true) with check (true)',v_table);
  end loop;
end $$;
-- Transaction documents and stock ledger are written only by the checked
-- SECURITY DEFINER RPCs; browser clients can read but cannot bypass them.
revoke insert, update, delete on public.app_purchase_orders, public.app_purchase_order_lines,
  public.app_receipts, public.app_receipt_lines, public.app_issues, public.app_issue_lines,
  public.app_stock_balances, public.app_stock_movements from authenticated;
revoke all on function public.app_create_purchase_order(uuid,date,text,jsonb) from public, anon;
revoke all on function public.app_record_receipt(uuid,date,text,jsonb) from public, anon;
revoke all on function public.app_record_issue(uuid,text,text,date,text,jsonb) from public, anon;
revoke all on function public.app_record_opening(uuid,numeric,date,text) from public, anon;
grant execute on function public.app_create_purchase_order(uuid,date,text,jsonb) to authenticated;
grant execute on function public.app_record_receipt(uuid,date,text,jsonb) to authenticated;
grant execute on function public.app_record_issue(uuid,text,text,date,text,jsonb) to authenticated;
grant execute on function public.app_record_opening(uuid,numeric,date,text) to authenticated;

-- Public stock view contains no contact, signature, audit, or cost fields.
create or replace view public.app_public_stock as
select i.code as item_code, i.name as item_name, i.category, i.unit,
       b.on_hand_qty, i.reorder_level,
       greatest(b.on_hand_qty,0) as available_qty, b.updated_at
from public.app_stock_balances b join public.app_items i on i.id=b.item_id
where i.active;
revoke all on public.app_public_stock from public;
grant select on public.app_public_stock to anon, authenticated;
