const status = document.querySelector("#replayStatus");
const table = document.querySelector("#replayResults");
const labels = {
  CALL: "صعود", PUT: "هبوط", WAIT: "لا إشارة",
  win: "اتجاه صحيح", loss: "اتجاه خاطئ", draw: "تعادل", skipped: "تخطّي"
};
const format = new Intl.DateTimeFormat("ar", {
  dateStyle: "short", timeStyle: "short", timeZone: "UTC"
});

try {
  const response = await fetch("/api/market-replay", {signal: AbortSignal.timeout(25_000)});
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  for (const round of data.rounds.toReversed()) {
    const row = table.tBodies[0].insertRow();
    for (const value of [format.format(round.entryAt), labels[round.direction], labels[round.result]]) {
      row.insertCell().textContent = value;
    }
  }
  table.hidden = false;
  status.textContent = data.rounds.length + " جولة تاريخية · " + data.source;
} catch (error) {
  status.textContent = error.name === "TimeoutError" ? "انتهت مهلة تحميل البيانات." :
    error.message || "تعذّر تحميل بيانات السوق.";
}
