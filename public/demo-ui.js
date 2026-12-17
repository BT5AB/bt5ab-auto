import { DemoCopier } from "./demo-copy.js";
const demo = new DemoCopier();
const $ = id => document.getElementById(id);
let count = 0;
$("demoToggle").onclick = () => {
  if (demo.enabled) demo.stop(); else demo.start();
  $("demoToggle").textContent = demo.enabled ? "إيقاف النسخ التجريبي" : "تشغيل النسخ التجريبي";
  $("demoStatus").textContent = demo.enabled ? "النسخ التجريبي يعمل — بانتظار صفقة رئيسية افتراضية" : "النسخ متوقف";
};
function submit(direction) {
  const result = demo.receive({
    id: String(++count), mode:"simulation",
    platform:$("demoPlatform").value, symbol:$("demoSymbol").value.trim().toUpperCase(),
    durationSeconds:Number($("demoDuration").value), direction, openedAt:Date.now()
  });
  $("demoStatus").textContent = result.status === "copied" ? "تم نسخ الصفقة افتراضياً إلى عضوين" : result.status === "stopped" ? "لم تُنسخ الصفقة: النسخ متوقف" : "تحقق من الزوج والمدة";
  for (const order of result.orders) {
    const li = document.createElement("li");
    const platform = order.platform === "quotex" ? "Quotex" : "Pocket Option";
    li.textContent = [order.follower, platform, order.symbol, order.direction, (order.expiresAt-order.openedAt)/60000+" MIN"].join(" — ");
    $("demoOrders").prepend(li);
  }
  while ($("demoOrders").children.length > 40) $("demoOrders").lastElementChild.remove();
}
$("demoUp").onclick = () => submit("CALL");
$("demoDown").onclick = () => submit("PUT");
