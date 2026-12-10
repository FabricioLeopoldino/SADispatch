create extension if not exists pgcrypto;

create table users (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  role text not null check (role in ('assistant','checker','manager','admin')),
  pin_hash text not null,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table settings (
  key text primary key,
  value jsonb not null
);
insert into settings (key, value) values ('separation_rule', 'true');

create table packing_lists (
  id uuid primary key default gen_random_uuid(),
  status text not null check (status in ('assembling','checking','rejected','final_review','completed')),
  customer_name text,
  ship_to jsonb,
  po_numbers text[] not null default '{}',
  order_pos jsonb not null default '{}',
  freight_carrier text,
  ship_date date,
  notes text,
  version int not null default 1,
  storage_folder text,
  documents jsonb not null default '{}',
  completed_at timestamptz,
  archived_orders text[],
  archived_pallet_count int,
  created_by uuid references users(id),
  exported_at timestamptz,
  export_sha256 text,
  purged_at timestamptz,
  purged_by uuid references users(id),
  created_at timestamptz not null default now()
);

create table order_snapshots (
  id uuid primary key default gen_random_uuid(),
  packing_list_id uuid not null references packing_lists(id) on delete cascade,
  order_number text not null,
  raw jsonb,
  fetched_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (packing_list_id, order_number)
);

create table order_lines (
  id uuid primary key default gen_random_uuid(),
  snapshot_id uuid not null references order_snapshots(id) on delete cascade,
  product_name text not null,
  quantity int not null,
  created_at timestamptz not null default now()
);

create table pallets (
  id uuid primary key default gen_random_uuid(),
  packing_list_id uuid not null references packing_lists(id) on delete cascade,
  position int not null,
  created_at timestamptz not null default now(),
  unique (packing_list_id, position) deferrable initially deferred
);

create table pallet_items (
  id uuid primary key default gen_random_uuid(),
  pallet_id uuid not null references pallets(id) on delete cascade,
  product_name text not null,
  display_name text not null,
  full_cartons int not null check (full_cartons >= 0),
  units_per_carton int not null check (units_per_carton > 0),
  position int not null,
  created_at timestamptz not null default now()
);

create table partial_cartons (
  id uuid primary key default gen_random_uuid(),
  pallet_item_id uuid not null references pallet_items(id) on delete cascade,
  units int not null check (units > 0),
  position int not null,
  created_at timestamptz not null default now()
);

create table photos (
  id uuid primary key default gen_random_uuid(),
  pallet_id uuid not null references pallets(id) on delete cascade,
  storage_key text not null,
  web_url text,
  sha256 text not null,
  bytes int not null,
  content_type text,
  uploaded_by uuid references users(id),
  created_at timestamptz not null default now(),
  unique (pallet_id, sha256)
);

create table line_checks (
  id uuid primary key default gen_random_uuid(),
  packing_list_id uuid not null references packing_lists(id) on delete cascade,
  pallet_item_id uuid not null references pallet_items(id) on delete cascade,
  round int not null,
  status text not null check (status in ('ok','error')),
  comment text,
  checked_by uuid references users(id),
  created_at timestamptz not null default now(),
  unique (pallet_item_id, round)
);

create table events (
  id uuid primary key default gen_random_uuid(),
  seq bigserial not null,
  packing_list_id uuid references packing_lists(id) on delete cascade,
  type text not null,
  user_id uuid references users(id),
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index events_pl_idx on events (packing_list_id, seq);
