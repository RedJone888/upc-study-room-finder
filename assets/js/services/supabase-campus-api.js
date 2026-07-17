import { selectRows } from "./supabase-rest.js";

const SCHOOL_ID = "00000000-0000-0000-0000-000000000001";
const CAMPUS_TIME_ZONE = "Asia/Shanghai";

const timeOnlyFormatter = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: CAMPUS_TIME_ZONE,
});

const campusDateFormatter = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: CAMPUS_TIME_ZONE,
});

const buildingRecordCache = new Map();

function getCampusDayRange() {
  const campusDate = campusDateFormatter.format(new Date());
  const start = new Date(`${campusDate}T00:00:00+08:00`);
  return {
    start: start.toISOString(),
    end: new Date(start.getTime() + 86_400_000).toISOString(),
  };
}

function formatEventTime(value) {
  return timeOnlyFormatter.format(new Date(value));
}

function getBuildingImage(imageKey, code) {
  return imageKey
    ? `assets/image/${imageKey}`
    : `assets/image/buildings/bldg-${code}.webp`;
}

function aggregateRoomRows(rows) {
  const classrooms = rows.filter((room) => room.counts_as_classroom);
  const freeRooms = classrooms.filter(
    (room) =>
      room.study_policy === "allowed" &&
      room.availability_status === "free",
  );
  const roomsWithFreshSeats = freeRooms.filter(
    (room) => Number.isFinite(room.free_seats),
  );
  const totalFreeRoomSeats = roomsWithFreshSeats.reduce(
    (sum, room) => sum + room.capacity,
    0,
  );
  const totalFreeSeats = roomsWithFreshSeats.reduce(
    (sum, room) => sum + room.free_seats,
    0,
  );

  return {
    totalRooms: classrooms.length,
    freeRooms: freeRooms.length,
    vacancy: totalFreeRoomSeats
      ? Math.round((totalFreeSeats / totalFreeRoomSeats) * 100)
      : 0,
  };
}

function mapBuilding(record, liveRows) {
  return {
    id: record.code,
    databaseId: record.id,
    name: record.name,
    shortName: record.short_name,
    image: getBuildingImage(record.image_key, record.code),
    ...aggregateRoomRows(liveRows),
  };
}

async function getBuildingRecord(code) {
  if (!buildingRecordCache.has(code)) {
    buildingRecordCache.set(
      code,
      selectRows("buildings", {
        select: "id,code,name,short_name,image_key,sort_order",
        filters: [
          { column: "school_id", operator: "eq", value: SCHOOL_ID },
          { column: "code", operator: "eq", value: code },
          { column: "is_active", operator: "eq", value: "true" },
        ],
      }).then(([building]) => {
        if (!building) throw new Error(`未找到编号为 ${code} 的教学楼`);
        return building;
      }),
    );
  }
  return buildingRecordCache.get(code);
}

async function getLiveRowsForBuilding(buildingDatabaseId) {
  return selectRows("room_live_status", {
    select:
      "room_id,room_number,room_type,study_policy,operational_status,capacity,floor_id,floor_number,building_id,availability_status,observed_at,free_seats,confidence,counts_as_classroom",
    filters: [
      {
        column: "building_id",
        operator: "eq",
        value: buildingDatabaseId,
      },
    ],
    order: "floor_number.asc,room_number.asc",
  });
}

async function getSchedulesForRooms(roomIds) {
  if (!roomIds.length) return new Map();
  const { start, end } = getCampusDayRange();
  const rows = await selectRows("schedule_events", {
    select: "room_id,title,event_type,starts_at,ends_at",
    filters: [
      {
        column: "room_id",
        operator: "in",
        value: `(${roomIds.join(",")})`,
      },
      { column: "starts_at", operator: "lt", value: end },
      { column: "ends_at", operator: "gt", value: start },
    ],
    order: "starts_at.asc",
  });

  return rows.reduce((scheduleMap, event) => {
    const schedule = scheduleMap.get(event.room_id) || [];
    schedule.push([
      formatEventTime(event.starts_at),
      formatEventTime(event.ends_at),
      event.title,
      event.event_type,
    ]);
    scheduleMap.set(event.room_id, schedule);
    return scheduleMap;
  }, new Map());
}

function mapRoom(row, schedules) {
  return {
    id: row.room_number,
    databaseId: row.room_id,
    roomType: row.room_type,
    studyPolicy: row.study_policy,
    operationalStatus: row.operational_status,
    countsAsClassroom: row.counts_as_classroom,
    availabilityStatus: row.availability_status,
    seats: row.capacity,
    freeSeats: Number.isFinite(row.free_seats) ? row.free_seats : null,
    observedAt: row.observed_at,
    confidence: row.confidence,
    schedule: schedules.get(row.room_id) || [],
  };
}

export const supabaseCampusApi = {
  async getBuildings() {
    const [buildingRows, liveRows] = await Promise.all([
      selectRows("buildings", {
        select: "id,code,name,short_name,image_key,sort_order",
        filters: [
          { column: "school_id", operator: "eq", value: SCHOOL_ID },
          { column: "is_active", operator: "eq", value: "true" },
        ],
        order: "sort_order.asc",
      }),
      selectRows("room_live_status", {
        select:
          "building_id,study_policy,availability_status,capacity,free_seats,counts_as_classroom",
      }),
    ]);

    return buildingRows.map((building) =>
      mapBuilding(
        building,
        liveRows.filter((room) => room.building_id === building.id),
      ),
    );
  },

  async getBuilding(code) {
    const building = await getBuildingRecord(code);
    const liveRows = await getLiveRowsForBuilding(building.id);
    return mapBuilding(building, liveRows);
  },

  async getFloors(code) {
    const building = await getBuildingRecord(code);
    const [floorRows, liveRows] = await Promise.all([
      selectRows("floors", {
        select: "id,floor_number,display_name",
        filters: [
          {
            column: "building_id",
            operator: "eq",
            value: building.id,
          },
        ],
        order: "floor_number.asc",
      }),
      getLiveRowsForBuilding(building.id),
    ]);

    return floorRows.map((floor) => ({
      buildingId: code,
      floor: floor.floor_number,
      ...aggregateRoomRows(
        liveRows.filter((room) => room.floor_id === floor.id),
      ),
    }));
  },

  async getRooms(code, floorNumber) {
    const building = await getBuildingRecord(code);
    const rows = await selectRows("room_live_status", {
      select:
        "room_id,room_number,room_type,study_policy,operational_status,capacity,floor_id,floor_number,building_id,availability_status,observed_at,free_seats,confidence,counts_as_classroom",
      filters: [
        { column: "building_id", operator: "eq", value: building.id },
        { column: "floor_number", operator: "eq", value: floorNumber },
      ],
      order: "room_number.asc",
    });
    const schedules = await getSchedulesForRooms(
      rows.map((room) => room.room_id),
    );
    return rows.map((room) => mapRoom(room, schedules));
  },

  async getRoom(code, floorNumber, roomNumber) {
    const rooms = await supabaseCampusApi.getRooms(code, floorNumber);
    return rooms.find((room) => room.id === roomNumber) || null;
  },
};
