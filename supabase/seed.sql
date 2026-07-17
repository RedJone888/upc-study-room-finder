-- 初始学校与六栋教学楼。教室和课表应在确认真实数据后再导入。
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
  id, school_id, code, name, short_name, image_key, sort_order
)
values
  ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000001', '1', '南教楼', '南教', 'buildings/bldg-1.webp', 1),
  ('00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-000000000001', '2', '南堂楼', '南堂', 'buildings/bldg-2.webp', 2),
  ('00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-000000000001', '3', '讲堂群西廊', '西廊', 'buildings/bldg-3.webp', 3),
  ('00000000-0000-0000-0000-000000000104', '00000000-0000-0000-0000-000000000001', '4', '讲堂群东廊', '东廊', 'buildings/bldg-4.webp', 4),
  ('00000000-0000-0000-0000-000000000105', '00000000-0000-0000-0000-000000000001', '5', '讲堂群西环', '西环', 'buildings/bldg-5.webp', 5),
  ('00000000-0000-0000-0000-000000000106', '00000000-0000-0000-0000-000000000001', '6', '讲堂群东环', '东环', 'buildings/bldg-6.webp', 6)
on conflict (school_id, code) do update set
  name = excluded.name,
  short_name = excluded.short_name,
  image_key = excluded.image_key,
  sort_order = excluded.sort_order;
