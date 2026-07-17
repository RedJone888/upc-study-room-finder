# Supabase 建库与接入步骤

## 你不需要提供什么

- 不需要提供 Supabase 账号密码。
- 不要发送 `service_role` key、数据库密码或个人访问令牌。
- 后续连接网页只需要 Project URL 和公开的 `anon` key。

## 1. 创建项目

1. 登录 Supabase Dashboard。
2. 选择 **New project**。
3. 项目名称可使用 `upc-study-room`。
4. Region 选择离主要用户最近、实际访问测试最快的区域。
5. 保存数据库密码，但不要放进前端代码。

## 2. 建表并生成校园数据

打开 **SQL Editor**，按顺序执行：

1. `supabase/migrations/202607160001_initial_schema.sql`
2. 单独执行 `supabase/migrations/202607170002_room_space_types.sql`
3. 等第2步成功提交后，再单独执行 `supabase/seed-campus-data.sql`

第一份创建学校、教学楼、楼层、教室、课表、最新人数、历史人数表以及 RLS。
第二份增加卫生间、值班室、办公室等空间类型和统计视图。第三份按实际编号规则生成
6栋楼、36个楼层和588个空间。

新增 PostgreSQL enum 值必须先提交后才能使用，所以不要把第2、3步粘贴为同一次执行。
如果已经执行过初始结构和旧的 `seed.sql`，不要重跑初始结构，直接从第2步继续即可；
完整种子脚本会安全更新原有楼名。

执行完成后的汇总应为：

| 教学楼 | 空间数 | 教室数 | 可自习教室 | 自习座位 |
| --- | ---: | ---: | ---: | ---: |
| 南教楼 | 120 | 113 | 112 | 13296 |
| 南堂楼 | 108 | 102 | 99 | 7920 |
| 讲堂群西廊 | 60 | 54 | 54 | 4320 |
| 讲堂群东廊 | 60 | 60 | 60 | 4800 |
| 讲堂群西环 | 120 | 110 | 110 | 14080 |
| 讲堂群东环 | 120 | 110 | 110 | 14080 |

统计口径：

- `total_spaces`：包括卫生间、办公室和值班室在内的全部物理空间。
- `total_classrooms`：不含卫生间、办公室和值班室，但含实验室、播音室和英语机房。
- `study_rooms`：当前策略允许自习的普通教室。
- 特殊空间容量为0，不进入座位总数。

## 3. 图片存储（可选）

目前 Logo 和六张图片已经放在网站本地资源中，运行速度更直接，不必立刻配置 Storage。

如果以后希望管理员在线换图：

1. 在 SQL Editor 执行 `supabase/storage.sql`。
2. 在 Storage 的 `campus-assets` Bucket 中创建 `brand/` 和 `buildings/`。
3. 上传对应 WebP 文件。
4. 数据库的 `logo_path`、`image_key` 只保存对象路径，不保存图片二进制。

## 4. 获取网页连接信息

在 **Project Settings → API** 找到：

- Project URL
- `anon` / publishable key

编辑已经准备好的 `assets/js/config/supabase-config.js`，填入这两个公开值：

```js
export const SUPABASE_CONFIG = {
  url: "https://你的项目编号.supabase.co",
  publishableKey: "sb_publishable_...或旧版anon key",
  assetBucket: "campus-assets",
};
```

然后把 `assets/js/config/api-config.js` 中的 `dataSource` 从 `mock` 改为
`supabase`。不要填写 secret key、`service_role` key 或数据库密码。

## 5. 导入课表

基础教室已经由种子脚本生成。要导入项目附带的 2026-07 至 2027-02
模拟课表，在 SQL Editor 单独执行：

```text
supabase/seed-schedule-events.sql
```

脚本可重复执行，只会替换 `source_reference` 以 `seed-2026-27:` 开头的模拟日程，
不会删除以后导入的真实课表。它按学校2026—2027学年校历安排秋季教学周和寒假，
但每堂课时间采用项目指定的1小时50分钟时段。

以后导入真实课表时可准备 CSV：

```text
schedule_events.csv
room_number,title,event_type,starts_at,ends_at,source_reference
```

课表时间需要包含日期和时区，例如：

```text
2026-09-01T08:00:00+08:00
```

## 6. 每分钟人数如何写入

当前项目提供了一个纯数据库演示模拟器，不需要摄像头或后端。先确认已经启用
`pg_cron`，然后在 SQL Editor 单独执行：

```text
supabase/migrations/202607170004_demo_occupancy_simulator.sql
```

模拟器只处理同时满足以下条件的教室：

- `study_policy = allowed`
- `operational_status = open`
- 当前没有课程、会议、预约或其他活动
- 容量大于0且教室处于启用状态

它每分钟平滑更新 `occupancy_latest`：单分钟最多增减教室容量的2.5%，且不超过5人；
人数始终限制在0至教室容量之间。一天中不同时段使用不同的目标人数范围，夜间较少，
白天和晚间自习时段较多。

如果已经执行过初版模拟器，再执行下面的升级脚本：

```text
supabase/migrations/202607170005_seasonal_demo_occupancy.sql
```

升级版会区分学期工作日、周末和寒暑假。暑假下午的目标占用率为4%～15%，120座教室
通常约5～18人；非假期周末为10%～28%，学期工作日下午为22%～45%。执行脚本时会
立即重平衡一次当前人数，之后仍保持每分钟最多变化5人的平滑更新。

页面只需要读取 `occupancy_latest`。如果给545间教室每天每分钟都保存历史，30天最坏
会产生约2354万行，因此 `occupancy_samples` 只每15分钟保存一次快照，仍由30天清理
任务定期删除。

查看最近更新：

```sql
select
  r.room_number,
  latest.observed_at at time zone 'Asia/Shanghai' as observed_at_cn,
  latest.people_count,
  r.capacity,
  latest.confidence
from public.occupancy_latest latest
join public.rooms r on r.id = latest.room_id
order by latest.observed_at desc, r.room_number
limit 20;
```

停止演示任务：

```sql
select cron.unschedule('demo-occupancy-every-minute');
```

以后接入真实设备时，再改为以下流程。摄像头、传感器或人数识别程序不应该直接使用
网页的 anon key 写数据库：

```text
人数设备 → Edge Function / 后端 API → occupancy_latest + occupancy_samples
```

每次上报执行两个动作：

1. Upsert `occupancy_latest`，覆盖该教室最新人数。
2. Insert `occupancy_samples`，保存历史采样。

原始分钟数据建议只保留30～90天，长期数据聚合成5分钟或每小时记录。

## 7. 开启30天历史数据清理

在当前项目的 **Integrations → Cron** 中启用 `pg_cron`；也可以从
**Database → Extensions** 找到它。Dashboard 提示把扩展安装到 `pg_catalog`
属于正常情况：`pg_catalog` 是 PostgreSQL 已存在的系统目录 schema，不是另一个
需要开放给网站的扩展，也不会因此给匿名网页增加写权限。

扩展启用成功后执行：

```text
supabase/migrations/202607170003_occupancy_retention.sql
```

脚本每天北京时间03:15删除30天以前的 `occupancy_samples` 分钟记录。
`occupancy_latest` 每间教室只保留最新一条，不需要定期清理。

## 8. 前端数据读取

前端已经提供 `supabase-rest.js` 和 `supabase-campus-api.js`：

- `supabase-rest.js` 只负责公共配置校验和只读 Data REST 请求。
- `supabase-campus-api.js` 查询教学楼、楼层、实时状态与今日日程，并转换成页面字段。
- 首页和楼层空闲率在浏览器端根据最新人数计算。
- 连接失败时页面直接显示 Supabase 状态码和错误信息，方便检查 RLS 或字段问题。
