# JavaScript 从入口到页面的完整讲解

下面按浏览器实际加载顺序解释。ES Module 会先解析 `import`，再执行入口模块，因此理解顺序是：
配置和数据 → 工具 → API → 公共 UI → 页面模块 → `main.js`。

## 1. `config/api-config.js`

1. 文件注释说明该模块只负责数据源配置。
2. `export const API_CONFIG` 创建并导出配置对象，其他模块通过 `import` 使用它。
3. `dataSource: "mock"` 表示当前返回本地模拟数据；改为 `"supabase"` 后读取数据库。
4. `mockDelay: 120` 为模拟请求增加 120ms 延迟，让加载效果更接近真实网络。

## 2. `data/mock-data.js`

1. `CAMPUS_IMAGES` 保存教学楼背景图片地址，不导出，避免页面直接依赖图片表。
2. `BUILDING_SPECS` 用紧凑数组保存六栋楼的原始字段：编号、名称、简称、总教室、可自习教室、空闲率。
3. `FLOOR_SPECS` 按教学楼编号保存楼层统计，数组字段依次为楼层、总教室、可自习教室、空闲率。
4. `ROOM_SUFFIX_RANGES` 定义每栋楼房间号后两位的范围，例如西环为01～20、东环为21～40。
5. `getRoomType` 按楼栋、楼层和后缀识别卫生间、实验室、值班室、播音室、英语机房和办公室。
6. `getCapacity` 只为普通教室设置座位数，所有特殊空间容量均为0。
7. `createMockSchedule` 为普通教室生成几组可用 `previewTime` 验证的模拟日程。
8. `createMockRoom` 组合房间号、空间性质、自习策略、容量、空闲座位数和日程。
9. `export const MOCK_DATA` 将紧凑数组转换为带字段名的对象。这样页面拿到的是
   `building.name`，而不是难懂的 `building[1]`。
10. `Object.fromEntries` 把每栋楼的楼层数组转换成以教学楼编号为键的对象。
11. `createMockRooms(buildingId, floor)` 按真实房号范围生成指定楼层的全部空间。

## 3. `utils/dom.js`

1. `$` 是 `querySelector` 的短封装，返回第一个匹配元素。
2. `$$` 封装 `querySelectorAll`，并用展开运算符转换为数组。
3. `showLoading` 将统一的加载提示写入指定容器。
4. `bindBackButton` 找到所有 `.back` 按钮，为它们绑定点击跳转。
5. 这些函数只处理 DOM，不包含教学楼或教室业务，所以可以跨页面复用。

## 4. `utils/time.js`

1. `toMinutes("10:30")` 拆分小时和分钟，返回 `630`，便于比较日程先后。
2. `parsePreviewTime` 使用正则校验 URL 中的 `previewTime`，非法值返回 `null`。
3. `getCurrentMinutes` 优先使用演示时间，否则读取设备当前小时和分钟。
4. `timelinePercent` 先把分钟限制在 0–1440，防止异常值跑出时间轴。
5. 00:00–08:00 用 `minute / 3` 压缩；08:00–22:00 按原密度累加；22:00 后再次除以 3。
6. 最后除以总权重 1040 并乘 100，得到 CSS `top` 可用的百分比。
7. `dateFormatter` 和 `timeFormatter` 统一中文日期与 24 小时时间格式。

## 5. `utils/room-status.js`

1. 它导入时间工具，因为教室当前状态必须结合日程和当前分钟计算。
2. `getVacancyStatus` 把教学楼/楼层空闲率分成空闲、中等、拥挤三档。
3. `getAvailabilityStatus` 只把 `free/busy/closed` 状态转换为中文和 CSS 类名。
4. `getRoomTypeLabel` 单独解释普通教室、实验室、播音室、语音教室等空间性质。
5. `isFreeEvent` 识别“空闲时段”，避免把它当成课程画到时间轴上。
6. `deriveLiveRoom` 是核心业务函数：禁止自习或临时关闭的空间先计算为 `closed`。
7. 其余教室只保留今天 23:59 前开始的日程。
8. `currentEvent` 查找当前时间是否落在某个非空闲事项中。
9. 如果命中，返回新对象并把教室设为 `busy`，同时记录结束时间和活动名。
10. 如果未命中，继续查找下一条真实事项，将教室设为 `free`。
11. 没有后续事项时，`freeUntil` 统一设为 `23:59`，不会跨到明天。
12. `getSeatRatio` 计算空闲座位数除以总座位数，再返回百分比和语义色。

## 6. `services/supabase-rest.js`

1. 校验 Project URL 和公开 publishable/anon key 是否已经填写。
2. `selectRows` 把表名、字段、过滤器和排序转换为 Supabase Data REST 请求。
3. 公开 key 只放在 `apikey` 头中，写权限仍由数据库 RLS 控制。
4. 请求失败时保留 Supabase 状态码和错误详情，便于联调。

## 7. `services/supabase-campus-api.js`

1. 查询教学楼、楼层、`room_live_status` 和当天 `schedule_events`。
2. 根据实时状态和人数计算楼栋、楼层空闲率。
3. 将数据库 snake_case 字段转换为页面使用的 camelCase 字段。
4. 所有课表时间使用 `Asia/Shanghai` 格式化。

## 8. `services/campus-api.js`

1. 根据 `API_CONFIG.dataSource` 选择本地模拟适配器或 Supabase 适配器。
2. `campusApi` 仍导出五个稳定方法，页面无需了解当前数据来源。

## 9. `ui/common-ui.js`

1. `startClock` 定义内部 `update` 函数。
2. 每次更新会寻找所有 `[data-date]` 和 `[data-time]` 元素并写入格式化结果。
3. 演示模式下时间固定，日期仍显示今天。
4. 首次立即执行一次，随后每 30 秒刷新。
5. `createVacancyBadge` 调用状态工具，返回页面共用的状态标签 HTML。

## 10. `pages/home-page.js`

1. 导入 API、DOM 工具和状态标签组件。
2. `initHomePage` 找到教学楼列表并先显示加载状态。
3. `await campusApi.getBuildings()` 获取六栋楼。
4. `map` 把每栋楼转换为可点击卡片，`join("")` 合并为一次 DOM 更新。
5. 卡片链接携带 `building` 查询参数，后续页面据此读取目标教学楼。
6. CSS 自定义变量 `--p` 把空闲率传给环形进度条。

## 11. `pages/building-page.js`

1. 从 URL 读取 `building`，缺失时默认南教楼。
2. 返回按钮指向标准首页 `index.html`。
3. `Promise.all` 并行请求教学楼基本信息和楼层列表，减少等待时间。
4. 设置楼名、简称和总教室数。
5. 遍历楼层，根据空闲率给卡片、状态标签和进度条使用相同语义色。
6. 每张楼层卡片把教学楼编号和楼层写入下一级链接。

## 12. `pages/floor-page.js`

1. `setupTimePicker` 读取当前小时和分钟，生成 24 个小时选项。
2. 早于当前时间的小时被禁用，默认选择 23 时。
3. 分钟选项包括常用的五分钟步长、59 分和当前分钟。
4. 当选择当前小时，早于当前分钟的选项被禁用。
5. `createRoomCard` 集中负责卡片 HTML，避免筛选函数同时处理复杂模板。
6. `initFloorPage` 读取教学楼和楼层参数，并行获取楼名和教室列表。
7. 每个原始教室经过 `deriveLiveRoom`，得到符合当前时间的实时状态。
8. `activeFilter` 默认是 `free`，因此默认展示当前空闲教室。
9. `renderRooms` 依次处理标签、搜索词、下拉教室号和计划结束时间。
10. 当前空闲教室还必须满足 `freeUntil >= untilTime`，保证自习期间不会被课程打断。
11. 搜索有内容但空闲结果为 0 时，自动切回全部教室，确保实验室等记录仍能被找到。
12. 标签点击会清空搜索框和下拉框；搜索和下拉互相清空，避免隐藏条件叠加。
13. 所有监听器最后都调用 `renderRooms`，形成单一渲染入口。

## 13. `pages/classroom-page.js`

1. `createTimelineTicks` 创建 00:00、04:00……23:59 七条刻度，并使用同一个压缩比例。
2. `createTimelineEvents` 先去掉空闲事项，再按开始时间排序。
3. 每个事项根据当前分钟分为 `past`、`future` 或 `active`。
4. 事件的 `top` 和 `height` 都通过 `timelinePercent` 计算，因此和当前时间红线严格对齐。
5. `initClassroomPage` 读取教学楼、楼层、教室号，并构造保留演示时间的返回链接。
6. 教学楼和教室数据并行请求；找不到教室时提前返回错误提示。
7. 普通空闲教室显示总座位、剩余座位、空闲率和下一活动。
8. 使用中的教室只显示活动与结束时间，不显示座位估算提示。
9. 实验室或播音室隐藏整个日程面板并提前结束函数。
10. 普通教室生成刻度、课程事件和红色当前时间线，一次写入时间轴。

## 14. `main.js`

1. 顶部导入四个页面初始化函数、公共时钟、DOM 工具和演示时间校验。
2. `URLSearchParams` 统一解析当前地址参数。
3. `document.body.dataset.page` 读取 HTML 上的页面标识。
4. `pageInitializers` 是“页面名 → 初始化函数”的映射表。
5. `startClock(previewTime)` 在任何页面业务开始前启动公共时间显示。
6. 根据 `pageName` 找到当前页面入口，避免每个 HTML 引用一组不同脚本。
7. 初始化失败时，`catch` 记录技术错误，并给用户显示统一的友好提示。

## 为什么这样拆分

- 页面模块只负责页面交互，不负责请求细节。
- 服务层只负责取数据，不负责判断教室是否正在上课。
- 业务工具是纯函数，更容易单独测试。
- `main.js` 很薄，只承担应用启动和错误边界。
- 新增页面时只需增加一个 `pages/xxx-page.js`，再在映射表注册。
