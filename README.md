# UPC Study Room Finder

> 中国石油大学（华东）空闲自习室查询
> A mobile-first study room availability app built with vanilla HTML, CSS, JavaScript and Supabase.

<p>
  <a href="https://upc-study-room-finder.vercel.app/"><strong>在线体验</strong></a>
  ·
  <a href="./docs/javascript-guide.md">前端架构说明</a>
  ·
  <a href="./docs/supabase-setup.md">数据库设计</a>
</p>

![HTML5](https://img.shields.io/badge/HTML5-semantic-E34F26?logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-responsive-1572B6?logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ES%20Modules-F7DF1E?logo=javascript&logoColor=111)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3FCF8E?logo=supabase&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-deployed-000?logo=vercel&logoColor=white)

<p align="center">
  <img src="./docs/screenshots/home.webp" width="30%" alt="教学楼空闲状态首页" />
  <img src="./docs/screenshots/floor.webp" width="30%" alt="楼层教室筛选页面" />
  <img src="./docs/screenshots/classroom.webp" width="30%" alt="教室状态与今日日程页面" />
</p>

## 项目简介

项目源自大学生创新创业项目构想，现作为前端开发作品集项目重新设计和实现。应用围绕
“现在去哪里自习”这一问题，提供从教学楼、楼层到具体教室的逐级查询，并展示实时估算
座位、可用时段和今日日程。

项目不是学校官方系统。教学楼和空间结构来自项目整理，课程、活动及分钟级人数用于功能
演示，其中动态人数由数据库定时任务在合理范围内平滑生成。

## 核心功能

- **四级查询路径**：教学楼 → 楼层 → 教室列表 → 教室详情。
- **实时空闲状态**：每分钟同步当前可自习教室数、剩余座位和空闲率。
- **时段筛选**：筛选在计划自习结束前不会被课程或会议打断的教室。
- **精确查找**：支持教室号搜索和下拉选择，并在详情返回后恢复筛选状态。
- **今日日程**：用压缩时间轴展示全天课程、会议与当前时间位置。
- **空间语义**：区分普通教室、实验室、办公室、值班室、卫生间等空间性质。
- **移动端交互**：固定页面信息区、独立列表滚动、明确的层级返回与首页入口。
- **实时刷新**：顶部时钟持续更新，数据库数据在整分钟后自动无闪烁刷新。

## 技术栈

| 领域 | 实现 |
| --- | --- |
| 前端 | 原生 HTML5、CSS3、JavaScript ES Modules |
| UI | Mobile-first、Flexbox、Grid、CSS variables、语义状态色 |
| 数据 | Supabase PostgreSQL、Data REST API、Row Level Security |
| 定时任务 | PostgreSQL `pg_cron`，分钟级人数模拟与30天历史清理 |
| 部署 | GitHub + Vercel 自动构建和 Preview Deployment |
| 工程化 | 数据源适配层、环境变量构建、静态资源筛选、模块化文档 |

## 前端实现亮点

### 1. 无框架的模块化架构

四个页面共享一个 JavaScript 入口，由 `body[data-page]` 分发到独立页面控制器。页面只
依赖稳定的 `campusApi`，无需了解底层使用 Mock 数据还是 Supabase。

```mermaid
flowchart LR
  HTML["HTML pages"] --> Main["main.js"]
  Main --> Pages["Page controllers"]
  Pages --> API["campus-api.js"]
  API --> Mock["Mock adapter"]
  API --> Supabase["Supabase REST adapter"]
  Pages --> Utils["Time & room status utilities"]
```

### 2. 可解释的状态计算

- 教室性质与实时状态分离，避免把实验室、卫生间等空间性质混入 `free / busy / closed`。
- 所有时间计算固定使用 `Asia/Shanghai`，不受访客设备时区影响。
- 空闲率按当前可自习教室的剩余座位总数计算，而不是简单统计空教室数量。
- 日程只计算当天 `00:00–23:59`，过去、进行中和未来活动使用不同视觉层级。

### 3. 连续且稳定的实时体验

- 数据刷新与时钟更新分离，避免整页重载和筛选条件丢失。
- 请求对齐整分钟，并为数据库 Cron 写入预留短暂延迟。
- 页面进入后台后暂停请求，重新回到前台时立即补充刷新。
- 自动刷新失败时保留上一次有效数据，下个周期继续尝试。

### 4. URL 驱动的筛选状态

当前标签、搜索内容、下拉教室和计划结束时间会写入详情页链接。用户从教室详情返回时
可以恢复原筛选；从教学楼重新进入其他楼层时则回到合理默认值。

## 数据与安全

前端使用 Supabase publishable key 只读访问 Data REST API。数据库表启用 RLS，
`anon` 角色仅获得页面需要的 `select` 权限；`secret/service_role` key 不会进入浏览器、
Git 仓库或 Vercel 构建产物。

主要数据包括：

- 学校、教学楼、楼层和教室元信息。
- 教室性质、座位容量和运行状态。
- 课程、讲座、会议及社团活动日程。
- 每间当前可自习教室的最新人数与历史采样。

完整 SQL、种子数据和安全策略位于 [`supabase/`](./supabase/)。

## 本地运行

1. 创建本地 Supabase 配置：

```bash
cp assets/js/config/supabase-config.example.js \
  assets/js/config/supabase-config.js
```

2. 填写 Project URL 与 publishable key，然后启动静态服务器：

```bash
python3 -m http.server 4173 --bind 127.0.0.1
```

3. 打开 `http://127.0.0.1:4173/`。

如需脱离数据库查看界面，可将
[`assets/js/config/api-config.js`](./assets/js/config/api-config.js) 中的数据源改为
`mock`。

## 生产构建与部署

Vercel 中配置以下环境变量：

```text
SUPABASE_URL
SUPABASE_PUBLISHABLE_KEY
```

构建脚本会生成浏览器配置、筛选未使用的原始图片，并只发布 `dist/`：

```bash
npm run build
python3 -m http.server 4175 --directory dist
```

脚本会拒绝 `sb_secret_...` 或包含 `service_role` 的密钥，避免高权限凭据进入前端。

## 项目结构

```text
.
├── index.html / building.html / floor.html / classroom.html
├── assets/
│   ├── css/                 # 基础布局、组件和页面样式
│   ├── image/               # Logo、favicon 与教学楼图片
│   └── js/
│       ├── pages/           # 页面控制器
│       ├── services/        # Mock / Supabase 数据适配
│       ├── utils/           # 时间、DOM 和状态计算
│       └── ui/              # 跨页面 UI
├── scripts/build.mjs        # Vercel 生产构建
├── supabase/                # Schema、Migration、Seed 与 Cron
└── docs/                    # JavaScript 与 Supabase 说明
```

## 进一步改进

- 增加教室收藏、最近访问和常用筛选方案，并使用本地存储保留个人偏好。
- 增加教学楼对比、空闲率排序和“适合自习多久”的快捷推荐。
- 使用现有演示历史数据展示分时段拥挤趋势和教室使用热力图。
- 支持 PWA 安装、离线页面、深色模式和更完整的无障碍访问。
- 补充自动化单元测试与端到端测试。
