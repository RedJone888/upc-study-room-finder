/** 教学楼图片。接入对象存储后，只需把这些相对路径替换为 CDN 地址。 */
const CAMPUS_IMAGES = [
  "assets/image/buildings/bldg-1.webp",
  "assets/image/buildings/bldg-2.webp",
  "assets/image/buildings/bldg-3.webp",
  "assets/image/buildings/bldg-4.webp",
  "assets/image/buildings/bldg-5.webp",
  "assets/image/buildings/bldg-6.webp",
];

/**
 * 教学楼固定元信息：
 * 编号、全称、简称、教室总数、当前可自习教室数、模拟空闲座位率。
 * “教室总数”不含厕所、办公室和值班室，但包含实验室等教学空间。
 */
const BUILDING_SPECS = [
  ["1", "南教楼", "南教", 113, 112, 72],
  ["2", "南堂楼", "南堂", 102, 99, 63],
  ["3", "讲堂群西廊", "西廊", 54, 54, 68],
  ["4", "讲堂群东廊", "东廊", 60, 60, 75],
  ["5", "讲堂群西环", "西环", 110, 110, 66],
  ["6", "讲堂群东环", "东环", 110, 110, 70],
];

/** 每层依次为：楼层、教室总数、当前可自习教室数、模拟空闲座位率。 */
const FLOOR_SPECS = {
  1: [[1, 19, 18, 69], [2, 18, 18, 63], [3, 19, 19, 74], [4, 19, 19, 70], [5, 19, 19, 77], [6, 19, 19, 80]],
  2: [[1, 17, 17, 64], [2, 17, 17, 61], [3, 17, 17, 69], [4, 17, 14, 56], [5, 17, 17, 71], [6, 17, 17, 66]],
  3: [[1, 9, 9, 65], [2, 9, 9, 72], [3, 9, 9, 68], [4, 9, 9, 73], [5, 9, 9, 64], [6, 9, 9, 70]],
  4: [[1, 10, 10, 73], [2, 10, 10, 77], [3, 10, 10, 69], [4, 10, 10, 75], [5, 10, 10, 72], [6, 10, 10, 79]],
  5: [[1, 17, 17, 62], [2, 17, 17, 67], [3, 19, 19, 71], [4, 19, 19, 65], [5, 19, 19, 69], [6, 19, 19, 74]],
  6: [[1, 17, 17, 68], [2, 17, 17, 64], [3, 19, 19, 73], [4, 19, 19, 70], [5, 19, 19, 76], [6, 19, 19, 67]],
};

/** 各楼房间号后两位的闭区间。 */
const ROOM_SUFFIX_RANGES = {
  1: [1, 20],
  2: [1, 18],
  3: [1, 10],
  4: [11, 20],
  5: [1, 20],
  6: [21, 40],
};

const NON_CLASSROOM_TYPES = new Set(["restroom", "duty_room", "office"]);

/** 根据楼栋、楼层和房间后缀识别空间性质。 */
function getRoomType(buildingId, floor, suffix) {
  if (
    (buildingId === "1" && suffix === 20) ||
    (buildingId === "2" && suffix === 18) ||
    (buildingId === "3" && suffix === 5) ||
    (buildingId === "5" && suffix === 13) ||
    (buildingId === "6" && suffix === 26)
  ) {
    return "restroom";
  }
  if (buildingId === "1" && floor === 1 && suffix === 1) return "laboratory";
  if (buildingId === "1" && floor === 2 && suffix === 9) return "duty_room";
  if (buildingId === "2" && floor === 4 && suffix === 9) return "broadcast_studio";
  if (
    buildingId === "2" &&
    floor === 4 &&
    (suffix === 8 || suffix === 10)
  ) {
    return "language_lab";
  }
  if (
    buildingId === "5" &&
    (floor === 1 || floor === 2) &&
    (suffix === 19 || suffix === 20)
  ) {
    return "office";
  }
  if (
    buildingId === "6" &&
    (floor === 1 || floor === 2) &&
    (suffix === 21 || suffix === 22)
  ) {
    return "office";
  }
  return "standard";
}

/** 只有普通教室设置座位；特殊空间的固定容量统一为0。 */
function getCapacity(buildingId, floor, suffix, roomType) {
  if (roomType !== "standard") return 0;
  if (
    buildingId === "1" &&
    floor === 6 &&
    (suffix === 10 || suffix === 12)
  ) {
    return 48;
  }
  if (buildingId === "1") return 120;
  if (buildingId === "2" || buildingId === "3" || buildingId === "4") {
    return 80;
  }
  return 128;
}

/**
 * 提供几组可用 previewTime 验证的模拟今日日程。
 * 数据库接入后，这里会由 schedule_events 接口返回的数据替代。
 */
function createMockSchedule(floor, suffix) {
  const variant = (floor + suffix) % 4;
  if (variant === 0) {
    return [
      ["08:00", "09:40", "课程", "course"],
      ["14:00", "15:40", "课程", "course"],
    ];
  }
  if (variant === 1) {
    return [
      ["10:00", "11:40", "课程", "course"],
      ["16:00", "17:40", "课程", "course"],
    ];
  }
  if (variant === 2) return [["13:00", "14:00", "预约会议", "meeting"]];
  return [];
}

/** 生成一个真实编号规则下的模拟空间。 */
function createMockRoom(buildingId, floor, suffix) {
  const roomType = getRoomType(buildingId, floor, suffix);
  const capacity = getCapacity(buildingId, floor, suffix, roomType);
  const roomNumber = `${floor}${String(suffix).padStart(2, "0")}`;
  const variation = (Number(buildingId) * 13 + floor * 7 + suffix * 3) % 31;
  const freeSeats =
    roomType === "standard"
      ? Math.max(0, Math.round(capacity * (0.82 - variation / 100)))
      : 0;

  return {
    id: roomNumber,
    roomType,
    studyPolicy: roomType === "standard" ? "allowed" : "forbidden",
    operationalStatus: "open",
    countsAsClassroom: !NON_CLASSROOM_TYPES.has(roomType),
    seats: capacity,
    freeSeats,
    schedule: roomType === "standard" ? createMockSchedule(floor, suffix) : [],
  };
}

export const MOCK_DATA = {
  buildings: BUILDING_SPECS.map((item, index) => ({
    id: item[0],
    name: item[1],
    shortName: item[2],
    totalRooms: item[3],
    freeRooms: item[4],
    vacancy: item[5],
    image: CAMPUS_IMAGES[index],
  })),
  floors: Object.fromEntries(
    Object.entries(FLOOR_SPECS).map(([buildingId, floors]) => [
      buildingId,
      floors.map((floor) => ({
        buildingId,
        floor: floor[0],
        totalRooms: floor[1],
        freeRooms: floor[2],
        vacancy: floor[3],
      })),
    ]),
  ),
};

/** 按楼栋真实房号范围生成指定楼层的全部空间。 */
export function createMockRooms(buildingId, floorValue) {
  const floor = Number(floorValue);
  const [firstSuffix, lastSuffix] =
    ROOM_SUFFIX_RANGES[buildingId] || ROOM_SUFFIX_RANGES[1];

  return Array.from(
    { length: lastSuffix - firstSuffix + 1 },
    (_, index) => createMockRoom(buildingId, floor, firstSuffix + index),
  );
}
