-- IT-Империя: Симулятор разработки
-- PostgreSQL / Supabase schema (3NF)
-- Создание таблиц

create extension if not exists pgcrypto;

create table if not exists profiles (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  company_name text not null,
  balance numeric(12,2) not null default 10000 check (balance >= -1000000),
  reputation integer not null default 0,
  role text not null default 'user' check (role in ('user','admin')),
  is_blocked boolean not null default false,
  created_at timestamptz not null default now(),
  last_active_at timestamptz
);

create table if not exists employees_catalog (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  specialty text not null check (specialty in ('Frontend','Backend','Design','QA')),
  base_salary integer not null check (base_salary > 0),
  dev_speed integer not null check (dev_speed > 0),
  rarity text not null default 'common' check (rarity in ('common','rare','epic'))
);

create table if not exists company_staff (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  employee_id uuid not null references employees_catalog(id) on delete restrict,
  level integer not null default 1 check (level >= 1),
  stress integer not null default 0 check (stress between 0 and 100),
  status text not null default 'working' check (status in ('working','resting')),
  hired_at timestamptz not null default now(),
  unique (user_id, employee_id)
);

create table if not exists contracts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  difficulty integer not null check (difficulty between 1 and 5),
  reward integer not null check (reward > 0),
  required_points integer not null check (required_points > 0),
  deadline_sec integer not null check (deadline_sec > 0)
);

create table if not exists active_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  contract_id uuid not null references contracts(id) on delete restrict,
  progress numeric(6,2) not null default 0 check (progress >= 0 and progress <= 100),
  bugs_count integer not null default 0 check (bugs_count >= 0),
  started_at timestamptz not null default now(),
  deadline_at timestamptz not null,
  status text not null default 'active' check (status in ('active','done','failed'))
);

create table if not exists transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  amount numeric(12,2) not null,
  type text not null check (type in ('income','expense','penalty','info')),
  description text not null,
  created_at timestamptz not null default now()
);

-- Индексы
create index if not exists idx_company_staff_user on company_staff(user_id);
create index if not exists idx_active_projects_user on active_projects(user_id);
create index if not exists idx_transactions_user_created on transactions(user_id, created_at desc);

-- RLS (Supabase)
alter table profiles enable row level security;
alter table company_staff enable row level security;
alter table active_projects enable row level security;
alter table transactions enable row level security;
alter table contracts enable row level security;
alter table employees_catalog enable row level security;

-- Профили: пользователь видит/меняет только себя (кроме админа через сервисную роль)
create policy "profiles_select_own" on profiles for select using (auth.uid() = id);
create policy "profiles_update_own" on profiles for update using (auth.uid() = id);

-- Штат: только владелец
create policy "staff_select_own" on company_staff for select using (auth.uid() = user_id);
create policy "staff_insert_own" on company_staff for insert with check (auth.uid() = user_id);
create policy "staff_update_own" on company_staff for update using (auth.uid() = user_id);
create policy "staff_delete_own" on company_staff for delete using (auth.uid() = user_id);

-- Проекты: только владелец
create policy "projects_select_own" on active_projects for select using (auth.uid() = user_id);
create policy "projects_insert_own" on active_projects for insert with check (auth.uid() = user_id);
create policy "projects_update_own" on active_projects for update using (auth.uid() = user_id);

-- Транзакции: только чтение владельцем (вставка через RPC/сервер)
create policy "tx_select_own" on transactions for select using (auth.uid() = user_id);

-- Справочники: чтение всем авторизованным
create policy "contracts_read" on contracts for select using (auth.role() = 'authenticated');
create policy "catalog_read" on employees_catalog for select using (auth.role() = 'authenticated');

-- ВАЖНО: прямые начисления баланса клиентом запрещены.
-- Используйте RPC/Edge Functions для start_project, resolve_bug, tick, hire_employee, place_bid,
-- которые выполняются с проверками на сервере.
