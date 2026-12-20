import { trainingSnapshot } from "./otc-training.js";

const table = document.querySelector("tbody");
const next = document.querySelector("#next");
const labels = {open:"مفتوحة", win:"فوز افتراضي", loss:"خسارة افتراضية", draw:"تعادل"};
const format = new Intl.DateTimeFormat("ar", {timeStyle:"short", timeZone:"Europe/Istanbul"});

function render() {
  const orders = trainingSnapshot(Date.now());
  const fragment = document.createDocumentFragment();
  for (const order of orders) {
    const row = document.createElement("tr");
    for (const value of [format.format(order.entryAt), order.platform, order.pair,
      order.direction === "CALL" ? "صعود" : "هبوط", labels[order.result], order.pnl === null ? "—" : order.pnl.toFixed(2)]) {
      const cell = row.insertCell();
      cell.textContent = value;
    }
    fragment.append(row);
  }
  table.replaceChildren(fragment);
  next.textContent = "الجولة التالية " + format.format(orders[0].entryAt + 360_000) + " بتوقيت تركيا";
}
render();
setInterval(render, 5000);
