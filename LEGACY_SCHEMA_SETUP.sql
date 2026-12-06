-- =============================================================
-- LABSTOCK legacy-schema adapter (review before applying)
-- Purpose: keep the existing public.items/vendors/purchase_orders/
-- receipts/issues/inventory tables as the single source of truth.
-- This file does NOT drop, rename, or copy data to/from app_* tables.
-- It has NOT been run against production by Manus.
--
-- Important workflow:
--   * receipts post inventory atomically when recorded;
--   * issues start as DRAFT and do not change inventory;
--   * approve_issue changes DRAFT -> APPROVED only;
--   * post_issue changes APPROVED -> POSTED and deducts stock atomically.
-- All legacy IDs remain text UUIDs and quantities are whole-number bigint.
-- =============================================================

begin;

-- Sequences used to generate readable master codes.
create sequence if not exists public.legacy_item_code_seq;
create sequence if not exists public.legacy_department_code_seq;

-- Public view deliberately omits costs, contacts, signatures, audit, and user IDs.
create or replace view public.legacy_public_stock with (security_barrier = true) as
select i.code as item_code,
       i.name as item_name,
       g.name as category,
       w.name as warehouse,
       b.on_hand_qty,
       b.reserved_qty,
       b.available_qty,
       u.name as unit,
       b.updated_at
from public.inventory_balances b
join public.items i on i.id = b.item_id
left join public.item_groups g on g.id = i.item_group_id
left join public.warehouses w on w.id = b.warehouse_id
left join public.uoms u on u.id = i.base_uom_id
where coalesce(i.is_active, true)
  and not coalesce(i.is_deleted, false);
revoke all on public.legacy_public_stock from public;
grant select on public.legacy_public_stock to anon, authenticated;

-- Legacy tables are read-only to browser clients. All writes go through the
-- SECURITY DEFINER RPCs below so headers, lines, lots, movements, balances,
-- status history, and audit entries remain transactionally consistent.
do $$
declare v_table text;
begin
  foreach v_table in array array[
    'items','item_groups','uoms','vendors','departments','staff','warehouses',
    'purchase_orders','purchase_order_lines','receipts','receipt_lines',
    'issues','issue_lines','inventory_balances','stock_movements',
    'stock_opening_balances'
  ] loop
    if to_regclass(format('public.%I', v_table)) is not null then
      execute format('alter table public.%I enable row level security', v_table);
      execute format('revoke all on table public.%I from public, anon, authenticated', v_table);
      if v_table = 'inventory_balances' then
        execute 'revoke all (id,item_id,warehouse_id,on_hand_qty,reserved_qty,available_qty,average_unit_cost,inventory_value,last_movement_at,updated_at,updated_by) on table public.inventory_balances from public, anon, authenticated';
        execute 'grant select (item_id,warehouse_id,on_hand_qty,reserved_qty,available_qty,updated_at) on table public.inventory_balances to authenticated';
      else
        execute format('grant select on table public.%I to authenticated', v_table);
      end if;
      execute format('drop policy if exists legacy_authenticated_read on public.%I', v_table);
      execute format('create policy legacy_authenticated_read on public.%I for select to authenticated using (true)', v_table);
    end if;
  end loop;
  -- Remove permissive policies installed by the earlier app_* setup. Direct
  -- browser writes would otherwise bypass the transaction RPCs.
  if to_regclass('public.departments') is not null then
    drop policy if exists signed_in_manage on public.departments;
  end if;
  if to_regclass('public.issue_lines') is not null then
    drop policy if exists signed_in_manage on public.issue_lines;
  end if;
  if to_regclass('public.inventory_balances') is not null then
    drop policy if exists signed_in_manage_inventory_balances on public.inventory_balances;
    drop policy if exists legacy_authenticated_read on public.inventory_balances;
    create policy legacy_authenticated_read on public.inventory_balances for select to authenticated using (true);
    drop policy if exists public_read_inventory_balances on public.inventory_balances;
    create policy public_read_inventory_balances on public.inventory_balances for select to anon, authenticated using (true);
    grant select (item_id, warehouse_id, on_hand_qty, reserved_qty, available_qty, updated_at)
      on public.inventory_balances to anon;
  end if;
  if to_regclass('public.audit_logs') is not null then
    revoke all on table public.audit_logs from public, anon, authenticated;
    revoke all (id,entity,record_id,action,reason,before_json,after_json,actor_email,created_at) on table public.audit_logs from public, anon, authenticated;
    drop policy if exists legacy_authenticated_read on public.audit_logs;
    drop policy if exists signed_in_read_audit_logs on public.audit_logs;
  end if;
end $$;

-- Small internal helper: audit data is written only by trusted RPCs.
create or replace function public.legacy_audit(p_entity text, p_record_id text, p_action text, p_after jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  insert into public.audit_logs(id, entity, record_id, action, after_json, actor_email, created_at)
  values (gen_random_uuid()::text, p_entity, p_record_id, p_action, p_after,
          coalesce(auth.jwt()->>'email', auth.uid()::text), now());
end $$;

-- Master data creation uses existing text IDs and existing catalog tables.
create or replace function public.legacy_next_item_code()
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v_code text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  loop
    v_code := 'ITEM-' || lpad(nextval('public.legacy_item_code_seq')::text, 6, '0');
    exit when not exists(select 1 from public.items where code = v_code);
  end loop;
  return v_code;
end $$;

create or replace function public.legacy_next_department_code()
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v_code text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  loop
    v_code := 'DEPT-' || lpad(nextval('public.legacy_department_code_seq')::text, 6, '0');
    exit when not exists(select 1 from public.departments where code = v_code);
  end loop;
  return v_code;
end $$;

create or replace function public.legacy_create_item(
  p_code text, p_name text, p_item_group_id text, p_base_uom_id text,
  p_reorder_point_qty bigint, p_remarks text
) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if nullif(trim(p_code),'') is null or nullif(trim(p_name),'') is null then raise exception 'Item code and name are required'; end if;
  if not exists(select 1 from public.uoms where id=p_base_uom_id and coalesce(is_active,true)) then raise exception 'Select an active base unit'; end if;
  v_id := gen_random_uuid()::text;
  insert into public.items(id,code,name,item_group_id,base_uom_id,track_lot,track_expiry,reorder_point_qty,is_active,is_deleted,remarks,created_at,created_by)
  values(v_id,trim(p_code),trim(p_name),nullif(p_item_group_id,''),p_base_uom_id,false,false,greatest(coalesce(p_reorder_point_qty,0),0),true,false,p_remarks,now(),coalesce(auth.jwt()->>'email',auth.uid()::text));
  perform public.legacy_audit('items',v_id,'INSERT',jsonb_build_object('id',v_id,'code',trim(p_code),'name',trim(p_name)));
  return v_id;
end $$;

create or replace function public.legacy_create_item_v2(
  p_code text, p_name text, p_item_group_id text, p_base_uom_id text,
  p_reorder_point_qty bigint, p_reference_price numeric, p_remarks text
) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if nullif(trim(p_code),'') is null or nullif(trim(p_name),'') is null then raise exception 'Item code and name are required'; end if;
  if coalesce(p_reference_price,0) < 0 then raise exception 'Reference price cannot be negative'; end if;
  if not exists(select 1 from public.uoms where id=p_base_uom_id and coalesce(is_active,true)) then raise exception 'Select an active base unit'; end if;
  v_id := gen_random_uuid()::text;
  insert into public.items(id,code,name,item_group_id,base_uom_id,track_lot,track_expiry,reorder_point_qty,standard_cost,is_active,is_deleted,remarks,created_at,created_by)
  values(v_id,trim(p_code),trim(p_name),nullif(p_item_group_id,''),p_base_uom_id,false,false,greatest(coalesce(p_reorder_point_qty,0),0),coalesce(p_reference_price,0)::text,true,false,p_remarks,now(),coalesce(auth.jwt()->>'email',auth.uid()::text));
  perform public.legacy_audit('items',v_id,'INSERT',jsonb_build_object('id',v_id,'code',trim(p_code),'name',trim(p_name),'reference_price',coalesce(p_reference_price,0)));
  return v_id;
end $$;

create or replace function public.legacy_create_vendor(
  p_name text, p_tax_id text, p_contact_name text, p_phone text, p_address text
) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if nullif(trim(p_name),'') is null then raise exception 'Vendor name is required'; end if;
  if trim(coalesce(p_tax_id,'')) ~ '^0[0-9]+$' then raise exception 'The existing tax_id column is bigint and cannot preserve leading zeroes; leave it blank or change the legacy column type to text first'; end if;
  v_id := gen_random_uuid()::text;
  insert into public.vendors(id,name,tax_id,contact_name,contact_phone,address,is_active,is_deleted,created_at,created_by)
  values(v_id,trim(p_name),nullif(trim(p_tax_id),'')::bigint,nullif(trim(p_contact_name),''),nullif(trim(p_phone),''),nullif(trim(p_address),''),true,false,now(),coalesce(auth.jwt()->>'email',auth.uid()::text));
  perform public.legacy_audit('vendors',v_id,'INSERT',jsonb_build_object('id',v_id,'name',trim(p_name)));
  return v_id;
end $$;

create or replace function public.legacy_create_department(
  p_code text, p_name text, p_contact_name text, p_phone text
) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if nullif(trim(p_code),'') is null or nullif(trim(p_name),'') is null then raise exception 'Department code and name are required'; end if;
  v_id := gen_random_uuid()::text;
  insert into public.departments(id,code,name,contact_name,contact_phone,is_active,is_deleted,created_at,created_by)
  values(v_id,trim(p_code),trim(p_name),nullif(trim(p_contact_name),''),nullif(trim(p_phone),''),true,false,now(),coalesce(auth.jwt()->>'email',auth.uid()::text));
  perform public.legacy_audit('departments',v_id,'INSERT',jsonb_build_object('id',v_id,'code',trim(p_code),'name',trim(p_name)));
  return v_id;
end $$;

create or replace function public.legacy_create_staff(p_full_name text, p_position text, p_duty text)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if nullif(trim(p_full_name),'') is null then raise exception 'Staff name is required'; end if;
  v_id := gen_random_uuid()::text;
  insert into public.staff(id,full_name,position,duty,is_active,is_deleted,created_at,created_by)
  values(v_id,trim(p_full_name),nullif(trim(p_position),''),nullif(trim(p_duty),''),true,false,now(),coalesce(auth.jwt()->>'email',auth.uid()::text));
  perform public.legacy_audit('staff',v_id,'INSERT',jsonb_build_object('id',v_id,'full_name',trim(p_full_name)));
  return v_id;
end $$;

-- Purchase-order drafts use the established number format 457/2570.
create or replace function public.legacy_create_purchase_order(
  p_vendor_id text, p_ordered_on date, p_note text, p_lines jsonb
) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id text; v_year integer; v_num bigint; v_total double precision := 0; v_line record; v_item public.items%rowtype; v_line_no bigint := 0;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not exists(select 1 from public.vendors where id=p_vendor_id and coalesce(is_active,true) and not coalesce(is_deleted,false)) then raise exception 'Select an active vendor'; end if;
  if p_lines is null or jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines)=0 then raise exception 'At least one order line is required'; end if;
  v_year := extract(year from coalesce(p_ordered_on,current_date))::integer + 543 + case when extract(month from coalesce(p_ordered_on,current_date)) >= 10 then 1 else 0 end;
  perform pg_advisory_xact_lock(hashtextextended('legacy-po:'||v_year::text,0));
  select coalesce(max(order_number),0)+1 into v_num from public.purchase_orders where fiscal_year=v_year;
  v_id := gen_random_uuid()::text;
  insert into public.purchase_orders(id,order_number,purchase_number,fiscal_year,order_date,vendor_id,status,item_count,total_amount,remarks,is_deleted,created_at,created_by)
  values(v_id,v_num,v_num::text||'/'||v_year::text,v_year,coalesce(p_ordered_on,current_date),p_vendor_id,'DRAFT',jsonb_array_length(p_lines),0,p_note,false,now(),coalesce(auth.jwt()->>'email',auth.uid()::text));
  for v_line in select * from jsonb_to_recordset(p_lines) as x(item_id text, quantity numeric, unit_price numeric) loop
    if v_line.quantity is null or v_line.quantity<=0 or v_line.quantity<>trunc(v_line.quantity) or coalesce(v_line.unit_price,0)<0 then raise exception 'Order quantity must be a positive whole number and unit price cannot be negative'; end if;
    select * into v_item from public.items where id=v_line.item_id and coalesce(is_active,true) and not coalesce(is_deleted,false) for share;
    if not found then raise exception 'Item not found or inactive'; end if;
    v_line_no:=v_line_no+1; v_total:=v_total+v_line.quantity*coalesce(v_line.unit_price,0);
    insert into public.purchase_order_lines(id,purchase_order_id,line_no,item_id,order_uom_id,order_uom_type,units_per_pack,quantity,unit_price,line_total,base_qty,base_unit_cost,is_deleted)
    values(gen_random_uuid()::text,v_id,v_line_no,v_item.id,v_item.base_uom_id,'BASE','1',v_line.quantity::bigint,coalesce(v_line.unit_price,0),v_line.quantity*coalesce(v_line.unit_price,0),v_line.quantity::text,coalesce(v_line.unit_price,0)::text,false);
  end loop;
  update public.purchase_orders set total_amount=v_total where id=v_id;
  perform public.legacy_audit('purchase_orders',v_id,'CREATE_DRAFT',jsonb_build_object('purchase_number',v_num::text||'/'||v_year::text,'status','DRAFT','total_amount',v_total));
  return v_id;
end $$;

-- Receipt posting is a single transaction across receipt, line, lot, movement,
-- balance, and linked PO line. A failure rolls back all changes.
create or replace function public.legacy_record_receipt(
  p_purchase_order_id text, p_warehouse_id text, p_received_on date, p_note text, p_lines jsonb
) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id text; v_doc text; v_year integer; v_seq integer; v_vendor text; v_line record; v_item public.items%rowtype; v_po_line public.purchase_order_lines%rowtype; v_has_po boolean; v_qty bigint; v_prev bigint; v_ord bigint; v_cost double precision; v_line_id text; v_lot_id text; v_bal public.inventory_balances%rowtype; v_wh text; v_line_no bigint:=0; v_total double precision:=0;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_lines is null or jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines)=0 then raise exception 'At least one receipt line is required'; end if;
  v_wh:=coalesce(nullif(p_warehouse_id,''),(select id from public.warehouses where coalesce(is_active,true) order by id limit 1));
  if v_wh is null or not exists(select 1 from public.warehouses where id=v_wh and coalesce(is_active,true)) then raise exception 'Select an active warehouse'; end if;
  v_has_po:=nullif(p_purchase_order_id,'') is not null;
  if v_has_po then
    perform pg_advisory_xact_lock(hashtextextended('legacy-po-receive:'||p_purchase_order_id,0));
    select vendor_id into v_vendor from public.purchase_orders where id=p_purchase_order_id and not coalesce(is_deleted,false) for update;
    if not found then raise exception 'Purchase order not found'; end if;
  end if;
  v_year:=extract(year from coalesce(p_received_on,current_date))::integer+543+case when extract(month from coalesce(p_received_on,current_date))>=10 then 1 else 0 end;
  perform pg_advisory_xact_lock(hashtextextended('legacy-receipt:'||v_year::text,0));
  select coalesce(max((regexp_match(receipt_number,'([0-9]+)$'))[1]::integer),0)+1 into v_seq from public.receipts where fiscal_year=v_year;
  v_doc:='GR-'||right(v_year::text,2)||'-'||lpad(v_seq::text,4,'0'); v_id:=gen_random_uuid()::text;
  insert into public.receipts(id,receipt_number,receipt_date,fiscal_year,receipt_type,purchase_order_id,vendor_id,warehouse_id,inspection_status,status,total_amount,remarks,posted_at,posted_by,is_deleted,created_at,created_by)
  values(v_id,v_doc,coalesce(p_received_on,current_date),v_year,case when v_has_po then 'PURCHASE' else 'DIRECT' end,nullif(p_purchase_order_id,''),v_vendor,v_wh,null,'POSTED','0',p_note,now(),coalesce(auth.jwt()->>'email',auth.uid()::text),false,now(),coalesce(auth.jwt()->>'email',auth.uid()::text));
  for v_line in select * from jsonb_to_recordset(p_lines) as x(item_id text,quantity numeric,unit_price numeric,lot_no text,expires_on date) loop
    if v_line.quantity is null or v_line.quantity<=0 or v_line.quantity<>trunc(v_line.quantity) then raise exception 'Receipt quantity must be a positive whole number'; end if;
    select * into v_item from public.items where id=v_line.item_id and coalesce(is_active,true) and not coalesce(is_deleted,false) for share;
    if not found then raise exception 'Item not found or inactive'; end if;
    v_qty:=v_line.quantity::bigint; v_cost:=greatest(coalesce(v_line.unit_price,0),0); v_line_no:=v_line_no+1; v_po_line:=null; v_ord:=null; v_prev:=0;
    if v_has_po then
      select * into v_po_line from public.purchase_order_lines where purchase_order_id=p_purchase_order_id and item_id=v_item.id and not coalesce(is_deleted,false) order by line_no limit 1 for update;
      if v_po_line.id is null then raise exception 'Item is not on the selected purchase order'; end if;
      v_ord:=coalesce(nullif(v_po_line.base_qty,'')::bigint,v_po_line.quantity,0);
      select coalesce(sum(coalesce(rl.base_accepted_qty,rl.accepted_qty,rl.received_qty,0)),0)::bigint into v_prev
      from public.receipt_lines rl join public.receipts r on r.id=rl.receipt_id
      where rl.purchase_order_line_id=v_po_line.id and r.status='POSTED' and not coalesce(r.is_deleted,false);
      if v_prev+v_qty>v_ord then raise exception 'Received quantity exceeds remaining purchase-order quantity'; end if;
      if v_cost=0 then v_cost:=coalesce(v_po_line.unit_price,0); end if;
    end if;
    v_line_id:=gen_random_uuid()::text;
    insert into public.receipt_lines(id,receipt_id,purchase_order_line_id,line_no,item_id,uom_id,ordered_qty,previously_received_qty,remaining_qty_before,received_qty,accepted_qty,rejected_qty,unit_price,line_total,lot_no,expiry_date,warehouse_id,remarks,base_received_qty,base_accepted_qty,base_rejected_qty,base_uom_id,base_unit_cost,is_deleted)
    values(v_line_id,v_id,v_po_line.id,v_line_no,v_item.id,v_item.base_uom_id,v_ord,v_prev,case when v_ord is null then null else greatest(v_ord-v_prev,0) end,v_qty,v_qty,0,v_cost,v_qty*v_cost,nullif(v_line.lot_no,''),v_line.expires_on,v_wh,p_note,v_qty,v_qty,0,v_item.base_uom_id,v_cost,false);
    v_total:=v_total+v_qty*v_cost;
    perform pg_advisory_xact_lock(hashtextextended('legacy-balance:'||v_item.id||':'||v_wh,0));
    select * into v_bal from public.inventory_balances where item_id=v_item.id and warehouse_id=v_wh order by id limit 1 for update;
    if found then
      update public.inventory_balances set on_hand_qty=coalesce(on_hand_qty,0)+v_qty,available_qty=coalesce(on_hand_qty,0)+v_qty-coalesce(reserved_qty,0),inventory_value=coalesce(inventory_value,0)+v_qty*v_cost,average_unit_cost=case when coalesce(on_hand_qty,0)+v_qty=0 then v_cost else (coalesce(inventory_value,0)+v_qty*v_cost)/(coalesce(on_hand_qty,0)+v_qty) end,last_movement_at=now(),updated_at=now(),updated_by=coalesce(auth.jwt()->>'email',auth.uid()::text) where id=v_bal.id;
    else
      insert into public.inventory_balances(id,item_id,warehouse_id,on_hand_qty,reserved_qty,available_qty,average_unit_cost,inventory_value,last_movement_at,updated_at,updated_by)
      values(gen_random_uuid()::text,v_item.id,v_wh,v_qty,0,v_qty,v_cost,v_qty*v_cost,now(),now(),coalesce(auth.jwt()->>'email',auth.uid()::text));
    end if;
    v_lot_id:=gen_random_uuid()::text;
    insert into public.stock_lots(id,item_id,receipt_id,receipt_line_id,warehouse_id,lot_no,expiry_date,unit_cost,initial_qty,available_qty,status,source_type,source_id,source_line_id,source_number,is_deleted,created_at,created_by)
    values(v_lot_id,v_item.id,v_id,v_line_id,v_wh,nullif(v_line.lot_no,''),v_line.expires_on,v_cost,v_qty,v_qty,'AVAILABLE','RECEIPT',v_id,v_line_id,v_doc,false,now(),coalesce(auth.jwt()->>'email',auth.uid()::text));
    insert into public.stock_movements(id,movement_number,movement_type,movement_date,fiscal_year,item_id,warehouse_id,lot_id,quantity_in,quantity_out,unit_cost,amount_in,amount_out,source_type,source_id,source_line_id,reference_number,status,remarks,is_deleted,created_at,created_by)
    values(gen_random_uuid()::text,v_doc||'-'||v_line_no::text,'RECEIPT',coalesce(p_received_on,current_date),v_year,v_item.id,v_wh,v_lot_id,v_qty,0,v_cost,v_qty*v_cost,0,'RECEIPT',v_id,v_line_id,v_doc,'POSTED',p_note,false,now(),coalesce(auth.jwt()->>'email',auth.uid()::text));
  end loop;
  update public.receipts set total_amount=v_total::text where id=v_id;
  perform public.legacy_audit('receipts',v_id,'POSTED',jsonb_build_object('receipt_number',v_doc,'total_amount',v_total));
  return v_id;
end $$;

-- An issue draft records request lines only. It does not touch stock balances,
-- stock lots, allocations, or stock movements.
create or replace function public.legacy_create_issue_draft(
  p_department_id text, p_warehouse_id text, p_requested_by_staff_id text,
  p_issue_date date, p_purpose text, p_lines jsonb
) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id text; v_doc text; v_year integer; v_seq integer; v_line record; v_item public.items%rowtype; v_line_no bigint:=0; v_total bigint:=0;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not exists(select 1 from public.departments where id=p_department_id and coalesce(is_active,true) and not coalesce(is_deleted,false)) then raise exception 'Select an active department'; end if;
  if not exists(select 1 from public.staff where id=p_requested_by_staff_id and coalesce(is_active,true) and not coalesce(is_deleted,false)) then raise exception 'Select an active requester'; end if;
  if not exists(select 1 from public.warehouses where id=p_warehouse_id and coalesce(is_active,true)) then raise exception 'Select an active warehouse'; end if;
  if p_lines is null or jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines)=0 then raise exception 'At least one issue line is required'; end if;
  v_year:=extract(year from coalesce(p_issue_date,current_date))::integer+543+case when extract(month from coalesce(p_issue_date,current_date))>=10 then 1 else 0 end;
  perform pg_advisory_xact_lock(hashtextextended('legacy-issue:'||v_year::text,0));
  select coalesce(max((regexp_match(issue_number,'([0-9]+)$'))[1]::integer),0)+1 into v_seq from public.issues where fiscal_year=v_year;
  v_doc:='ISS-'||right(v_year::text,2)||'-'||lpad(v_seq::text,4,'0'); v_id:=gen_random_uuid()::text;
  insert into public.issues(id,issue_number,issue_date,fiscal_year,department_id,warehouse_id,requested_by_staff_id,purpose,priority,status,total_lines,total_requested_qty,total_approved_qty,total_issued_qty,remarks,is_deleted,created_at,created_by)
  values(v_id,v_doc,coalesce(p_issue_date,current_date),v_year,p_department_id,p_warehouse_id,p_requested_by_staff_id,p_purpose,'NORMAL','DRAFT',jsonb_array_length(p_lines),0,0,0,p_purpose,false,now(),coalesce(auth.jwt()->>'email',auth.uid()::text));
  for v_line in select * from jsonb_to_recordset(p_lines) as x(item_id text,quantity numeric) loop
    if v_line.quantity is null or v_line.quantity<=0 or v_line.quantity<>trunc(v_line.quantity) then raise exception 'Requested quantity must be a positive whole number'; end if;
    select * into v_item from public.items where id=v_line.item_id and coalesce(is_active,true) and not coalesce(is_deleted,false) for share;
    if not found then raise exception 'Item not found or inactive'; end if;
    v_line_no:=v_line_no+1; v_total:=v_total+v_line.quantity::bigint;
    insert into public.issue_lines(id,issue_id,line_no,item_id,uom_id,requested_qty,approved_qty,issued_qty,remaining_to_issue_qty,remarks,input_qty,selected_uom_type,units_per_pack,is_deleted)
    values(gen_random_uuid()::text,v_id,v_line_no,v_item.id,v_item.base_uom_id,v_line.quantity::bigint,0,0,v_line.quantity::bigint,p_purpose,v_line.quantity::bigint,'BASE',coalesce(v_item.units_per_pack,1),false);
  end loop;
  update public.issues set total_requested_qty=v_total where id=v_id;
  insert into public.issue_status_history(id,issue_id,from_status,to_status,changed_by,changed_at,reason)
  values(gen_random_uuid()::text,v_id,null,'DRAFT',coalesce(auth.jwt()->>'email',auth.uid()::text),now(),'Created from LABSTOCK');
  perform public.legacy_audit('issues',v_id,'CREATE_DRAFT',jsonb_build_object('issue_number',v_doc,'status','DRAFT','total_requested_qty',v_total));
  return v_id;
end $$;

create or replace function public.legacy_approve_issue(p_issue_id text)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v_old text; v_total bigint;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select status into v_old from public.issues where id=p_issue_id and not coalesce(is_deleted,false) for update;
  if not found or v_old<>'DRAFT' then raise exception 'Only a DRAFT issue can be approved'; end if;
  select coalesce(sum(requested_qty),0)::bigint into v_total from public.issue_lines where issue_id=p_issue_id and not coalesce(is_deleted,false);
  update public.issue_lines set approved_qty=requested_qty,remaining_to_issue_qty=requested_qty where issue_id=p_issue_id and not coalesce(is_deleted,false);
  update public.issues set status='APPROVED',total_approved_qty=v_total,approved_at=now()::text,approved_by=coalesce(auth.jwt()->>'email',auth.uid()::text),updated_at=now(),updated_by=coalesce(auth.jwt()->>'email',auth.uid()::text) where id=p_issue_id;
  insert into public.issue_status_history(id,issue_id,from_status,to_status,changed_by,changed_at,reason) values(gen_random_uuid()::text,p_issue_id,'DRAFT','APPROVED',coalesce(auth.jwt()->>'email',auth.uid()::text),now(),'Approved');
  perform public.legacy_audit('issues',p_issue_id,'APPROVED',jsonb_build_object('status','APPROVED','total_approved_qty',v_total));
  return p_issue_id;
end $$;

-- Dispatching an approved issue is the only operation here that deducts stock.
create or replace function public.legacy_post_issue(p_issue_id text)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v_issue public.issues%rowtype; v_line public.issue_lines%rowtype; v_item public.items%rowtype; v_bal public.inventory_balances%rowtype; v_lot public.stock_lots%rowtype; v_needed bigint; v_take bigint; v_qty bigint; v_wh text; v_cost double precision; v_value double precision; v_total bigint:=0; v_total_value double precision:=0; v_lot_count integer;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into v_issue from public.issues where id=p_issue_id and not coalesce(is_deleted,false) for update;
  if not found or v_issue.status<>'APPROVED' then raise exception 'Only an APPROVED issue can be dispatched'; end if;
  v_wh:=v_issue.warehouse_id;
  for v_line in select * from public.issue_lines where issue_id=p_issue_id and not coalesce(is_deleted,false) order by line_no for update loop
    v_qty:=coalesce(v_line.approved_qty,v_line.requested_qty,0);
    if v_qty<=0 then raise exception 'Approved issue line must have a positive quantity'; end if;
    select * into v_item from public.items where id=v_line.item_id and coalesce(is_active,true) and not coalesce(is_deleted,false) for share;
    if not found then raise exception 'Issue item is unavailable'; end if;
    perform pg_advisory_xact_lock(hashtextextended('legacy-balance:'||v_item.id||':'||v_wh,0));
    select * into v_bal from public.inventory_balances where item_id=v_item.id and warehouse_id=v_wh order by id limit 1 for update;
    if not found or coalesce(v_bal.available_qty,coalesce(v_bal.on_hand_qty,0)-coalesce(v_bal.reserved_qty,0))<v_qty then raise exception 'Insufficient available stock for item %',v_item.code; end if;
    v_cost:=coalesce(v_bal.average_unit_cost,0); v_value:=0; v_needed:=v_qty; v_lot_count:=0;
    if coalesce(v_item.track_lot,false) then
      for v_lot in select * from public.stock_lots where item_id=v_item.id and warehouse_id=v_wh and coalesce(is_deleted,false)=false and coalesce(available_qty,0)>0 and upper(coalesce(status,'AVAILABLE')) not in ('CANCELLED','REVERSED','DEPLETED') order by expiry_date nulls last,created_at,id for update loop
        exit when v_needed<=0;
        v_take:=least(v_needed,coalesce(v_lot.available_qty,0));
        update public.stock_lots set available_qty=available_qty-v_take,status=case when available_qty-v_take=0 then 'DEPLETED' else status end where id=v_lot.id;
        v_cost:=coalesce(v_lot.unit_cost,v_cost); v_value:=v_value+v_take*v_cost; v_lot_count:=v_lot_count+1;
        insert into public.issue_lot_allocations(id,issue_id,issue_line_id,lot_id,receipt_line_id,warehouse_id,available_qty_before,allocated_qty,issued_qty,unit_cost,amount,allocation_method,is_deleted)
        values(gen_random_uuid()::text,p_issue_id,v_line.id,v_lot.id,v_lot.receipt_line_id,v_wh,v_lot.available_qty,v_take,v_take,v_cost,v_take*v_cost,'FEFO',false);
        insert into public.stock_movements(id,movement_number,movement_type,movement_date,fiscal_year,item_id,warehouse_id,lot_id,quantity_in,quantity_out,unit_cost,amount_in,amount_out,source_type,source_id,source_line_id,reference_number,status,remarks,is_deleted,created_at,created_by)
        values(gen_random_uuid()::text,v_issue.issue_number||'-'||v_line.line_no::text||'-'||v_lot_count::text,'ISSUE',coalesce(v_issue.issue_date::date,current_date),v_issue.fiscal_year,v_item.id,v_wh,v_lot.id,0,v_take,v_cost,0,v_take*v_cost,'ISSUE',p_issue_id,v_line.id,v_issue.issue_number,'POSTED',v_issue.remarks,false,now(),coalesce(auth.jwt()->>'email',auth.uid()::text));
        v_needed:=v_needed-v_take;
      end loop;
      if v_needed>0 then raise exception 'Insufficient lot quantity for tracked item %',v_item.code; end if;
    else
      v_value:=v_qty*v_cost;
      insert into public.stock_movements(id,movement_number,movement_type,movement_date,fiscal_year,item_id,warehouse_id,quantity_in,quantity_out,unit_cost,amount_in,amount_out,source_type,source_id,source_line_id,reference_number,status,remarks,is_deleted,created_at,created_by)
      values(gen_random_uuid()::text,v_issue.issue_number||'-'||v_line.line_no::text,'ISSUE',coalesce(v_issue.issue_date::date,current_date),v_issue.fiscal_year,v_item.id,v_wh,0,v_qty,v_cost,0,v_value,'ISSUE',p_issue_id,v_line.id,v_issue.issue_number,'POSTED',v_issue.remarks,false,now(),coalesce(auth.jwt()->>'email',auth.uid()::text));
    end if;
    update public.inventory_balances set on_hand_qty=on_hand_qty-v_qty,available_qty=on_hand_qty-v_qty-coalesce(reserved_qty,0),inventory_value=greatest(coalesce(inventory_value,0)-v_value,0),average_unit_cost=case when on_hand_qty-v_qty<=0 then 0 else greatest(coalesce(inventory_value,0)-v_value,0)/(on_hand_qty-v_qty) end,last_movement_at=now(),updated_at=now(),updated_by=coalesce(auth.jwt()->>'email',auth.uid()::text) where id=v_bal.id;
    update public.issue_lines set issued_qty=v_qty,remaining_to_issue_qty=0,unit_cost=case when v_qty=0 then 0 else v_value/v_qty end,estimated_value=v_value where id=v_line.id;
    v_total:=v_total+v_qty; v_total_value:=v_total_value+v_value;
  end loop;
  update public.issues set status='POSTED',total_issued_qty=v_total,issued_at=now()::text,issued_by=coalesce(auth.jwt()->>'email',auth.uid()::text),total_estimated_value=v_total_value,updated_at=now(),updated_by=coalesce(auth.jwt()->>'email',auth.uid()::text) where id=p_issue_id;
  insert into public.issue_status_history(id,issue_id,from_status,to_status,changed_by,changed_at,reason) values(gen_random_uuid()::text,p_issue_id,'APPROVED','POSTED',coalesce(auth.jwt()->>'email',auth.uid()::text),now(),'Issued and stock posted');
  perform public.legacy_audit('issues',p_issue_id,'POSTED',jsonb_build_object('status','POSTED','total_issued_qty',v_total,'total_estimated_value',v_total_value));
  return p_issue_id;
end $$;

create or replace function public.legacy_record_opening(
  p_item_id text, p_warehouse_id text, p_opening_date date,
  p_quantity numeric, p_unit_cost double precision, p_remarks text
) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id text; v_doc text; v_year integer; v_qty bigint; v_item public.items%rowtype; v_bal public.inventory_balances%rowtype; v_wh text; v_lot_id text; v_cost double precision;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_quantity is null or p_quantity<=0 or p_quantity<>trunc(p_quantity) then raise exception 'Opening quantity must be a positive whole number'; end if;
  select * into v_item from public.items where id=p_item_id and coalesce(is_active,true) and not coalesce(is_deleted,false);
  if not found then raise exception 'Item not found or inactive'; end if;
  v_wh:=coalesce(nullif(p_warehouse_id,''),(select id from public.warehouses where coalesce(is_active,true) order by id limit 1));
  if v_wh is null then raise exception 'Select an active warehouse'; end if;
  v_qty:=p_quantity::bigint; v_cost:=greatest(coalesce(p_unit_cost,0),0); v_year:=extract(year from coalesce(p_opening_date,current_date))::integer+543+case when extract(month from coalesce(p_opening_date,current_date))>=10 then 1 else 0 end; v_id:=gen_random_uuid()::text;
  v_doc:='OPEN-'||right(v_year::text,2)||'-'||left(replace(v_id,'-',''),8);
  insert into public.stock_opening_balances(id,fiscal_year,opening_date,warehouse_id,item_id,uom_id,quantity,unit_cost,total_value,status,remarks,posted_at,posted_by,is_deleted,created_at,created_by)
  values(v_id,v_year,coalesce(p_opening_date,current_date),v_wh,v_item.id,v_item.base_uom_id,v_qty,v_cost,(v_qty*v_cost)::bigint,'POSTED',p_remarks,now()::text,coalesce(auth.jwt()->>'email',auth.uid()::text),false,now(),coalesce(auth.jwt()->>'email',auth.uid()::text));
  perform pg_advisory_xact_lock(hashtextextended('legacy-balance:'||v_item.id||':'||v_wh,0));
  select * into v_bal from public.inventory_balances where item_id=v_item.id and warehouse_id=v_wh order by id limit 1 for update;
  if found then
    update public.inventory_balances set on_hand_qty=coalesce(on_hand_qty,0)+v_qty,available_qty=coalesce(on_hand_qty,0)+v_qty-coalesce(reserved_qty,0),inventory_value=coalesce(inventory_value,0)+v_qty*v_cost,average_unit_cost=case when coalesce(on_hand_qty,0)+v_qty=0 then v_cost else (coalesce(inventory_value,0)+v_qty*v_cost)/(coalesce(on_hand_qty,0)+v_qty) end,last_movement_at=now(),updated_at=now(),updated_by=coalesce(auth.jwt()->>'email',auth.uid()::text) where id=v_bal.id;
  else
    insert into public.inventory_balances(id,item_id,warehouse_id,on_hand_qty,reserved_qty,available_qty,average_unit_cost,inventory_value,last_movement_at,updated_at,updated_by) values(gen_random_uuid()::text,v_item.id,v_wh,v_qty,0,v_qty,v_cost,v_qty*v_cost,now(),now(),coalesce(auth.jwt()->>'email',auth.uid()::text));
  end if;
  v_lot_id:=gen_random_uuid()::text;
  insert into public.stock_lots(id,item_id,warehouse_id,unit_cost,initial_qty,available_qty,status,source_type,source_id,source_number,is_deleted,created_at,created_by)
  values(v_lot_id,v_item.id,v_wh,v_cost,v_qty,v_qty,'AVAILABLE','OPENING_BALANCE',v_id,v_doc,false,now(),coalesce(auth.jwt()->>'email',auth.uid()::text));
  insert into public.stock_movements(id,movement_number,movement_type,movement_date,fiscal_year,item_id,warehouse_id,lot_id,quantity_in,quantity_out,unit_cost,amount_in,amount_out,source_type,source_id,reference_number,status,remarks,is_deleted,created_at,created_by)
  values(gen_random_uuid()::text,v_doc,'OPENING_BALANCE',coalesce(p_opening_date,current_date),v_year,v_item.id,v_wh,v_lot_id,v_qty,0,v_cost,v_qty*v_cost,0,'OPENING_BALANCE',v_id,v_doc,'POSTED',p_remarks,false,now(),coalesce(auth.jwt()->>'email',auth.uid()::text));
  perform public.legacy_audit('stock_opening_balances',v_id,'POSTED',jsonb_build_object('item_id',v_item.id,'quantity',v_qty,'warehouse_id',v_wh));
  return v_id;
end $$;

-- Guarded CRUD for legacy records. Browser clients remain read-only; all updates
-- are performed by these SECURITY DEFINER functions with an explicit allowlist.
create or replace function public.legacy_update_record(p_entity text, p_record_id text, p_values jsonb)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_table text; v_allowed text[]; v_columns text[]; v_set text; v_after jsonb;
  v_status text; v_has_receipt boolean;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_values is null or jsonb_typeof(p_values) <> 'object' or p_values = '{}'::jsonb then raise exception 'Update values are required'; end if;
  case p_entity
    when 'supplies' then v_table:='items'; v_allowed:=array['code','name','item_group_id','base_uom_id','reorder_point_qty','standard_cost','remarks'];
    when 'vendors' then v_table:='vendors'; v_allowed:=array['name','tax_id','contact_name','contact_phone','address'];
    when 'departments' then v_table:='departments'; v_allowed:=array['code','name','contact_name','contact_phone'];
    when 'staff' then v_table:='staff'; v_allowed:=array['full_name','position','duty'];
    when 'orders' then v_table:='purchase_orders'; v_allowed:=array['vendor_id','order_date','remarks'];
    when 'issues' then v_table:='issues'; v_allowed:=array['department_id','warehouse_id','requested_by_staff_id','issue_date','purpose','remarks'];
    when 'receipts' then raise exception 'Posted receipts cannot be edited; use a reviewed reversal/adjustment workflow';
    else raise exception 'Unsupported entity';
  end case;
  select array_agg(key order by key) into v_columns from jsonb_object_keys(p_values) as x(key);
  if exists(select 1 from unnest(v_columns) key where not (key = any(v_allowed))) then raise exception 'One or more fields are not editable'; end if;
  if p_entity in ('orders','issues') then
    execute format('select status from public.%I where id=$1 and not coalesce(is_deleted,false) for update',v_table) into v_status using p_record_id;
    if not found or v_status <> 'DRAFT' then raise exception 'Only DRAFT documents can be edited'; end if;
    if p_entity='orders' then
      select exists(select 1 from public.receipts where purchase_order_id=p_record_id and not coalesce(is_deleted,false)) into v_has_receipt;
      if v_has_receipt then raise exception 'Purchase orders linked to receipts cannot be edited'; end if;
    end if;
  end if;
  select string_agg(format('%1$I = v.%1$I',key),', ' order by key) into v_set from unnest(v_columns) as x(key);
  execute format('update public.%1$I as t set %2$s from jsonb_populate_record(null::public.%1$I,$1) as v where t.id=$2 and not coalesce(t.is_deleted,false) returning to_jsonb(t)',v_table,v_set)
    into v_after using p_values,p_record_id;
  if v_after is null then raise exception 'Record not found or deleted'; end if;
  if p_entity in ('supplies','vendors','departments','staff') then perform public.legacy_audit(v_table,p_record_id,'UPDATE',v_after); else perform public.legacy_audit(v_table,p_record_id,'UPDATE_DRAFT',v_after); end if;
  return p_record_id;
end $$;

create or replace function public.legacy_soft_delete_record(p_entity text, p_record_id text)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v_table text; v_after jsonb; v_status text; v_has_receipt boolean;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  case p_entity
    when 'supplies' then v_table:='items';
    when 'vendors' then v_table:='vendors';
    when 'departments' then v_table:='departments';
    when 'staff' then v_table:='staff';
    when 'orders' then v_table:='purchase_orders';
    when 'issues' then v_table:='issues';
    when 'receipts' then raise exception 'Posted receipts cannot be deleted; use a reviewed reversal/adjustment workflow';
    else raise exception 'Unsupported entity';
  end case;
  if p_entity in ('orders','issues') then
    execute format('select status from public.%I where id=$1 and not coalesce(is_deleted,false) for update',v_table) into v_status using p_record_id;
    if not found or v_status <> 'DRAFT' then raise exception 'Only DRAFT documents can be deleted'; end if;
    if p_entity='orders' then
      select exists(select 1 from public.receipts where purchase_order_id=p_record_id and not coalesce(is_deleted,false)) into v_has_receipt;
      if v_has_receipt then raise exception 'Purchase orders linked to receipts cannot be deleted'; end if;
    end if;
    execute format('update public.%I as t set is_deleted=true,updated_at=now(),updated_by=coalesce(auth.jwt()->>''email'',auth.uid()::text) where t.id=$1 and not coalesce(t.is_deleted,false) returning to_jsonb(t)',v_table) into v_after using p_record_id;
  else
    execute format('update public.%I as t set is_deleted=true,is_active=false where t.id=$1 and not coalesce(t.is_deleted,false) returning to_jsonb(t)',v_table) into v_after using p_record_id;
  end if;
  if v_after is null then raise exception 'Record not found or already deleted'; end if;
  perform public.legacy_audit(v_table,p_record_id,'SOFT_DELETE',v_after);
  return p_record_id;
end $$;

-- Only authenticated sessions may invoke write RPCs.
revoke all on function public.legacy_audit(text,text,text,jsonb) from public, anon;
revoke all on function public.legacy_create_item(text,text,text,text,bigint,text) from public, anon;
revoke all on function public.legacy_create_vendor(text,text,text,text,text) from public, anon;
revoke all on function public.legacy_create_department(text,text,text,text) from public, anon;
revoke all on function public.legacy_create_staff(text,text,text) from public, anon;
revoke all on function public.legacy_create_purchase_order(text,date,text,jsonb) from public, anon;
revoke all on function public.legacy_record_receipt(text,text,date,text,jsonb) from public, anon;
revoke all on function public.legacy_create_issue_draft(text,text,text,date,text,jsonb) from public, anon;
revoke all on function public.legacy_approve_issue(text) from public, anon;
revoke all on function public.legacy_post_issue(text) from public, anon;
revoke all on function public.legacy_record_opening(text,text,date,numeric,double precision,text) from public, anon;
grant execute on function public.legacy_create_item(text,text,text,text,bigint,text) to authenticated;
revoke all on function public.legacy_create_item_v2(text,text,text,text,bigint,numeric,text) from public, anon;
grant execute on function public.legacy_create_item_v2(text,text,text,text,bigint,numeric,text) to authenticated;
revoke all on function public.legacy_next_item_code() from public, anon;
revoke all on function public.legacy_next_department_code() from public, anon;
grant execute on function public.legacy_next_item_code() to authenticated;
grant execute on function public.legacy_next_department_code() to authenticated;
grant execute on function public.legacy_create_vendor(text,text,text,text,text) to authenticated;
grant execute on function public.legacy_create_department(text,text,text,text) to authenticated;
grant execute on function public.legacy_create_staff(text,text,text) to authenticated;
grant execute on function public.legacy_create_purchase_order(text,date,text,jsonb) to authenticated;
grant execute on function public.legacy_record_receipt(text,text,date,text,jsonb) to authenticated;
grant execute on function public.legacy_create_issue_draft(text,text,text,date,text,jsonb) to authenticated;
grant execute on function public.legacy_approve_issue(text) to authenticated;
grant execute on function public.legacy_post_issue(text) to authenticated;
grant execute on function public.legacy_record_opening(text,text,date,numeric,double precision,text) to authenticated;
revoke all on function public.legacy_soft_delete_record(text,text) from public, anon;
revoke all on function public.legacy_update_record(text,text,jsonb) from public, anon;
grant execute on function public.legacy_soft_delete_record(text,text) to authenticated;
grant execute on function public.legacy_update_record(text,text,jsonb) to authenticated;

commit;
