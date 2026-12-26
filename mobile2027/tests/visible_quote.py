"""Local synthetic DOM tests, never contacts a broker."""
from pathlib import Path
from playwright.sync_api import sync_playwright
script=(Path(__file__).parent.parent/'assets/visible-quote.js').read_text()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium",headless=True)
    page=browser.new_page(viewport={"width":390,"height":780})
    page.route("**/*",lambda route:route.fulfill(status=200,content_type="text/html",body="<html><body></body></html>"))
    page.goto("https://quotex.com/en/demo-trade")
    for html,expected in [
        ("<button>EUR/CAD (OTC) 85%</button>",dict(pair="EUR/CAD OTC",pct=85)),
        ("<div>USD/NGN OTC<br>٩٢٪</div>",dict(pair="USD/NGN OTC",pct=92)),
        ("<div>AUD/JPY 88.5%</div>",dict(pair="AUD/JPY",pct=88.5)),
        ("<div>Deposit bonus 90%</div>",None),
        ("<div>EUR/CAD (O... 85%</div>",None),
        ("<div>EUR/CAD 91%</div><div>GBP/USD 89%</div>",None),
        ("<button hidden>USD/JPY 90%</button>",None),
        ("<input type=password><div>EUR/USD 90%</div>",None),
        ("<div>EUR/USD 92%</div><div style='position:fixed;inset:0'>Modal</div>",None)]:
        page.set_content(html)
        assert page.evaluate(script)==expected,html
    for url in ["https://example.org/en/trade","https://quotex.com/en/sign-in/"]:
        page.goto(url)
        page.set_content("<div>EUR/USD 92%</div>")
        assert page.evaluate(script) is None
    browser.close()
    print("11 synthetic DOM checks passed; no broker contacted")
