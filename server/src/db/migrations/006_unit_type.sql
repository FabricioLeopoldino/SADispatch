-- A packing list ships as pallets or as loose cartons (never both).
alter table packing_lists add column unit_type text not null default 'pallet' check (unit_type in ('pallet', 'carton'));
