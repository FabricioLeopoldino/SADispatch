-- A manager closes the balance of a split order (customer cancelled the rest, order edited, sent another way).
create table balance_closures (
  order_number text primary key,
  closed_by uuid references users(id),
  reason text not null,
  closed_at timestamptz not null default now()
)
