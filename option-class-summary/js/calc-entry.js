import { bindRate } from "./calc-rate.js";

const h = (location.hash || "").replace("#", "");
if (h === "pnl" || h === "greeks") {
  location.replace("/option-class-summary/pnl/" + location.hash);
} else {
  bindRate();
}
