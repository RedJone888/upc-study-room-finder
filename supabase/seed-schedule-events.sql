-- 2026-07 至 2027-02 模拟课表、讲座、社团活动与会议预约。
-- 前置条件：已执行 initial_schema、room_space_types 和 seed-campus-data。
-- 本脚本只删除 source_reference 以 seed-2026-27: 开头的模拟日程，可重复执行。
-- 所有本地日期时间均按中国标准时间 Asia/Shanghai 转换为 timestamptz。

begin;

delete from public.schedule_events
where source_reference like 'seed-2026-27:%';

-- 1. 暑期、开学初以及寒假前后的少量校园活动。
with event_specs (
  building_code,
  room_number,
  event_date,
  start_time,
  end_time,
  title,
  event_type,
  reference_suffix
) as (
  values
    ('1', '116', date '2026-07-22', time '14:00', time '15:50', '人工智能赋能能源行业专题讲座', 'activity', 'summer-ai-energy'),
    ('2', '216', date '2026-07-29', time '19:00', time '20:50', '大学生创新创业项目交流会', 'activity', 'summer-innovation'),
    ('5', '315', date '2026-08-05', time '14:00', time '15:50', '科研诚信与学术规范讲座', 'activity', 'summer-research-ethics'),
    ('6', '339', date '2026-08-14', time '10:10', time '12:00', '暑期社会实践总结交流', 'activity', 'summer-practice'),
    ('1', '217', date '2026-08-21', time '16:10', time '18:00', '教学资源建设工作会议', 'meeting', 'summer-teaching-meeting'),
    ('2', '316', date '2026-08-28', time '14:00', time '15:50', '新学期学生社团负责人培训', 'activity', 'summer-club-training'),
    ('5', '415', date '2026-09-03', time '10:10', time '12:00', '迎新志愿服务协调会', 'meeting', 'welcome-volunteer'),
    ('6', '439', date '2026-09-05', time '19:00', time '20:50', '学生社团招新宣讲会', 'activity', 'club-recruitment'),
    ('1', '317', date '2026-09-19', time '14:00', time '15:50', '能源报国与青年成长主题讲座', 'activity', 'energy-youth-lecture'),
    ('2', '416', date '2026-09-20', time '19:00', time '20:50', '校园文化节筹备会议', 'meeting', 'culture-festival-meeting'),
    ('5', '515', date '2026-10-17', time '14:00', time '15:50', '求职简历与面试技巧讲座', 'activity', 'career-lecture'),
    ('6', '539', date '2026-11-14', time '14:00', time '15:50', '低碳校园创新案例分享会', 'activity', 'low-carbon-campus'),
    ('1', '417', date '2026-12-12', time '14:00', time '15:50', '大学生学术写作专题讲座', 'activity', 'academic-writing'),
    ('2', '516', date '2027-01-09', time '10:10', time '12:00', '寒假社会实践安全教育', 'activity', 'winter-safety'),
    ('5', '615', date '2027-02-21', time '14:00', time '15:50', '新学期社团工作说明会', 'activity', 'spring-club-briefing'),
    ('6', '639', date '2027-02-27', time '14:00', time '15:50', '海洋能源前沿技术讲座', 'activity', 'spring-ocean-energy')
),
resolved_events as (
  select
    r.id as room_id,
    e.event_date,
    e.start_time,
    e.end_time,
    e.title,
    e.event_type::public.schedule_event_type as event_type,
    'seed-2026-27:event:' || e.reference_suffix as source_reference
  from event_specs e
  join public.buildings b
    on b.code = e.building_code
   and b.school_id = '00000000-0000-0000-0000-000000000001'
  join public.floors f on f.building_id = b.id
  join public.rooms r
    on r.floor_id = f.id
   and r.room_number = e.room_number
  where r.study_policy = 'allowed'
    and r.operational_status = 'open'
    and r.is_active
)
insert into public.schedule_events (
  room_id,
  title,
  event_type,
  starts_at,
  ends_at,
  source_reference
)
select
  room_id,
  title,
  event_type,
  (event_date + start_time) at time zone 'Asia/Shanghai',
  (event_date + end_time) at time zone 'Asia/Shanghai',
  source_reference
from resolved_events;

-- 2. 秋季学期常规课程。
-- 选取各楼层前10间普通教室排课；白天排课概率较高，晚间明显较低。
-- 部分课程单双周上课，部分课程在第16周结束。
with ranked_rooms as (
  select
    r.id as room_id,
    r.room_number,
    f.floor_number,
    b.code as building_code,
    row_number() over (
      partition by b.code, f.floor_number
      order by r.room_number
    ) as room_rank
  from public.rooms r
  join public.floors f on f.id = r.floor_id
  join public.buildings b on b.id = f.building_id
  where b.school_id = '00000000-0000-0000-0000-000000000001'
    and r.room_type = 'standard'
    and r.study_policy = 'allowed'
    and r.operational_status = 'open'
    and r.is_active
),
active_rooms as (
  select *
  from ranked_rooms
  where room_rank <= 10
),
weekdays(weekday) as (
  values (1), (2), (3), (4), (5)
),
class_slots(slot_id, start_time, end_time) as (
  values
    (1, time '08:00', time '09:50'),
    (2, time '10:10', time '12:00'),
    (3, time '14:00', time '15:50'),
    (4, time '16:10', time '18:00'),
    (5, time '20:00', time '21:50')
),
course_catalog(course_index, course_name) as (
  values
    (0, '高等数学'),
    (1, '大学英语'),
    (2, '大学物理'),
    (3, '线性代数'),
    (4, '程序设计基础'),
    (5, '数据结构'),
    (6, '工程力学'),
    (7, '大学化学'),
    (8, '电工电子学'),
    (9, '概率论与数理统计'),
    (10, '马克思主义基本原理'),
    (11, '中国近现代史纲要'),
    (12, '思想道德与法治'),
    (13, '石油工程导论'),
    (14, '油气储运基础'),
    (15, '能源经济学'),
    (16, '机械设计基础'),
    (17, '工程制图')
),
section_candidates as (
  select
    ar.*,
    wd.weekday,
    cs.slot_id,
    cs.start_time,
    cs.end_time,
    (
      ar.room_number::integer
      + ar.floor_number * 11
      + ar.building_code::integer * 17
      + wd.weekday * 7
      + cs.slot_id * 13
    ) as pattern_key
  from active_rooms ar
  cross join weekdays wd
  cross join class_slots cs
),
course_sections as (
  select
    sc.*,
    cc.course_name,
    mod(sc.pattern_key, 10) as week_mode,
    case
      when mod(sc.pattern_key, 5) = 0 then date '2026-12-25'
      else date '2027-01-08'
    end as section_end_date
  from section_candidates sc
  join course_catalog cc
    on cc.course_index = mod(sc.pattern_key, 18)
  where
    (
      sc.slot_id <= 4
      and mod(sc.pattern_key, 5) in (0, 1)
    )
    or (
      sc.slot_id = 5
      and mod(sc.pattern_key, 11) = 0
    )
),
teaching_dates as (
  select generated_date::date as course_date
  from generate_series(
    date '2026-09-01',
    date '2027-01-08',
    interval '1 day'
  ) generated_date
  where extract(isodow from generated_date) between 1 and 5
    and generated_date::date not between date '2026-09-25' and date '2026-09-27'
    and generated_date::date not between date '2026-10-01' and date '2026-10-07'
    and generated_date::date not between date '2027-01-01' and date '2027-01-03'
),
scheduled_courses as (
  select
    cs.*,
    td.course_date,
    1 + ((td.course_date - date '2026-08-31') / 7) as teaching_week
  from course_sections cs
  join teaching_dates td
    on extract(isodow from td.course_date) = cs.weekday
   and td.course_date <= cs.section_end_date
),
filtered_courses as (
  select *
  from scheduled_courses
  where week_mode not in (0, 1)
     or (week_mode = 0 and mod(teaching_week, 2) = 1)
     or (week_mode = 1 and mod(teaching_week, 2) = 0)
)
insert into public.schedule_events (
  room_id,
  title,
  event_type,
  starts_at,
  ends_at,
  source_reference
)
select
  room_id,
  course_name || ' · ' ||
    lpad(building_code, 2, '0') ||
    floor_number::text ||
    lpad(mod(pattern_key, 30)::text, 2, '0') || '班',
  'course'::public.schedule_event_type,
  (course_date + start_time) at time zone 'Asia/Shanghai',
  (course_date + end_time) at time zone 'Asia/Shanghai',
  'seed-2026-27:autumn:' ||
    room_id::text || ':' ||
    to_char(course_date, 'YYYYMMDD') || ':' ||
    slot_id::text
from filtered_courses;

-- 3. 秋季学期中穿插的零星会议预约，均使用未参与常规排课的教室。
with reservation_specs (
  building_code,
  room_number,
  event_date,
  start_time,
  end_time,
  title,
  event_type,
  reference_suffix
) as (
  values
    ('1', '117', date '2026-09-16', time '19:00', time '20:50', '学院学生工作例会', 'meeting', 'student-affairs-0916'),
    ('2', '217', date '2026-09-23', time '16:10', time '18:00', '本科教学研讨会议预约', 'reservation', 'teaching-review-0923'),
    ('5', '115', date '2026-09-29', time '19:00', time '20:50', '辩论队训练场地预约', 'reservation', 'debate-0929'),
    ('6', '139', date '2026-10-14', time '16:10', time '18:00', '研究生学术沙龙筹备会', 'meeting', 'graduate-salon-1014'),
    ('1', '217', date '2026-10-21', time '19:00', time '20:50', '志愿服务项目组会议', 'meeting', 'volunteer-1021'),
    ('2', '317', date '2026-10-28', time '16:10', time '18:00', '课程建设项目讨论会', 'meeting', 'course-project-1028'),
    ('5', '215', date '2026-11-04', time '19:00', time '20:50', '机器人协会活动场地预约', 'reservation', 'robot-club-1104'),
    ('6', '239', date '2026-11-11', time '16:10', time '18:00', '大学生竞赛指导会议', 'meeting', 'competition-1111'),
    ('1', '317', date '2026-11-18', time '19:00', time '20:50', '英语演讲社训练预约', 'reservation', 'english-club-1118'),
    ('2', '417', date '2026-11-25', time '16:10', time '18:00', '教学质量反馈座谈会', 'meeting', 'quality-feedback-1125'),
    ('5', '315', date '2026-12-02', time '19:00', time '20:50', '创新创业团队项目讨论', 'meeting', 'startup-team-1202'),
    ('6', '339', date '2026-12-09', time '16:10', time '18:00', '学生组织年度总结筹备会', 'meeting', 'student-union-1209'),
    ('1', '417', date '2026-12-16', time '19:00', time '20:50', '考研经验分享活动预约', 'reservation', 'postgrad-sharing-1216'),
    ('2', '517', date '2026-12-23', time '16:10', time '18:00', '期末考试考务协调会', 'meeting', 'exam-coordination-1223'),
    ('5', '415', date '2027-01-06', time '19:00', time '20:50', '寒假社会实践项目会议', 'meeting', 'winter-practice-0106'),
    ('6', '439', date '2027-02-24', time '19:00', time '20:50', '新学期志愿服务项目会议', 'meeting', 'spring-volunteer-0224')
),
resolved_reservations as (
  select
    r.id as room_id,
    s.event_date,
    s.start_time,
    s.end_time,
    s.title,
    s.event_type::public.schedule_event_type as event_type,
    'seed-2026-27:reservation:' || s.reference_suffix as source_reference
  from reservation_specs s
  join public.buildings b
    on b.code = s.building_code
   and b.school_id = '00000000-0000-0000-0000-000000000001'
  join public.floors f on f.building_id = b.id
  join public.rooms r
    on r.floor_id = f.id
   and r.room_number = s.room_number
  where r.study_policy = 'allowed'
    and r.operational_status = 'open'
    and r.is_active
)
insert into public.schedule_events (
  room_id,
  title,
  event_type,
  starts_at,
  ends_at,
  source_reference
)
select
  room_id,
  title,
  event_type,
  (event_date + start_time) at time zone 'Asia/Shanghai',
  (event_date + end_time) at time zone 'Asia/Shanghai',
  source_reference
from resolved_reservations;

-- 4. 寒假结束后的第一周只生成较稀疏的新学期预览课。
with ranked_rooms as (
  select
    r.id as room_id,
    r.room_number,
    f.floor_number,
    b.code as building_code,
    row_number() over (
      partition by b.code, f.floor_number
      order by r.room_number
    ) as room_rank
  from public.rooms r
  join public.floors f on f.id = r.floor_id
  join public.buildings b on b.id = f.building_id
  where b.school_id = '00000000-0000-0000-0000-000000000001'
    and r.room_type = 'standard'
    and r.study_policy = 'allowed'
    and r.operational_status = 'open'
    and r.is_active
),
spring_slots(slot_id, start_time, end_time) as (
  values
    (1, time '08:00', time '09:50'),
    (2, time '10:10', time '12:00'),
    (3, time '14:00', time '15:50'),
    (4, time '16:10', time '18:00')
),
spring_dates as (
  select generated_date::date as course_date
  from generate_series(
    date '2027-02-22',
    date '2027-02-26',
    interval '1 day'
  ) generated_date
),
spring_candidates as (
  select
    rr.*,
    ss.slot_id,
    ss.start_time,
    ss.end_time,
    sd.course_date,
    (
      rr.room_number::integer
      + rr.floor_number * 7
      + rr.building_code::integer * 13
      + extract(isodow from sd.course_date)::integer * 11
      + ss.slot_id * 17
    ) as pattern_key
  from ranked_rooms rr
  cross join spring_slots ss
  cross join spring_dates sd
  where rr.room_rank <= 6
)
insert into public.schedule_events (
  room_id,
  title,
  event_type,
  starts_at,
  ends_at,
  source_reference
)
select
  room_id,
  (array[
    '大学英语',
    '高等数学',
    '大学物理',
    '程序设计基础',
    '工程制图',
    '大学化学'
  ])[mod(pattern_key, 6) + 1] || ' · 新学期试排',
  'course'::public.schedule_event_type,
  (course_date + start_time) at time zone 'Asia/Shanghai',
  (course_date + end_time) at time zone 'Asia/Shanghai',
  'seed-2026-27:spring-preview:' ||
    room_id::text || ':' ||
    to_char(course_date, 'YYYYMMDD') || ':' ||
    slot_id::text
from spring_candidates
where mod(pattern_key, 6) = 0;

commit;

-- 执行完成后返回按月份和类型统计的模拟日程数量。
select
  to_char(starts_at at time zone 'Asia/Shanghai', 'YYYY-MM') as month,
  event_type,
  count(*) as event_count
from public.schedule_events
where source_reference like 'seed-2026-27:%'
group by month, event_type
order by month, event_type;

-- 检查是否意外产生同一教室时间重叠；正常结果应为0行。
select
  first_event.room_id,
  first_event.id as first_event_id,
  second_event.id as second_event_id,
  first_event.starts_at,
  first_event.ends_at,
  second_event.starts_at,
  second_event.ends_at
from public.schedule_events first_event
join public.schedule_events second_event
  on second_event.room_id = first_event.room_id
 and second_event.id > first_event.id
 and tstzrange(
       first_event.starts_at,
       first_event.ends_at,
       '[)'
     ) && tstzrange(
       second_event.starts_at,
       second_event.ends_at,
       '[)'
     )
where first_event.source_reference like 'seed-2026-27:%'
  and second_event.source_reference like 'seed-2026-27:%'
limit 20;
