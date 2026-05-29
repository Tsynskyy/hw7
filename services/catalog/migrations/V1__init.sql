create or replace function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create type product_status as enum ('ACTIVE', 'INACTIVE', 'ARCHIVED');

create table products (
  id          uuid primary key default gen_random_uuid(),
  name        varchar(255)   not null,
  description varchar(4000),
  price       decimal(12,2)  not null check (price > 0),
  stock       integer        not null check (stock >= 0),
  category    varchar(100)   not null,
  status      product_status not null default 'ACTIVE',
  seller_id   uuid,
  created_at  timestamptz    not null default now(),
  updated_at  timestamptz    not null default now()
);

create trigger products_set_updated_at
  before update on products
  for each row execute function set_updated_at();

create type discount_type as enum ('PERCENTAGE', 'FIXED_AMOUNT');

create table promo_codes (
  id               uuid primary key default gen_random_uuid(),
  code             varchar(20)   not null unique,
  discount_type    discount_type not null,
  discount_value   decimal(12,2) not null check (discount_value > 0),
  min_order_amount decimal(12,2) not null default 0 check (min_order_amount >= 0),
  max_uses         integer       not null check (max_uses > 0),
  current_uses     integer       not null default 0 check (current_uses >= 0),
  valid_from       timestamptz   not null,
  valid_until      timestamptz   not null,
  active           boolean       not null default true,
  created_at       timestamptz   not null default now()
);

create index idx_products_status   on products (status);
create index idx_products_category on products (category);
create index idx_products_seller   on products (seller_id);
