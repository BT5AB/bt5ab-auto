(() => {
  if (!['https://quotex.com','https://qxbroker.com'].includes(location.origin) ||
      !/^\/[a-z]{2}\/(demo-trade|trade)\/?$/.test(location.pathname) ||
      document.visibilityState !== 'visible' || document.querySelector('input[type=password]')) return null;
  const quotes = new Map();
  for (const el of document.querySelectorAll('button,[role=button],div,span,a')) {
    if (el.childElementCount > 8 || el.closest('form,[contenteditable=true]')) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 40 || r.height < 10 || r.height > 100 || r.bottom > innerHeight ||
        r.top < 0 || r.left < 0 || r.right > innerWidth) continue;
    if (!el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))) continue;
    const style=getComputedStyle(el);
    if (style.visibility!=='visible'||style.opacity==='0') continue;
    const text = el.innerText.trim().replace(/[\u200e\u200f]/g,'')
      .replace(/[٠-٩]/g, d => String(d.charCodeAt(0)-1632));
    const m=/^([A-Z]{3})\s*\/\s*([A-Z]{3})\s*(\(OTC\)|OTC)?\s+(\d{1,3}(?:[.,٫]\d{1,2})?)\s*[%٪]$/.exec(text);
    if (!m) continue;
    const pct=Number(m[4].replace(/[,٫]/,'.'));
    if (pct > 100) return null;
    const pair=m[1]+'/'+m[2]+(m[3]?' OTC':'');
    quotes.set(pair+' '+pct,{pair,pct});
  }
  return quotes.size===1 ? quotes.values().next().value : null;
})()
