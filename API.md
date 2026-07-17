# 空闲自习室查询接口约定

前端统一通过 `assets/js/services/campus-api.js` 导出的 `campusApi` 调用数据。
`assets/js/config/api-config.js` 的 `dataSource` 可设为：

- `mock`：使用本地模拟数据。
- `supabase`：通过 Data REST API 直接读取 Supabase。

Supabase 查询和字段转换集中在 `supabase-campus-api.js`，页面模块不直接依赖数据库
snake_case 字段。

## 页面层稳定接口

- `campusApi.getBuildings()`：教学楼列表
- `campusApi.getBuilding(buildingId)`：单个教学楼
- `campusApi.getFloors(buildingId)`：楼层状态列表
- `campusApi.getRooms(buildingId, floor)`：教室列表和今日日程
- `campusApi.getRoom(buildingId, floor, roomId)`：教室详情和今日日程

空闲率字段 `vacancy` 为整数百分比，计算口径为：所有当前空闲教室的空闲座位数 ÷ 这些教室的总座位数。

教室字段拆分为：

- `availabilityStatus`：`free`、`busy`、`closed`，由时间、课表和开放策略动态计算。
- `roomType`：`standard`、`laboratory`、`broadcast_studio`、`language_lab`、
  `computer_lab`、`lecture_hall`、`restroom`、`duty_room`、`office`、`other`。
- `studyPolicy`：`allowed`、`restricted`、`forbidden`。
- `operationalStatus`：`open`、`closed`、`maintenance`。
- `countsAsClassroom`：是否计入“教室总数”；卫生间、办公室和值班室为 `false`。

`schedule` 中每项依次为开始时间、结束时间、活动名称、活动类型。
