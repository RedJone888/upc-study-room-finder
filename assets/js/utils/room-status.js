import { getCurrentMinutes, toMinutes } from "./time.js";

/** 根据空闲座位率得到文案和语义色类名。 */
export function getVacancyStatus(percent) {
  if (percent >= 65) return { label: "空闲", className: "free" };
  if (percent >= 35) return { label: "中等", className: "medium" };
  return { label: "拥挤", className: "busy" };
}

/** 将实时可用状态转换成界面文案；教室性质不再混入状态字段。 */
export function getAvailabilityStatus(status) {
  const statusMap = {
    free: { label: "当前空闲", className: "free" },
    busy: { label: "使用中", className: "busy" },
    closed: { label: "不可自习", className: "closed" },
  };
  return statusMap[status] || { label: "未知", className: "closed" };
}

/** 教室性质只描述空间用途，不代表它此刻是否空闲。 */
export function getRoomTypeLabel(roomType) {
  const roomTypeMap = {
    standard: "普通多媒体教室",
    laboratory: "实验室",
    broadcast_studio: "播音室",
    language_lab: "语音教室",
    computer_lab: "计算机教室",
    lecture_hall: "阶梯教室",
    restroom: "卫生间",
    duty_room: "值班室",
    office: "办公室",
  };
  return roomTypeMap[roomType] || "其他教学空间";
}

/** 判断一条日程是否只是空闲说明，而非真实课程或会议。 */
export function isFreeEvent(event) {
  return event[2].includes("空闲") || event[3] === "free";
}

/**
 * 根据当前时间重新计算教室状态。
 * 模拟数据中的 type 只是初始值，真正展示时必须以今日日程为准。
 */
export function deriveLiveRoom(rawRoom, previewTime = null) {
  const currentMinute = getCurrentMinutes(previewTime);
  const todaySchedule = (rawRoom.schedule || []).filter(
    (event) => toMinutes(event[0]) <= 1439,
  );

  // 不开放自习或临时关闭的空间统一进入 closed 状态，但保留 roomType 供界面解释原因。
  if (
    rawRoom.studyPolicy === "forbidden" ||
    rawRoom.operationalStatus !== "open"
  ) {
    return {
      ...rawRoom,
      schedule: todaySchedule,
      availabilityStatus: "closed",
      freeUntil: null,
      next: null,
      nextName: null,
    };
  }
  const currentEvent = todaySchedule.find(
    (event) =>
      toMinutes(event[0]) <= currentMinute &&
      currentMinute < toMinutes(event[1]) &&
      !isFreeEvent(event),
  );

  if (currentEvent) {
    return {
      ...rawRoom,
      schedule: todaySchedule,
      availabilityStatus: "busy",
      freeUntil: currentEvent[1],
      nextName: currentEvent[2],
      next: null,
    };
  }

  const nextEvent = todaySchedule.find(
    (event) =>
      toMinutes(event[0]) > currentMinute && !isFreeEvent(event),
  );
  return {
    ...rawRoom,
    schedule: todaySchedule,
    availabilityStatus: "free",
    freeUntil: nextEvent ? nextEvent[0] : "23:59",
    next: nextEvent?.[0] || null,
    nextName: nextEvent?.[2] || null,
  };
}

/** 计算单个教室的空闲座位比例及其语义色。 */
export function getSeatRatio(room) {
  const hasData =
    room.seats > 0 &&
    Number.isFinite(room.freeSeats);
  const percent = hasData
    ? Math.round((room.freeSeats / room.seats) * 100)
    : 0;
  const className = percent >= 50 ? "free" : percent >= 25 ? "medium" : "busy";
  return { percent, className, hasData };
}
