create or replace function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create type order_status as enum ('CREATED', 'PAYMENT_PENDING', 'PAID', 'SHIPPED', 'COMPLETED', 'CANCELED');

create table orders (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid          not null,
  status          order_status  not null default 'CREATED',
  promo_code_id   uuid,
  total_amount    decimal(12,2) not null check (total_amount >= 0),
  discount_amount decimal(12,2) not null default 0 check (discount_amount >= 0),
  created_at      timestamptz   not null default now(),
  updated_at      timestamptz   not null default now()
);

create trigger orders_set_updated_at
  before update on orders
  for each row execute function set_updated_at();

create table order_items (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid          not null references orders(id) on delete cascade,
  product_id     uuid          not null,
  quantity       integer       not null check (quantity > 0),
  price_at_order decimal(12,2) not null check (price_at_order > 0)
);

create type operation_type as enum ('CREATE_ORDER', 'UPDATE_ORDER');

create table user_operations (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid           not null,
  operation_type operation_type not null,
  created_at     timestamptz    not null default now()
);

create index idx_orders_user_id        on orders (user_id);
create index idx_orders_status         on orders (status);
create index idx_order_items_order_id  on order_items (order_id);
create index idx_order_items_product_id on order_items (product_id);
create index idx_user_ops_user_type_ts on user_operations (user_id, operation_type, created_at desc);
