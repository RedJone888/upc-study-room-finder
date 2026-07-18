# 数据库架构与 Supabase 设计

本文档描述 UPC Study Room Finder 的数据模型、实时状态计算、访问控制、演示数据策略和
数据生命周期。数据库使用 Supabase PostgreSQL；浏览器通过 Data REST API 只读访问
页面所需数据。

## 设计目标

- 分离校园元信息、课表、最新人数和历史人数，控制查询成本。
- 将空间用途、自习策略、运行状态和实时状态作为独立维度。
- 为浏览器提供最小化只读权限，不在前端暴露高权限凭据。
- 保证首页、楼层和教室详情使用一致的状态及统计口径。
- 同时支持作品集演示数据和未来真实数据源接入。

## 逻辑模型

```mermaid
erDiagram
  SCHOOLS ||--o{ BUILDINGS : contains
  BUILDINGS ||--o{ FLOORS : contains
  FLOORS ||--o{ ROOMS : contains
  ROOMS ||--o{ SCHEDULE_EVENTS : schedules
  ROOMS ||--o| OCCUPANCY_LATEST : latest
  ROOMS ||--o{ OCCUPANCY_SAMPLES : history
```

### 核心表

| 表 | 用途 | 数据特征 |
| --- | --- | --- |
| `schools` | 学校名称、简称、Logo 路径和时区 | 低频更新 |
| `buildings` | 教学楼名称、简称、图片键和排序 | 低频更新 |
| `floors` | 楼层编号与展示名称 | 固定元信息 |
| `rooms` | 房间号、空间类型、容量和开放策略 | 固定或低频更新 |
| `schedule_events` | 课程、会议、预约、活动和考试 | 按时间范围查询 |
| `occupancy_latest` | 每间教室最新人数 | 每个教室最多一行 |
| `occupancy_samples` | 历史人数采样 | 时序数据，定期清理 |

所有业务时间使用 `timestamptz` 保存。学校记录的 `timezone` 为 `Asia/Shanghai`，
保证数据库存储使用 UTC 的同时，页面可以按青岛当地时间解释课表。

## 空间与状态模型

### 空间类型

`room_type` 描述空间的固定用途，包括：

```text
standard、laboratory、broadcast_studio、language_lab、
computer_lab、lecture_hall、restroom、duty_room、office、other
```

### 自习与运行状态

- `study_policy`：`allowed / restricted / forbidden`
- `operational_status`：`open / closed / maintenance`
- `counts_as_classroom`：控制该空间是否进入“总教室数”统计

这些字段解决不同维度的业务问题。例如实验室可以计入教学空间，但不允许自习；卫生间、
办公室和值班室既不允许自习，也不计入教室数量。

### 实时可用状态

`room_live_status` 视图按以下优先级生成 `availability_status`：

1. 禁止自习或未开放：`closed`
2. 当前存在课程、会议或活动：`busy`
3. 其他允许自习的教室：`free`

只有状态为 `free` 且人数数据在最近五分钟内更新时，视图才返回 `free_seats`。过期数据
返回 `null`，避免把旧人数误认为实时结果。

## 统计口径

`building_room_summary` 和 `floor_room_summary` 提供不依赖实时人数的基础统计。

| 指标 | 定义 |
| --- | --- |
| `total_spaces` | 全部物理空间，包括卫生间、办公室和值班室 |
| `total_classrooms` | `counts_as_classroom = true` 的教学空间 |
| `study_room_count` | 允许自习且当前开放的教室 |
| `total_study_seats` | 允许自习教室的总座位数 |

种子数据生成六栋教学楼、36 个楼层和 588 个物理空间：

| 教学楼 | 空间数 | 教室数 | 可自习教室 | 自习座位 |
| --- | ---: | ---: | ---: | ---: |
| 南教楼 | 120 | 113 | 112 | 13296 |
| 南堂楼 | 108 | 102 | 99 | 7920 |
| 讲堂群西廊 | 60 | 54 | 54 | 4320 |
| 讲堂群东廊 | 60 | 60 | 60 | 4800 |
| 讲堂群西环 | 120 | 110 | 110 | 14080 |
| 讲堂群东环 | 120 | 110 | 110 | 14080 |

特殊空间容量统一为 0，不进入自习座位统计。

## 课表模型

`schedule_events` 通过 `room_id` 关联教室，并保存：

- 标题和活动类型。
- `starts_at` 与 `ends_at`。
- 可选的外部来源标识 `source_reference`。

活动类型包括课程、会议、预约、社团活动和考试。数据库约束保证结束时间晚于开始时间，
`schedule_events_room_time_idx` 支持按教室和时间范围查询。

项目附带的 `seed-schedule-events.sql` 提供 2026 年 7 月至 2027 年 2 月的演示日程。
脚本只替换 `source_reference` 以 `seed-2026-27:` 开头的记录，不会删除未来导入的
真实数据。

## 人数数据

### 最新数据

`occupancy_latest` 以 `room_id` 为主键，每间教室始终只有一条最新记录。前端页面只读取
这张小表，从而避免在历史时序表中为每次刷新执行聚合查询。

字段包括：

- 观测时间 `observed_at`
- 当前人数 `people_count`
- 置信度 `confidence`
- 数据来源 `sensor / manual / estimate`

数据库约束保证人数不小于 0；实时视图使用
`greatest(capacity - people_count, 0)` 防止空闲座位出现负数。

### 历史数据

`occupancy_samples` 使用 `(room_id, observed_at)` 作为复合主键，用于趋势分析而非普通
页面查询。项目按 15 分钟保存一次演示快照，并通过 `pg_cron` 删除 30 天以前的记录，
在演示完整性和存储成本之间保持平衡。

未来接入真实设备后，可根据分析需求保留 30～90 天原始数据，并将长期数据聚合为
5 分钟或小时级记录。

## 演示人数模拟

项目提供纯数据库模拟器，用于在没有摄像头、门禁或传感器的情况下演示实时功能。
模拟器只处理同时满足以下条件的教室：

- 允许自习。
- 运行状态为开放。
- 当前没有课程、会议或预约。
- 容量大于 0 且教室记录有效。

人数每分钟平滑变化，单次变化不超过容量的 2.5% 且最多 5 人，并始终限制在
`0–capacity`。季节版本根据学期工作日、周末、寒暑假和一天中的时段设置不同目标区间，
避免暑假或深夜仍出现不合理的高占用率。

该模拟器只用于项目展示。真实人数应由可信后端写入：

```text
传感器或人数识别服务
        ↓
Edge Function / 后端 API
        ↓
occupancy_latest + occupancy_samples
```

浏览器公开密钥不承担任何人数写入职责。

## 访问控制

所有公开业务表均启用 Row Level Security（RLS）。

- `anon` 和 `authenticated` 角色只能读取页面所需的学校、教学楼、楼层、教室、课表和
  最新人数。
- 教学楼与教室读取策略仅返回启用记录。
- `occupancy_samples` 不提供匿名读取策略。
- 浏览器没有新增、修改或删除业务数据的权限。
- `service_role`、数据库密码和 secret key 不进入前端代码、Git 仓库或 Vercel 产物。

前端使用 publishable key 访问 Data REST API。该密钥可以公开，但它只能执行 RLS
策略允许的操作；真正的安全边界由数据库授权与行级策略共同构成。

## 图片资源

当前 Logo、favicon 和教学楼图片作为版本化静态资源随前端发布，避免为固定图片增加
数据库查询和 Storage 网络跳转。数据库只保留 `logo_path`、`image_key` 等资源标识，
不存储图片二进制。

如需后台在线换图，可以执行 `supabase/storage.sql` 创建 `campus-assets` Bucket，
并使用 `brand/` 与 `buildings/` 目录管理对象。固定资源继续随前端部署即可。

## 迁移与种子数据

数据库文件按职责分为 Schema Migration 和 Seed：

```text
supabase/
├── migrations/
│   ├── 202607160001_initial_schema.sql
│   ├── 202607170002_room_space_types.sql
│   ├── 202607170003_occupancy_retention.sql
│   ├── 202607170004_demo_occupancy_simulator.sql
│   └── 202607170005_seasonal_demo_occupancy.sql
├── seed-campus-data.sql
├── seed-schedule-events.sql
└── storage.sql
```

全新项目的执行顺序：

1. `202607160001_initial_schema.sql`
2. `202607170002_room_space_types.sql`
3. `seed-campus-data.sql`
4. `seed-schedule-events.sql`
5. 启用 `pg_cron`
6. `202607170003_occupancy_retention.sql`
7. `202607170004_demo_occupancy_simulator.sql`
8. `202607170005_seasonal_demo_occupancy.sql`

`room_space_types` 迁移新增 PostgreSQL enum 值，需要与使用这些值的种子脚本分开提交。
已经初始化的数据库应继续按迁移编号增量执行，不重复运行初始结构。

## 定时任务与保留策略

`pg_cron` 承担两类演示任务：

- 每分钟刷新符合条件教室的最新人数。
- 每天北京时间 03:15 清理 30 天以前的历史采样。

Supabase 将 `pg_cron` 安装在 `pg_catalog` 属于 PostgreSQL 扩展的正常配置，不会因此
向匿名用户开放写权限。

演示人数任务可通过以下 SQL 停止：

```sql
select cron.unschedule('demo-occupancy-every-minute');
```

## 前端读取边界

前端通过以下模块读取数据：

- `supabase-rest.js`：公共配置校验和只读 Data REST 请求。
- `supabase-campus-api.js`：组合楼栋、楼层、实时状态和今日日程，并转换为页面模型。
- `campus-api.js`：在 Supabase 与 Mock 数据之间提供稳定接口。

生产构建只注入 `SUPABASE_URL` 和 `SUPABASE_PUBLISHABLE_KEY`。任何需要高权限写入、
批量导入或设备上报的能力都应位于 Edge Function、服务端任务或受控管理工具中。
