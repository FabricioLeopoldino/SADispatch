alter table packing_lists add column partial boolean not null default false;
alter table order_lines add column shopify_fulfilled int not null default 0;
alter table order_lines add column dispatch_shipped int not null default 0;
-- Units of each order line sent by a completed packing list. Kept when photos/details are purged,
-- so later shipments of the same order still know what already left.
create table shipments (
  id uuid primary key default gen_random_uuid(),
  packing_list_id uuid not null references packing_lists(id) on delete cascade,
  order_number text not null,
  product_name text not null,
  quantity int not null,
  created_at timestamptz not null default now()
);
create index shipments_order_idx on shipments (order_number, product_name)
