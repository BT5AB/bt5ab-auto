"""Read-only guest-browser probe. Never logs in or clicks trading controls."""
import argparse
import asyncio
import json
from urllib.parse import urlsplit

URLS = {
    "pocket-option": "https://pocketoption.com/en/cabinet/try-demo/",
    "quotex": "https://quotex.com/en/demo-trade",
}


def classify(platform, url, snapshot):
    expected = urlsplit(URLS[platform])
    actual = urlsplit(url)
    result = {"platform": platform, "status": "unverified",
              "market_verified": False, "copy_enabled": False}
    if (actual.scheme, actual.netloc, actual.path.rstrip("/")) != (
        expected.scheme, expected.netloc, expected.path.rstrip("/")
    ) or actual.query or actual.fragment:
        return dict(result, status="unexpected_page")
    if platform == "quotex":
        # No demo marker or populated deal controls were verified during testing.
        return dict(result, status="demo_page_unverified")
    if snapshot.get("account") != "QT Demo":
        return dict(result, status="demo_account_unverified")
    if not snapshot.get("asset") or snapshot.get("controls") != ["BUY", "SELL"]:
        return dict(result, status="demo_controls_incomplete")
    result["asset"] = snapshot["asset"]
    if "this trading instrument is currently unavailable" in snapshot.get("body", "").lower():
        return dict(result, status="demo_visible_market_unavailable")
    # Visible controls alone do not establish a working price feed or order stream.
    return dict(result, status="demo_visible_market_unverified")


async def probe(browser, platform, seconds):
    context = await browser.new_context(locale="en-US")
    page = await context.new_page()
    try:
        await page.goto(URLS[platform], wait_until="domcontentloaded", timeout=30000)
        if platform == "pocket-option":
            try:
                await page.locator(".balance-info-block__label").wait_for(
                    state="visible", timeout=seconds * 1000)
            except Exception:
                pass
        else:
            await asyncio.sleep(seconds)
        snapshot = await page.evaluate("""() => {
          const visible = e => e && e.getClientRects().length > 0 &&
            getComputedStyle(e).visibility === 'visible';
          const read = (s) => {
            const v = [...document.querySelectorAll(s)].filter(visible);
            return v.length === 1 ? v[0].innerText.trim() : '';
          };
          return {account: read('.balance-info-block__label'),
            asset: read('.current-symbol.current-symbol_cropped'),
            controls: [read('a.btn-call').toUpperCase(),read('a.btn-put').toUpperCase()],
            body: document.body?.innerText || ''};
        }""")
        return classify(platform, page.url, snapshot)
    except Exception as exc:
        # Avoid logging credentials, URLs containing session data, or page content.
        return {"platform": platform, "status": "navigation_failed",
                "error_type": type(exc).__name__, "market_verified": False,
                "copy_enabled": False}
    finally:
        await context.close()


async def main(seconds, headless):
    from playwright.async_api import async_playwright
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=headless)
        try:
            results = await asyncio.gather(
                *(probe(browser, platform, seconds) for platform in URLS))
            print(json.dumps(results, indent=2, ensure_ascii=False))
        finally:
            await browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--wait", type=int, choices=range(5, 61), default=20)
    parser.add_argument("--headless", action="store_true")
    args = parser.parse_args()
    asyncio.run(main(args.wait, args.headless))
