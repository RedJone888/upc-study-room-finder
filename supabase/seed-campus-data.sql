-- 完整校园基础数据。
-- 先单独执行 202607170002_room_space_types.sql，确认成功后再执行本文件。
-- 本脚本使用 upsert，可重复执行，不会重复创建楼层和房间。

insert into public.schools (id, name, short_name, logo_path, timezone)
values (
  '00000000-0000-0000-0000-000000000001',
  '中国石油大学（华东）',
  'UPC',
  'brand/upc-logo.webp',
  'Asia/Shanghai'
)
on conflict (id) do update set
  name = excluded.name,
  short_name = excluded.short_name,
  logo_path = excluded.logo_path,
  timezone = excluded.timezone;

insert into public.buildings (
  id, school_id, code, name, short_name, image_key, sort_order, is_active
)
values
  ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000001', '1', '南教楼', '南教', 'buildings/bldg-1.webp', 1, true),
  ('00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-000000000001', '2', '南堂楼', '南堂', 'buildings/bldg-2.webp', 2, true),
  ('00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-000000000001', '3', '讲堂群西廊', '西廊', 'buildings/bldg-3.webp', 3, true),
  ('00000000-0000-0000-0000-000000000104', '00000000-0000-0000-0000-000000000001', '4', '讲堂群东廊', '东廊', 'buildings/bldg-4.webp', 4, true),
  ('00000000-0000-0000-0000-000000000105', '00000000-0000-0000-0000-000000000001', '5', '讲堂群西环', '西环', 'buildings/bldg-5.webp', 5, true),
  ('00000000-0000-0000-0000-000000000106', '00000000-0000-0000-0000-000000000001', '6', '讲堂群东环', '东环', 'buildings/bldg-6.webp', 6, true)
on conflict (school_id, code) do update set
  name = excluded.name,
  short_name = excluded.short_name,
  image_key = excluded.image_key,
  sort_order = excluded.sort_order,
  is_active = excluded.is_active;

-- 六栋教学楼均创建1至6层。
insert into public.floors (building_id, floor_number, display_name)
select
  b.id,
  floor_number,
  floor_number || ' 层'
from public.buildings b
cross join generate_series(1, 6) as floor_number
where b.school_id = '00000000-0000-0000-0000-000000000001'
  and b.code in ('1', '2', '3', '4', '5', '6')
on conflict (building_id, floor_number) do update set
  display_name = excluded.display_name;

-- 根据每栋楼的号码范围生成588个空间。
with building_ranges(building_code, first_suffix, last_suffix) as (
  values
    ('1', 1, 20),   -- 南教
    ('2', 1, 18),   -- 南堂
    ('3', 1, 10),   -- 西廊
    ('4', 11, 20),  -- 东廊
    ('5', 1, 20),   -- 西环
    ('6', 21, 40)   -- 东环
),
generated_spaces as (
  select
    b.code as building_code,
    f.id as floor_id,
    f.floor_number,
    suffix,
    f.floor_number::text || lpad(suffix::text, 2, '0') as room_number
  from public.buildings b
  join building_ranges br on br.building_code = b.code
  join public.floors f on f.building_id = b.id
  cross join lateral generate_series(br.first_suffix, br.last_suffix) as suffix
  where b.school_id = '00000000-0000-0000-0000-000000000001'
),
classified_spaces as (
  select
    *,
    case
      when building_code = '1' and suffix = 20 then 'restroom'
      when building_code = '2' and suffix = 18 then 'restroom'
      when building_code = '3' and suffix = 5 then 'restroom'
      when building_code = '5' and suffix = 13 then 'restroom'
      when building_code = '6' and suffix = 26 then 'restroom'
      when building_code = '1' and floor_number = 1 and suffix = 1 then 'laboratory'
      when building_code = '1' and floor_number = 2 and suffix = 9 then 'duty_room'
      when building_code = '2' and floor_number = 4 and suffix = 9 then 'broadcast_studio'
      when building_code = '2' and floor_number = 4 and suffix in (8, 10) then 'language_lab'
      when building_code = '5'
        and floor_number in (1, 2) and suffix in (19, 20) then 'office'
      when building_code = '6'
        and floor_number in (1, 2) and suffix in (21, 22) then 'office'
      else 'standard'
    end::public.room_type as room_type
  from generated_spaces
)
insert into public.rooms (
  floor_id,
  room_number,
  room_type,
  capacity,
  study_policy,
  operational_status,
  closed_reason,
  counts_as_classroom,
  is_active
)
select
  floor_id,
  room_number,
  room_type,
  case
    when room_type <> 'standard' then 0
    when building_code = '1'
      and floor_number = 6 and suffix in (10, 12) then 48
    when building_code = '1' then 120
    when building_code = '2' then 80
    when building_code in ('3', '4') then 80
    when building_code in ('5', '6') then 128
    else 0
  end as capacity,
  case
    when room_type = 'standard'
    then 'allowed'::public.study_policy
    else 'forbidden'::public.study_policy
  end as study_policy,
  'open'::public.operational_status as operational_status,
  case room_type
    when 'restroom' then '卫生间，不作为自习空间'
    when 'duty_room' then '值班室，不开放自习'
    when 'office' then '办公室，不开放自习'
    when 'laboratory' then '实验室，不开放自习'
    when 'broadcast_studio' then '播音室，不开放自习'
    when 'language_lab' then '英语机房，不开放自习'
    else null
  end as closed_reason,
  room_type not in ('restroom', 'duty_room', 'office') as counts_as_classroom,
  true as is_active
from classified_spaces
on conflict (floor_id, room_number) do update set
  room_type = excluded.room_type,
  capacity = excluded.capacity,
  study_policy = excluded.study_policy,
  operational_status = excluded.operational_status,
  closed_reason = excluded.closed_reason,
  counts_as_classroom = excluded.counts_as_classroom,
  is_active = excluded.is_active;

-- 执行完成后返回核对结果。
select
  b.code,
  b.name,
  count(r.id) as total_spaces,
  count(r.id) filter (where r.counts_as_classroom) as total_classrooms,
  count(r.id) filter (where r.study_policy = 'allowed') as study_rooms,
  sum(r.capacity) as total_study_seats
from public.buildings b
join public.floors f on f.building_id = b.id
join public.rooms r on r.floor_id = f.id
where b.school_id = '00000000-0000-0000-0000-000000000001'
group by b.code, b.name
order by b.code;
