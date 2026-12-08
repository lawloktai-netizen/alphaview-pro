import { bindRate } from "./calc-rate.js";

const h = (location.hash || "").replace("#", "");
if (h === "pnl" || h === "greeks") {
  location.replace("/alphaview-pro/option-class-summary/pnl/" + location.hash);
} else {
  bindRate();
}
