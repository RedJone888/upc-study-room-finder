import { campusApi } from "../services/campus-api.js";
import { $, bindBackButton } from "../utils/dom.js";
import { getVacancyStatus } from "../utils/room-status.js";
import { createVacancyBadge } from "../ui/common-ui.js";

/** 渲染指定教学楼的楼层状态。 */
export async function initBuildingPage({ params }) {
  const buildingId = params.get("building") || "1";
  bindBackButton("index.html");

  const refresh = async () => {
    // 教学楼信息和楼层列表互不依赖，可以并行请求。
    const [building, floors] = await Promise.all([
      campusApi.getBuilding(buildingId),
      campusApi.getFloors(buildingId),
    ]);

    $("#building-name").textContent = building.name;
    $("#building-code").textContent =
      `${building.shortName} · 共 ${building.totalRooms} 间教室`;

    $("#floor-list").innerHTML = floors
      .map((floor) => {
        const status = getVacancyStatus(floor.vacancy);
        return `
        <a class="floor-card ${status.className}"
           href="floor.html?building=${buildingId}&floor=${floor.floor}">
          <div class="head">
            <h3>${floor.floor} 层</h3>
            ${createVacancyBadge(floor.vacancy)}
          </div>
          <div class="numbers">
            <div class="metric"><small>教室总数</small><strong>${floor.totalRooms}</strong></div>
            <div class="metric"><small>可自习教室</small><strong>${floor.freeRooms}</strong></div>
            <div class="metric"><small>空闲座位率</small><strong>${floor.vacancy}%</strong></div>
          </div>
          <div class="progress ${status.className}">
            <i style="width:${floor.vacancy}%"></i>
          </div>
        </a>`;
      })
      .join("");
  };

  await refresh();
  return refresh;
}
