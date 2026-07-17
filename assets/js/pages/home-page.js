import { campusApi } from "../services/campus-api.js";
import { $, showLoading } from "../utils/dom.js";
import { createVacancyBadge } from "../ui/common-ui.js";
import { getVacancyStatus } from "../utils/room-status.js";

/** 渲染首页的教学楼卡片列表。 */
export async function initHomePage() {
  const list = $("#building-list");
  showLoading(list);

  const refresh = async () => {
    const buildings = await campusApi.getBuildings();
    list.innerHTML = buildings
      .map((building) => {
        const status = getVacancyStatus(building.vacancy);
        return `
        <a class="building-card"
           href="building.html?building=${building.id}"
           style="background-image:url('${building.image}')">
          <div class="top">
            <div>
              <h2>${building.name}</h2>
              <div class="code">${building.shortName}</div>
            </div>
            ${createVacancyBadge(building.vacancy)}
          </div>
          <div class="building-stats">
            <div class="stat"><small>教室总数</small><strong>${building.totalRooms}</strong></div>
            <div class="stat"><small>可自习教室</small><strong>${building.freeRooms}</strong></div>
            <div class="ring-stat">
              <small>空闲座位率</small>
              <div class="ring ${status.className}" style="--p:${building.vacancy}"><b>${building.vacancy}%</b></div>
            </div>
          </div>
        </a>`;
      })
      .join("");
  };

  await refresh();
  return refresh;
}
