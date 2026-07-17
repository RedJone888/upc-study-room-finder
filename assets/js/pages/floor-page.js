import { campusApi } from "../services/campus-api.js";
import { $, $$, bindBackButton } from "../utils/dom.js";
import { getCurrentMinutes } from "../utils/time.js";
import {
  deriveLiveRoom,
  getAvailabilityStatus,
  getRoomTypeLabel,
  getSeatRatio,
} from "../utils/room-status.js";

/** 为结束时间选择器生成小时和分钟选项。 */
function setupTimePicker(hourSelect, minuteSelect, previewTime) {
  const currentTotal = getCurrentMinutes(previewTime);
  const currentHour = Math.floor(currentTotal / 60);
  const currentMinute = currentTotal % 60;

  hourSelect.innerHTML = Array.from({ length: 24 }, (_, hour) => `
    <option value="${String(hour).padStart(2, "0")}"
      ${hour < currentHour ? "disabled" : ""}
      ${hour === 23 ? "selected" : ""}>
      ${String(hour).padStart(2, "0")}
    </option>`).join("");

  const refreshMinutes = () => {
    const selectedHour = Number(hourSelect.value);
    const previousValue = minuteSelect.value;
    const minuteValues = [
      ...new Set([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 59, currentMinute]),
    ].sort((a, b) => a - b);

    minuteSelect.innerHTML = minuteValues
      .map(
        (minute) => `
          <option value="${String(minute).padStart(2, "0")}"
            ${selectedHour === currentHour && minute < currentMinute ? "disabled" : ""}>
            ${String(minute).padStart(2, "0")}
          </option>`,
      )
      .join("");

    const fallback =
      selectedHour === currentHour
        ? String(currentMinute).padStart(2, "0")
        : previousValue || "59";
    const validOption = [...minuteSelect.options].find(
      (option) => option.value === fallback && !option.disabled,
    );
    minuteSelect.value =
      validOption?.value || [...minuteSelect.options].find((option) => !option.disabled).value;
  };

  refreshMinutes();
  return refreshMinutes;
}

/** 生成一个教室列表卡片。 */
function createRoomCard(
  room,
  buildingId,
  floor,
  previewTime,
  navigationState,
) {
  const status = getAvailabilityStatus(room.availabilityStatus);
  const available = room.availabilityStatus === "free";
  const ratio = getSeatRatio(room);
  const hasSeatEstimate = available && ratio.hasData;
  const isRestroom = room.roomType === "restroom";
  const previewSuffix = previewTime
    ? `&previewTime=${encodeURIComponent(previewTime)}`
    : "";
  const stateSuffix = navigationState ? `&${navigationState}` : "";

  const roomTypeLabel = getRoomTypeLabel(room.roomType);
  const countsAsClassroom = room.countsAsClassroom !== false;
  const roomTitle = countsAsClassroom
    ? `${room.id} 教室`
    : `${room.id} ${roomTypeLabel}`;
  const description = available
    ? roomTypeLabel
    : room.availabilityStatus === "busy"
      ? `约 ${room.freeUntil} 后空闲`
      : countsAsClassroom
        ? `不可自习 · ${roomTypeLabel}`
        : "特殊空间 · 不开放自习";
  const nextActivity = available
    ? room.next
      ? `${room.next} ${room.nextName}<br>开始`
      : "今天没有后续活动<br>可使用至 23:59"
    : room.availabilityStatus === "busy"
      ? `${room.freeUntil} 结束后<br>可进入自习`
      : "请勿进入自习";

  // 卫生间是公共设施，不应套用自习室的开放状态和座位提示。
  if (isRestroom) {
    return `
      <a class="room-card utility-card"
         href="classroom.html?building=${buildingId}&floor=${floor}&room=${room.id}${previewSuffix}${stateSuffix}">
        <h3>${room.id} 卫生间</h3>
        <p class="meta">特殊空间</p>
      </a>`;
  }

  return `
    <a class="room-card"
       href="classroom.html?building=${buildingId}&floor=${floor}&room=${room.id}${previewSuffix}${stateSuffix}">
      <div class="head">
        <div><h3>${roomTitle}</h3><p class="meta">${description}</p></div>
        <span class="status ${status.className}">${status.label}</span>
      </div>
      <div class="room-info">
        ${hasSeatEstimate
          ? `<div class="seat-block">
               <div class="seats"><strong>${room.freeSeats}</strong><span> / ${room.seats} 个空闲座位</span></div>
               <span class="seat-ratio ${ratio.className}">${ratio.percent}% 座位空闲</span>
             </div>`
          : available
            ? `<div class="seats"><span>实时人数正在更新</span></div>`
          : `<div class="seats"><span>${
              room.availabilityStatus === "busy"
                ? "暂不显示座位信息"
                : countsAsClassroom
                  ? "仅供教学专用"
                  : "不计入教室及座位统计"
            }</span></div>`}
        <div class="next">${nextActivity}</div>
      </div>
    </a>`;
}

/** 初始化楼层页的筛选、搜索和教室列表。 */
export async function initFloorPage({ params, previewTime }) {
  const buildingId = params.get("building") || "1";
  const floor = params.get("floor") || "1";
  bindBackButton(`building.html?building=${buildingId}`);

  const [building, initialRooms] = await Promise.all([
    campusApi.getBuilding(buildingId),
    campusApi.getRooms(buildingId, floor),
  ]);
  let rawRooms = initialRooms;

  $("#building-crumb").textContent = building.name;
  $("#floor-name").textContent = `${floor} 层`;
  if (previewTime) {
    $(".page-subtitle").textContent =
      `演示时间 ${previewTime} · 筛选不会被课程或会议打断的教室`;
  }

  const list = $("#room-list");
  const searchInput = $("#room-search");
  const roomSelect = $("#room-select");
  const hourSelect = $("#until-hour");
  const minuteSelect = $("#until-minute");
  let activeFilter = params.get("filter") === "all" ? "all" : "free";
  let pendingSelectedRoom = params.get("selectedRoom") || "";

  const refreshMinuteOptions = setupTimePicker(
    hourSelect,
    minuteSelect,
    previewTime,
  );

  const restoredUntil = params.get("until");
  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(restoredUntil || "")) {
    const [restoredHour, restoredMinute] = restoredUntil.split(":");
    hourSelect.value = restoredHour;
    refreshMinuteOptions();
    if ([...minuteSelect.options].some((option) => option.value === restoredMinute)) {
      minuteSelect.value = restoredMinute;
    }
  }

  searchInput.value = params.get("search") || "";
  $$(".chip").forEach((chip) => {
    chip.classList.toggle("active", chip.dataset.filter === activeFilter);
  });

  const renderRooms = () => {
    // 每次渲染都按此刻重新判断课程状态，不能复用进入页面时的状态。
    const rooms = rawRooms.map((room) => deriveLiveRoom(room, previewTime));
    const classrooms = rooms.filter((room) => room.countsAsClassroom !== false);
    const freeClassrooms = classrooms.filter(
      (room) => room.availabilityStatus === "free",
    );
    $("#floor-total-rooms").textContent = classrooms.length;
    $("#floor-free-rooms").textContent = freeClassrooms.length;

    const keyword = searchInput.value.trim();
    const selectedRoom = roomSelect.value;
    const untilTime = `${hourSelect.value}:${minuteSelect.value}`;
    let visibleRooms = rooms.filter(
      (room) =>
        activeFilter === "all" || room.availabilityStatus === activeFilter,
    );

    if (keyword) visibleRooms = visibleRooms.filter((room) => room.id.includes(keyword));
    if (selectedRoom) visibleRooms = visibleRooms.filter((room) => room.id === selectedRoom);
    if (activeFilter === "free") {
      visibleRooms = visibleRooms.filter(
        (room) => room.freeUntil && room.freeUntil >= untilTime,
      );
    }

    // 搜索到了教室但被“当前空闲”挡住时，自动回到全部教室。
    if (keyword && activeFilter === "free" && visibleRooms.length === 0) {
      activeFilter = "all";
      $$(".chip").forEach((chip) => {
        chip.classList.toggle("active", chip.dataset.filter === "all");
      });
      visibleRooms = rooms.filter((room) => room.id.includes(keyword));
    }

    // 把当前筛选条件带入详情页，返回时可原样恢复。
    const navigationParams = new URLSearchParams({
      filter: activeFilter,
      until: untilTime,
    });
    if (keyword) navigationParams.set("search", keyword);
    if (selectedRoom) navigationParams.set("selectedRoom", selectedRoom);

    $("#result-count").textContent = `${visibleRooms.length} 间符合条件`;
    list.innerHTML = visibleRooms.length
      ? visibleRooms
          .map((room) =>
            createRoomCard(
              room,
              buildingId,
              floor,
              previewTime,
              navigationParams.toString(),
            ),
          )
          .join("")
      : '<div class="panel empty">没有符合当前条件的教室，试试调整时间或筛选项。</div>';
  };

  $$(".chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      $$(".chip").forEach((item) => item.classList.remove("active"));
      chip.classList.add("active");
      activeFilter = chip.dataset.filter;
      searchInput.value = "";
      roomSelect.value = "";
      renderRooms();
    });
  });
  hourSelect.addEventListener("input", () => {
    refreshMinuteOptions();
    renderRooms();
  });
  minuteSelect.addEventListener("input", renderRooms);
  searchInput.addEventListener("input", () => {
    roomSelect.value = "";
    renderRooms();
  });
  roomSelect.addEventListener("input", () => {
    if (roomSelect.value) searchInput.value = "";
    renderRooms();
  });

  const refresh = async ({ request = true } = {}) => {
    if (request) rawRooms = await campusApi.getRooms(buildingId, floor);

    // 数据刷新时保留用户选择；如果教室已不存在，再回到“全部教室”。
    const selectedRoom = pendingSelectedRoom || roomSelect.value;
    roomSelect.innerHTML = `
      <option value="">全部教室</option>
      ${rawRooms.map((room) => `<option value="${room.id}">${room.id}</option>`).join("")}`;
    roomSelect.value = [...roomSelect.options].some(
      (option) => option.value === selectedRoom,
    )
      ? selectedRoom
      : "";
    pendingSelectedRoom = "";
    renderRooms();
  };

  await refresh({ request: false });
  return refresh;
}
