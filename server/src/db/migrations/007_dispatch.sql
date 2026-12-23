-- Final review: after the Review is signed and printed, the warehouse wraps, labels and photographs the shipment.
alter table packing_lists add column dispatched_at timestamptz;
alter table packing_lists add column dispatch_notes text;
-- Lists finished before this step existed count as already through it.
update packing_lists set dispatched_at = completed_at where status = 'completed';

create table dispatch_photos (
  id uuid primary key default gen_random_uuid(),
  packing_list_id uuid not null references packing_lists(id) on delete cascade,
  storage_key text not null,
  web_url text,
  sha256 text not null,
  bytes int,
  content_type text,
  uploaded_by uuid references users(id),
  created_at timestamptz not null default now(),
  unique (packing_list_id, sha256)
);
