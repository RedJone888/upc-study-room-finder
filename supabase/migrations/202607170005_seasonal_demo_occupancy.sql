-- 为演示人数增加“学期 / 周末 / 寒暑假”分层。
-- 可直接在已经执行过 202607170004_demo_occupancy_simulator.sql 的项目中运行。
--
-- 当前规则：
--   暑假：7月、8月；
--   寒假：1月20日至2月底；
--   其他日期再区分工作日和周末。
--
-- p_reset = true 会立即把当前符合条件的教室人数重置到合理范围；
-- Cron 继续调用无参数的 simulate_demo_occupancy()，每分钟只做小幅平滑变化。

create or replace function public.simulate_demo_occupancy_internal(
  p_reset boolean
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_observed_at timestamptz := date_trunc('minute', clock_timestamp());
  v_local_timestamp timestamp :=
    v_observed_at at time zone 'Asia/Shanghai';
  v_local_date date := v_local_timestamp::date;
  v_local_time time := v_local_timestamp::time;
  v_is_vacation boolean :=
    extract(month from v_local_date) in (7, 8)
    or (
      extract(month from v_local_date) = 1
      and extract(day from v_local_date) >= 20
    )
    or extract(month from v_local_date) = 2;
  v_is_weekend boolean :=
    extract(isodow from v_local_date) in (6, 7);
  v_updated_rooms integer := 0;
begin
  with eligible_rooms as (
    select
      room.id as room_id,
      room.capacity,
      latest.people_count as previous_count
    from public.rooms room
    left join public.occupancy_latest latest
      on latest.room_id = room.id
    where room.is_active
      and room.study_policy = 'allowed'
      and room.operational_status = 'open'
      and room.capacity > 0
      and not exists (
        select 1
        from public.schedule_events event
        where event.room_id = room.id
          and v_observed_at >= event.starts_at
          and v_observed_at < event.ends_at
      )
  ),
  occupancy_profiles as (
    select
      eligible_rooms.*,
      case
        -- 寒暑假：白天也只保留少量留校学生。
        when v_is_vacation then
          case
            when v_local_time < time '06:30' then 0.00
            when v_local_time < time '08:00' then 0.01
            when v_local_time < time '12:00' then 0.03
            when v_local_time < time '14:00' then 0.02
            when v_local_time < time '18:00' then 0.04
            when v_local_time < time '22:00' then 0.05
            else 0.01
          end
        -- 非假期周末：比工作日少，但仍可能有集中自习。
        when v_is_weekend then
          case
            when v_local_time < time '06:30' then 0.00
            when v_local_time < time '08:00' then 0.02
            when v_local_time < time '12:00' then 0.08
            when v_local_time < time '14:00' then 0.06
            when v_local_time < time '18:00' then 0.10
            when v_local_time < time '22:00' then 0.12
            else 0.03
          end
        -- 学期工作日。
        else
          case
            when v_local_time < time '06:30' then 0.00
            when v_local_time < time '08:00' then 0.02
            when v_local_time < time '12:00' then 0.18
            when v_local_time < time '14:00' then 0.10
            when v_local_time < time '18:00' then 0.22
            when v_local_time < time '22:00' then 0.28
            else 0.04
          end
      end::double precision as minimum_rate,
      case
        when v_is_vacation then
          case
            when v_local_time < time '06:30' then 0.01
            when v_local_time < time '08:00' then 0.04
            when v_local_time < time '12:00' then 0.12
            when v_local_time < time '14:00' then 0.08
            when v_local_time < time '18:00' then 0.15
            when v_local_time < time '22:00' then 0.18
            else 0.05
          end
        when v_is_weekend then
          case
            when v_local_time < time '06:30' then 0.02
            when v_local_time < time '08:00' then 0.08
            when v_local_time < time '12:00' then 0.22
            when v_local_time < time '14:00' then 0.18
            when v_local_time < time '18:00' then 0.28
            when v_local_time < time '22:00' then 0.35
            else 0.10
          end
        else
          case
            when v_local_time < time '06:30' then 0.02
            when v_local_time < time '08:00' then 0.08
            when v_local_time < time '12:00' then 0.40
            when v_local_time < time '14:00' then 0.25
            when v_local_time < time '18:00' then 0.45
            when v_local_time < time '22:00' then 0.58
            else 0.12
          end
      end::double precision as maximum_rate
    from eligible_rooms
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
        capacity * (
          minimum_rate
          + random() * (maximum_rate - minimum_rate)
        )
      )::integer as target_people,
      round((0.72 + random() * 0.20)::numeric, 3) as confidence
    from occupancy_profiles
  ),
  simulated as (
    select
      room_id,
      least(
        capacity,
        greatest(
          0,
          case
            -- 首次生成或手动重平衡时，直接进入当前日期与时段范围。
            when p_reset or previous_count is null then target_people
            -- 日常每分钟最多增减容量的2.5%，且不超过5人。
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

  -- 历史表仍只保留每15分钟快照。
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

-- 保留原来的无参数入口，现有 Cron 不需要修改。
create or replace function public.simulate_demo_occupancy()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
begin
  return public.simulate_demo_occupancy_internal(false);
end;
$function$;

revoke all on function public.simulate_demo_occupancy_internal(boolean)
from public, anon, authenticated;

revoke all on function public.simulate_demo_occupancy()
from public, anon, authenticated;

-- 执行升级脚本时立即重平衡一次，暑假不再保留原来的约50%人数。
select public.simulate_demo_occupancy_internal(true)
  as rebalanced_rooms_now;

-- 查看当前人数分布。暑假下午平均占用率通常应明显低于15%。
select
  count(*) as room_count,
  round(avg(latest.people_count)::numeric, 1) as average_people,
  round(
    100 * avg(
      latest.people_count::numeric / nullif(room.capacity, 0)
    ),
    1
  ) as average_occupancy_percent,
  min(latest.people_count) as minimum_people,
  max(latest.people_count) as maximum_people
from public.occupancy_latest latest
join public.rooms room on room.id = latest.room_id
where latest.observed_at >= now() - interval '5 minutes';
