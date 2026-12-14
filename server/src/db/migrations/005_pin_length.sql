-- How many digits each person's PIN has, so the login keypad knows when to check it (existing PINs have 4).
alter table users add column pin_length smallint not null default 4;
