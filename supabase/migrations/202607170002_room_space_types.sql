-- 在初始结构之后单独执行本迁移。
-- PostgreSQL 新增 enum 值后需要先提交，再在下一次执行中使用这些值。

alter type public.room_type add value if not exists 'restroom';
alter type public.room_type add value if not exists 'duty_room';
alter type public.room_type add value if not exists 'office';

-- “是否计入教室总数”与“是否允许自习”是两个不同概念：
-- 实验室属于教学空间，但不允许自习；厕所、办公室和值班室不计入教室总数。
alter table public.rooms
  add column if not exists counts_as_classroom boolean not null default true;

-- occupancy_latest 也应自动刷新 updated_at。
drop trigger if exists occupancy_latest_set_updated_at
  on public.occupancy_latest;
create trigger occupancy_latest_set_updated_at
before update on public.occupancy_latest
for each row execute function public.set_updated_at();

-- 修正实时视图：只有教室可自习、当前无活动且人数数据未过期时才返回空闲座位。
create or replace view public.room_live_status
with (security_invoker = true)
as
with room_state as (
  select
    r.id as room_id,
    r.room_number,
    r.room_type,
    r.study_policy,
    r.operational_status,
    r.capacity,
    r.counts_as_classroom,
    f.id as floor_id,
    f.floor_number,
    b.id as building_id,
    b.name as building_name,
    case
      when r.study_policy = 'forbidden'
        or r.operational_status <> 'open' then 'closed'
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
    ol.people_count,
    ol.confidence
  from public.rooms r
  join public.floors f on f.id = r.floor_id
  join public.buildings b on b.id = f.building_id
  left join public.occupancy_latest ol on ol.room_id = r.id
  where r.is_active and b.is_active
)
select
  room_id,
  room_number,
  room_type,
  study_policy,
  operational_status,
  capacity,
  floor_id,
  floor_number,
  building_id,
  building_name,
  availability_status,
  observed_at,
  case
    when availability_status = 'free'
      and observed_at >= now() - interval '5 minutes'
    then greatest(capacity - people_count, 0)
    else null
  end as free_seats,
  confidence,
  counts_as_classroom
from room_state;

-- 基础统计视图不依赖实时人数，可用于教学楼和楼层的固定元信息。
create or replace view public.building_room_summary
with (security_invoker = true)
as
select
  b.id as building_id,
  b.code as building_code,
  b.name as building_name,
  count(r.id) as total_spaces,
  count(r.id) filter (where r.counts_as_classroom) as total_classrooms,
  count(r.id) filter (
    where r.counts_as_classroom
      and r.study_policy = 'allowed'
      and r.operational_status = 'open'
  ) as study_room_count,
  coalesce(sum(r.capacity) filter (where r.study_policy = 'allowed'), 0) as total_study_seats
from public.buildings b
left join public.floors f on f.building_id = b.id
left join public.rooms r on r.floor_id = f.id and r.is_active
where b.is_active
group by b.id, b.code, b.name;

create or replace view public.floor_room_summary
with (security_invoker = true)
as
select
  f.id as floor_id,
  f.building_id,
  f.floor_number,
  f.display_name,
  count(r.id) as total_spaces,
  count(r.id) filter (where r.counts_as_classroom) as total_classrooms,
  count(r.id) filter (
    where r.counts_as_classroom
      and r.study_policy = 'allowed'
      and r.operational_status = 'open'
  ) as study_room_count,
  coalesce(sum(r.capacity) filter (where r.study_policy = 'allowed'), 0) as total_study_seats
from public.floors f
left join public.rooms r on r.floor_id = f.id and r.is_active
group by f.id, f.building_id, f.floor_number, f.display_name;

grant select on public.room_live_status to anon, authenticated;
grant select on public.building_room_summary to anon, authenticated;
grant select on public.floor_room_summary to anon, authenticated;
