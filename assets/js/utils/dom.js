/** 查询单个 DOM 元素。 */
export const $ = (selector, root = document) => root.querySelector(selector);

/** 查询多个 DOM 元素，并转换成可直接使用 map/forEach 的数组。 */
export const $$ = (selector, root = document) => [
  ...root.querySelectorAll(selector),
];

/** 显示统一的加载状态。 */
export function showLoading(element, message = "正在同步教室状态…") {
  element.innerHTML = `<div class="loading">${message}</div>`;
}

/** 为页面中的返回按钮绑定目标地址。 */
export function bindBackButton(url) {
  $$(".back").forEach((button) => {
    button.addEventListener("click", () => {
      window.location.href = url;
    });
  });
}
