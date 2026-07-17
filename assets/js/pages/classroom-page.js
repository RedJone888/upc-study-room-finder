import { campusApi } from "../services/campus-api.js";
import { $, bindBackButton } from "../utils/dom.js";
import {
  getCurrentMinutes,
  timelinePercent,
  timeFormatter,
  toMinutes,
} from "../utils/time.js";
import {
  deriveLiveRoom,
  getAvailabilityStatus,
  getRoomTypeLabel,
  getSeatRatio,
  isFreeEvent,
} from "../utils/room-status.js";

/** 创建 00:00–23:59 的时间刻度。 */
function createTimelineTicks() {
  return [0, 240, 480, 720, 960, 1200, 1439]
    .map((minute) => {
      const label =
        minute === 1439
          ? "23:59"
          : `${String(Math.floor(minute / 60)).padStart(2, "0")}:00`;
      const top = Math.min(99.3, timelinePercent(minute));
      return `<div class="time-tick" style="top:${top}%"><span>${label}</span></div>`;
    })
    .join("");
}

/** 把课程和会议渲染成时间轴中的绝对定位事件块。 */
function createTimelineEvents(schedule, currentMinute) {
  return schedule
    .filter((event) => !isFreeEvent(event))
    .sort((first, second) => toMinutes(first[0]) - toMinutes(second[0]))
    .map((event) => {
      const start = toMinutes(event[0]);
      const end = toMinutes(event[1]);
      const state = end <= currentMinute
        ? "past"
        : start > currentMinute
          ? "future"
          : "active";
      const top = timelinePercent(start);
      const height = Math.max(4, timelinePercent(end) - top);
      return `
        <div class="event ${state}" style="top:${top}%;height:${height}%">
          <time>${event[0]}–${event[1]}</time>
          <h3>${event[2]}</h3>
        </div>`;
    })
    .join("");
}

/** 初始化教室状态卡片和今日日程。 */
export async function initClassroomPage({ params, previewTime }) {
  const buildingId = params.get("building") || "1";
  const floor = params.get("floor") || "1";
  const roomId = params.get("room") || "101";
  const returnParams = new URLSearchParams({ building: buildingId, floor });
  ["filter", "until", "search", "selectedRoom", "previewTime"].forEach((key) => {
    const value = params.get(key);
    if (value) returnParams.set(key, value);
  });
  bindBackButton(`floor.html?${returnParams.toString()}`);

  const building = await campusApi.getBuilding(buildingId);
  $("#classroom-crumb").textContent = `${building.name} · ${floor} 层`;

  const refresh = async () => {
    const rawRoom = await campusApi.getRoom(buildingId, floor, roomId);
    if (!rawRoom) {
      $("main").innerHTML = '<div class="panel empty">未找到这个教室</div>';
      return;
    }

    const room = deriveLiveRoom(rawRoom, previewTime);
    const status = getAvailabilityStatus(room.availabilityStatus);
    const roomTypeLabel = getRoomTypeLabel(room.roomType);
    const countsAsClassroom = room.countsAsClassroom !== false;
    const available = room.availabilityStatus === "free";
    const ratio = getSeatRatio(room);
    const isRestroom = room.roomType === "restroom";

    $("#room-title").textContent = countsAsClassroom
      ? `${room.id} 教室`
      : `${room.id} ${roomTypeLabel}`;

    const statusHero = $("#status-hero");
    const schedulePanel = $("#schedule-panel");

    // 卫生间详情只保留空间名称，不展示自习状态、座位或日程。
    if (isRestroom) {
      $("#seat-estimate").hidden = true;
      statusHero.hidden = false;
      statusHero.className = "hero-status utility-hero";
      statusHero.innerHTML = '<div class="space-card-label">卫生间</div>';
      schedulePanel.hidden = true;
      return;
    }

    statusHero.hidden = false;
    statusHero.className = "hero-status";
    $("#seat-estimate").hidden = !(available && ratio.hasData);
    statusHero.classList.toggle("busy-hero", !available);
    const mainMetric = available
      ? `<div class="primary-seat">
           <small>剩余座位</small>
           <strong>${ratio.hasData ? room.freeSeats : "—"}</strong><span>个</span>
         </div>
         <div class="seat-meta">
           <div><small>总座位数</small><strong>${room.seats}</strong></div>
           <div><small>空闲率</small><strong>${ratio.hasData ? `${ratio.percent}%` : "—"}</strong></div>
         </div>`
      : `<div class="big">${room.availabilityStatus === "busy" ? `${room.freeUntil} 后空闲` : roomTypeLabel}</div>`;
    const nextMessage = available
      ? room.next
        ? `<strong>可用至 ${room.next}</strong>`
        : "今日没有后续课程或会议，可以安心自习。"
      : room.availabilityStatus === "busy"
        ? `当前活动：${room.nextName}，预计 ${room.freeUntil} 结束。`
        : countsAsClassroom
          ? `该空间为${roomTypeLabel}，不开放自习。`
          : `${roomTypeLabel}不计入教室及座位统计，不开放自习。`;

    statusHero.innerHTML = `
      <div class="label">当前状态</div>
      <h2>${status.label}</h2>
      ${mainMetric}
      <div class="next-event">${nextMessage}</div>`;

    // 所有不可自习的教学空间和特殊空间都不展示日程。
    schedulePanel.hidden = room.availabilityStatus === "closed";
    if (schedulePanel.hidden) return;

    const nowLabel = previewTime || timeFormatter.format(new Date());
    const currentMinute = getCurrentMinutes(previewTime);
    const nowTop = Math.min(99.2, Math.max(0.8, timelinePercent(currentMinute)));
    $("#timeline").innerHTML = `
      ${createTimelineTicks()}
      ${createTimelineEvents(room.schedule, currentMinute)}
      <div class="now-line" style="top:${nowTop}%">现在 ${nowLabel}</div>`;
  };

  await refresh();
  return refresh;
}
