/**
 * The five platforms, in the order a run touches them. Four are the signed-in
 * browser with a cookie secret; YouTube is the upload API with OAuth.
 * Dailymotion and TikTok carry the diagnostics/attach wrappers in diag.mjs.
 */
import * as youtube from "./youtube.mjs";
import * as rumble from "./rumble.mjs";
import * as dailymotionBase from "./dailymotion.mjs";
import * as tiktokBase from "./tiktok.mjs";
import * as odysee from "./odysee.mjs";
import { wrapDailymotion, wrapTiktok } from "./diag.mjs";

const dailymotion = wrapDailymotion(dailymotionBase);
const tiktok = wrapTiktok(tiktokBase);

export const PLATFORMS = { youtube, rumble, dailymotion, tiktok, odysee };

/** The five, in a fixed order, so a report always reads the same way. */
export const ORDER = ["youtube", "rumble", "dailymotion", "tiktok", "odysee"];

export function platformsFrom(value) {
  const asked = String(value || "all").toLowerCase();
  if (asked === "all" || asked === "") return [...ORDER];
  const list = asked.split(",").map((item) => item.trim()).filter(Boolean);
  const unknown = list.filter((item) => !PLATFORMS[item]);
  if (unknown.length) throw new Error(`unknown platform: ${unknown.join(", ")} (known: ${ORDER.join(", ")})`);
  return list;
}
