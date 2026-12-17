const status = document.getElementById("demoStatus");
const count = document.getElementById("demoCount");
const states = {
  "source-not-configured": "الخادم متصل — مصدر صفقات الحساب الرئيسي غير مربوط",
  "waiting-for-source": "الخادم متصل — بانتظار أول حدث من المصدر التجريبي",
  "source-event-received": "استُقبل حدث من المصدر — نسخ افتراضي فقط؛ اتصال الوسيط غير متحقق"
};
async function refresh() {
  try {
    const response = await fetch("/api/copy/status", {
      cache:"no-store", signal:AbortSignal.timeout(8000)
    });
    if (!response.ok) throw Error("status");
    const data = await response.json();
    status.textContent = states[data.state] || "حالة المصدر غير مؤكدة";
    count.textContent = "الصفقات الافتراضية المنسوخة: " +
      (Number.isSafeInteger(data.simulatedCopies) ? data.simulatedCopies : "—");
  } catch {
    status.textContent = "تعذر فحص الخادم — لا يوجد نسخ مؤكد";
    count.textContent = "الصفقات الافتراضية المنسوخة: —";
  } finally {
    setTimeout(refresh, 15000);
  }
}
refresh();
