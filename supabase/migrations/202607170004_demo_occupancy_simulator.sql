-- 演示用人数模拟器。
-- 前置条件：
--   1. 已执行初始结构、完整校园数据和课表数据；
--   2. 已启用 pg_cron。
--
-- 每分钟更新 occupancy_latest，页面会看到连续变化的实时人数。
-- occupancy_samples 每15分钟保存一次快照，避免30天产生两千多万行历史数据。

create or replace function public.simulate_demo_occupancy()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_observed_at timestamptz := date_trunc('minute', clock_timestamp());
  v_local_time time := (v_observed_at at time zone 'Asia/Shanghai')::time;
  v_updated_rooms integer := 0;
begin
  with eligible_rooms as (
    select
      r.id as room_id,
      r.capacity,
      latest.people_count as previous_count
    from public.rooms r
    left join public.occupancy_latest latest on latest.room_id = r.id
    where r.is_active
      and r.study_policy = 'allowed'
      and r.operational_status = 'open'
      and r.capacity > 0
      and not exists (
        select 1
        from public.schedule_events event
        where event.room_id = r.id
          and v_observed_at >= event.starts_at
          and v_observed_at < event.ends_at
      )
  ),
  targets as (
    select
      room_id,
      capacity,
      previous_count,
      least(
        5,
        greatest(1, ceil(capacity * 0.025)::integer)
      ) as step_limit,
      round(
        capacity * least(
          0.92::double precision,
          greatest(
            0.01::double precision,
            (
              case
                when v_local_time < time '06:30' then 0.01
                when v_local_time < time '08:00' then 0.10
                when v_local_time < time '12:00' then 0.48
                when v_local_time < time '14:00' then 0.30
                when v_local_time < time '18:00' then 0.52
                when v_local_time < time '22:00' then 0.62
                else 0.12
              end
              + (random() - 0.5) * 0.20
            )::double precision
          )
        )
      )::integer as target_people,
      round((0.72 + random() * 0.20)::numeric, 3) as confidence
    from eligible_rooms
  ),
  simulated as (
    select
      room_id,
      capacity,
      least(
        capacity,
        greatest(
          0,
          case
            -- 第一次生成时可以直接落在符合当前时段的合理区间。
            when previous_count is null then target_people
            -- 后续每分钟最多只增减2.5%容量，且绝不超过5人。
            else previous_count + greatest(
              -step_limit,
              least(step_limit, target_people - previous_count)
            )
          end
        )
      )::integer as people_count,
      confidence
    from targets
  )
  insert into public.occupancy_latest (
    room_id,
    observed_at,
    people_count,
    confidence,
    source
  )
  select
    room_id,
    v_observed_at,
    people_count,
    confidence,
    'estimate'::public.occupancy_source
  from simulated
  on conflict (room_id) do update set
    observed_at = excluded.observed_at,
    people_count = excluded.people_count,
    confidence = excluded.confidence,
    source = excluded.source;

  get diagnostics v_updated_rooms = row_count;

  -- 历史表只保留每15分钟的快照；同一分钟重复执行时使用 upsert。
  if mod(extract(minute from v_observed_at)::integer, 15) = 0 then
    insert into public.occupancy_samples (
      room_id,
      observed_at,
      people_count,
      confidence,
      source
    )
    select
      room_id,
      observed_at,
      people_count,
      confidence,
      source
    from public.occupancy_latest
    where observed_at = v_observed_at
    on conflict (room_id, observed_at) do update set
      people_count = excluded.people_count,
      confidence = excluded.confidence,
      source = excluded.source;
  end if;

  return v_updated_rooms;
end;
$function$;

-- 模拟函数只能由数据库管理角色和 Cron 调用，网页 anon/authenticated 无权执行。
revoke all on function public.simulate_demo_occupancy()
from public, anon, authenticated;

-- 立即生成第一批数据，返回本次更新的教室数量。
select public.simulate_demo_occupancy() as updated_rooms_now;

-- 每分钟运行一次。相同任务名称重复执行会更新原任务，不会叠加多个任务。
select cron.schedule(
  'demo-occupancy-every-minute',
  '* * * * *',
  $$select public.simulate_demo_occupancy();$$
);

-- 核对任务是否已启用。
select
  jobid,
  jobname,
  schedule,
  active,
  command
from cron.job
where jobname = 'demo-occupancy-every-minute';

-- 核对人数边界；invalid_people_count 应为0。
select
  count(*) as latest_room_count,
  count(*) filter (
    where latest.people_count < 0
       or latest.people_count > room.capacity
  ) as invalid_people_count,
  max(latest.observed_at) at time zone 'Asia/Shanghai' as latest_observed_at_cn
from public.occupancy_latest latest
join public.rooms room on room.id = latest.room_id;

-- 如需停止模拟，执行：
-- select cron.unschedule('demo-occupancy-every-minute');
