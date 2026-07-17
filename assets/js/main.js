import { initHomePage } from "./pages/home-page.js";
import { initBuildingPage } from "./pages/building-page.js";
import { initFloorPage } from "./pages/floor-page.js";
import { initClassroomPage } from "./pages/classroom-page.js";
import { startClock } from "./ui/common-ui.js";
import { $ } from "./utils/dom.js";
import { parsePreviewTime } from "./utils/time.js";

// URL 参数是四个页面共享的上下文，只在入口处解析一次。
const params = new URLSearchParams(window.location.search);
const previewTime = parsePreviewTime(params.get("previewTime"));
const pageName = document.body.dataset.page;

const pageInitializers = {
  home: initHomePage,
  building: initBuildingPage,
  floor: initFloorPage,
  classroom: initClassroomPage,
};

startClock(previewTime);

/** 防止慢网络下前一次刷新尚未结束，又发起一组重复请求。 */
function createRefreshRunner(refreshPage) {
  let refreshing = false;
  return async () => {
    if (refreshing || document.hidden) return;
    refreshing = true;
    try {
      await refreshPage();
    } catch (error) {
      // 自动刷新失败时保留页面上一次的有效数据，下个周期继续尝试。
      console.error("自动刷新数据失败", error);
    } finally {
      refreshing = false;
    }
  };
}

/** 在下一分钟开始后稍作等待，给数据库的分钟任务留出写入时间。 */
function startMinuteRefresh(refreshPage) {
  const runRefresh = createRefreshRunner(refreshPage);
  const now = new Date();
  const delay = (60 - now.getSeconds()) * 1_000 - now.getMilliseconds() + 2_000;
  let intervalId;

  const timeoutId = window.setTimeout(() => {
    runRefresh();
    intervalId = window.setInterval(runRefresh, 60_000);
  }, delay);

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) runRefresh();
  });

  return () => {
    window.clearTimeout(timeoutId);
    window.clearInterval(intervalId);
  };
}

// 根据 body 的 data-page 选择页面模块，避免四份 HTML 各自维护脚本列表。
const initializePage = pageInitializers[pageName];
if (initializePage) {
  initializePage({ params, previewTime })
    .then((refreshPage) => {
      // 演示时间是固定快照，不需要继续请求“当前”分钟数据。
      if (!previewTime && typeof refreshPage === "function") {
        startMinuteRefresh(refreshPage);
      }
    })
    .catch((error) => {
      console.error(error);
      const errorPanel = document.createElement("div");
      errorPanel.className = "panel empty";
      errorPanel.textContent = `数据加载失败：${error.message}`;
      $("main").replaceChildren(errorPanel);
    });
}
