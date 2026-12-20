import { trainingSnapshot } from "./otc-training.js";

const rounds = document.querySelector("#trainingRounds");
const next = document.querySelector("#next");
const labels = {open:"مفتوحة", win:"فوز افتراضي", loss:"خسارة افتراضية", draw:"تعادل"};
const format = new Intl.DateTimeFormat("ar", {timeStyle:"short", timeZone:"Europe/Istanbul"});

function render() {
  const orders = trainingSnapshot(Date.now());
  const fragment = document.createDocumentFragment();
  for (const order of orders) {
    const card = document.createElement("li");
    const title = document.createElement("h3");
    const pair = document.createElement("bdi");
    pair.textContent = order.pair;
    title.append(pair);
    const details = document.createElement("p");
    details.textContent = order.platform + " · " + format.format(order.entryAt) +
      " · " + (order.direction === "CALL" ? "صعود" : "هبوط");
    const outcome = document.createElement("p");
    outcome.className = "outcome";
    outcome.textContent = labels[order.result] +
      (order.pnl === null ? "" : " · الصافي التدريبي " + order.pnl.toFixed(2));
    card.append(title, details, outcome);
    fragment.append(card);
  }
  rounds.replaceChildren(fragment);
  next.textContent = "الجولة التالية " + format.format(orders[0].entryAt + 360_000) + " بتوقيت تركيا";
}
render();
setInterval(render, 5000);
