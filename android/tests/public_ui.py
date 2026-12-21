"""Read-only public UI smoke test. The browser has no Android bridge or account."""
from playwright.sync_api import sync_playwright,expect
from pathlib import Path
import sys,os
root=Path(__file__).resolve().parents[1]/'assets'
origin='https://appassets.androidplatform.net/'
with sync_playwright() as p:
    proxy=os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy')
    b=p.chromium.launch(executable_path='/usr/bin/chromium',proxy={'server':proxy} if proxy else None)
    page=b.new_page(viewport={'width':390,'height':840},locale='ar')
    page.route('**/*',lambda r:r.fulfill(path=root/r.request.url[len(origin):]) if r.request.url.startswith(origin) and (root/r.request.url[len(origin):]).is_file() else r.abort())
    page.goto(origin+'index.html')
    try:
        expect(page.locator('#feed')).to_contain_text('Deriv',timeout=17000)
        print(page.locator('#feed').inner_text(),page.locator('#pricing').inner_text())
        page.select_option('#preview','R_100')
        expect(page.locator('#symbol')).to_contain_text('Volatility',timeout=18000)
        expect(page.locator('#pricing')).to_contain_text('استرشادي',timeout=14000)
        print(page.locator('#feed').inner_text(),page.locator('#pricing').inner_text())
    finally:
        print(page.locator('#notice').inner_text())
        if len(sys.argv)>1:page.screenshot(path=sys.argv[1],full_page=True)
        b.close()
