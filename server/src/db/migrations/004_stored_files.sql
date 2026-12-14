-- Photos and documents kept in the database, so they survive restarts of a host with a temporary disk.
create table stored_files (
  key text primary key,
  content bytea not null,
  content_type text,
  bytes integer not null,
  created_at timestamptz not null default now()
);
