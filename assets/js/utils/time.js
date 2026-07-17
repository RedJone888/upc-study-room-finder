/** 学校所在地时区，避免访客设备处在其他时区时把课表判断错一天。 */
export const CAMPUS_TIME_ZONE = "Asia/Shanghai";

/** 将 HH:MM 转换成从 00:00 开始累计的分钟数。 */
export function toMinutes(time) {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
}

/** 只接受合法的 24 小时制演示时间。 */
export function parsePreviewTime(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value || "") ? value : null;
}

/** 返回真实时间或 URL 中指定的演示时间。 */
export function getCurrentMinutes(previewTime = null) {
  if (previewTime) return toMinutes(previewTime);
  return toMinutes(campusClockFormatter.format(new Date()));
}

/**
 * 将一天中的分钟映射到时间轴百分比。
 * 00:00–08:00 与 22:00–24:00 压缩为 1/3 密度，
 * 08:00–22:00 保持正常密度，突出校园主要使用时段。
 */
export function timelinePercent(minute) {
  const safeMinute = Math.max(0, Math.min(1440, minute));
  const weightedMinute =
    safeMinute <= 480
      ? safeMinute / 3
      : safeMinute <= 1320
        ? 160 + (safeMinute - 480)
        : 1000 + (safeMinute - 1320) / 3;

  return (weightedMinute / 1040) * 100;
}

export const dateFormatter = new Intl.DateTimeFormat("zh-CN", {
  month: "long",
  day: "numeric",
  weekday: "short",
  timeZone: CAMPUS_TIME_ZONE,
});

export const timeFormatter = new Intl.DateTimeFormat("zh-CN", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: CAMPUS_TIME_ZONE,
});

const campusClockFormatter = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: CAMPUS_TIME_ZONE,
});
