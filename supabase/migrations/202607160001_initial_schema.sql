-- 中国石油大学（华东）空闲自习室查询：初始数据库结构
-- 可直接复制到 Supabase Dashboard -> SQL Editor 执行。

create extension if not exists pgcrypto;

create type public.room_type as enum (
  'standard',
  'laboratory',
  'broadcast_studio',
  'language_lab',
  'computer_lab',
  'lecture_hall',
  'other'
);

create type public.study_policy as enum ('allowed', 'restricted', 'forbidden');
create type public.operational_status as enum ('open', 'closed', 'maintenance');
create type public.schedule_event_type as enum (
  'course',
  'meeting',
  'reservation',
  'activity',
  'exam'
);
create type public.occupancy_source as enum ('sensor', 'manual', 'estimate');

create table public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  short_name text,
  logo_path text,
  timezone text not null default 'Asia/Shanghai',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.buildings (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  code text not null,
  name text not null,
  short_name text,
  image_key text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (school_id, code)
);

create table public.floors (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings(id) on delete cascade,
  floor_number smallint not null,
  display_name text not null,
  unique (building_id, floor_number)
);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  floor_id uuid not null references public.floors(id) on delete cascade,
  room_number text not null,
  room_type public.room_type not null default 'standard',
  capacity integer not null default 0 check (capacity >= 0),
  study_policy public.study_policy not null default 'allowed',
  operational_status public.operational_status not null default 'open',
  closed_reason text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (floor_id, room_number)
);

create table public.schedule_events (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms(id) on delete cascade,
  title text not null,
  event_type public.schedule_event_type not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  source_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

-- 网站实时读取这张小表：每间教室永远只有一行最新人数。
create table public.occupancy_latest (
  room_id uuid primary key references public.rooms(id) on delete cascade,
  observed_at timestamptz not null,
  people_count integer not null check (people_count >= 0),
  confidence numeric(4, 3) check (confidence between 0 and 1),
  source public.occupancy_source not null default 'sensor',
  updated_at timestamptz not null default now()
);

-- 历史分钟采样只用于分析，不应直接给普通网页读取。
create table public.occupancy_samples (
  room_id uuid not null references public.rooms(id) on delete cascade,
  observed_at timestamptz not null,
  people_count integer not null check (people_count >= 0),
  confidence numeric(4, 3) check (confidence between 0 and 1),
  source public.occupancy_source not null default 'sensor',
  primary key (room_id, observed_at)
);

create index schedule_events_room_time_idx
  on public.schedule_events (room_id, starts_at, ends_at);
create index occupancy_samples_time_idx
  on public.occupancy_samples (observed_at desc);
create index rooms_floor_active_idx
  on public.rooms (floor_id, is_active);

-- 统一维护 updated_at，避免每次更新时由客户端自己填写。
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger schools_set_updated_at
before update on public.schools
for each row execute function public.set_updated_at();
create trigger buildings_set_updated_at
before update on public.buildings
for each row execute function public.set_updated_at();
create trigger rooms_set_updated_at
before update on public.rooms
for each row execute function public.set_updated_at();
create trigger schedule_events_set_updated_at
before update on public.schedule_events
for each row execute function public.set_updated_at();

-- 实时状态视图：closed 优先，其次判断当前是否处在课程/会议中。
create view public.room_live_status
with (security_invoker = true)
as
select
  r.id as room_id,
  r.room_number,
  r.room_type,
  r.study_policy,
  r.operational_status,
  r.capacity,
  f.id as floor_id,
  f.floor_number,
  b.id as building_id,
  b.name as building_name,
  case
    when r.study_policy = 'forbidden' or r.operational_status <> 'open' then 'closed'
    when exists (
      select 1
      from public.schedule_events se
      where se.room_id = r.id
        and now() >= se.starts_at
        and now() < se.ends_at
    ) then 'busy'
    else 'free'
  end as availability_status,
  ol.observed_at,
  case
    when ol.observed_at >= now() - interval '5 minutes'
    then greatest(r.capacity - ol.people_count, 0)
    else null
  end as free_seats,
  ol.confidence
from public.rooms r
join public.floors f on f.id = r.floor_id
join public.buildings b on b.id = f.building_id
left join public.occupancy_latest ol on ol.room_id = r.id
where r.is_active and b.is_active;

-- 所有公开表都启用 RLS。匿名用户只能读，不能改。
alter table public.schools enable row level security;
alter table public.buildings enable row level security;
alter table public.floors enable row level security;
alter table public.rooms enable row level security;
alter table public.schedule_events enable row level security;
alter table public.occupancy_latest enable row level security;
alter table public.occupancy_samples enable row level security;

create policy "public read schools" on public.schools
for select to anon, authenticated using (true);
create policy "public read active buildings" on public.buildings
for select to anon, authenticated using (is_active);
create policy "public read floors" on public.floors
for select to anon, authenticated using (true);
create policy "public read active rooms" on public.rooms
for select to anon, authenticated using (is_active);
create policy "public read schedules" on public.schedule_events
for select to anon, authenticated using (true);
create policy "public read latest occupancy" on public.occupancy_latest
for select to anon, authenticated using (true);

-- occupancy_samples 故意不创建匿名读取策略。
-- 传感器和后台写入请通过 Edge Function 或可信后端使用 service role。
grant usage on schema public to anon, authenticated;
grant select on public.schools to anon, authenticated;
grant select on public.buildings to anon, authenticated;
grant select on public.floors to anon, authenticated;
grant select on public.rooms to anon, authenticated;
grant select on public.schedule_events to anon, authenticated;
grant select on public.occupancy_latest to anon, authenticated;
grant select on public.room_live_status to anon, authenticated;
