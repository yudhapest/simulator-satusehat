import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat.js";

dayjs.extend(customParseFormat);

/** Format jam di form dan API: jam setempat (APP_TIMEZONE), tanpa zona. */
export const WALL_CLOCK_FORMAT = "YYYY-MM-DD HH:mm";

/** null bila teks kosong, salah format, atau tanggalnya tidak ada (mis. 31 Februari). */
export function parseWallClock(value: string): Date | null {
  const parsed = dayjs(value, WALL_CLOCK_FORMAT, true);
  return parsed.isValid() ? parsed.toDate() : null;
}
