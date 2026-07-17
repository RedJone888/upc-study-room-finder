import { $$ } from "../utils/dom.js";
import { dateFormatter, timeFormatter } from "../utils/time.js";
import { getVacancyStatus } from "../utils/room-status.js";

/** 更新所有带 data-date / data-time 的公共时间区域。 */
export function startClock(previewTime = null) {
  const update = () => {
    const now = new Date();
    $$("[data-date]").forEach((element) => {
      element.textContent = dateFormatter.format(now);
    });
    $$("[data-time]").forEach((element) => {
      element.textContent = previewTime || timeFormatter.format(now);
    });
  };

  update();
  // 每秒更新，确保分钟跳变时顶部时间立即变化，而不是最多延迟 30 秒。
  return window.setInterval(update, 1_000);
}

/** 创建教学楼和楼层共用的拥挤状态标签。 */
export function createVacancyBadge(percent) {
  const status = getVacancyStatus(percent);
  return `<span class="status ${status.className}">${status.label}</span>`;
}
