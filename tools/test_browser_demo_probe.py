import unittest
from browser_demo_probe import classify, URLS


class BrowserProbeTest(unittest.TestCase):
    demo = {"account": "QT Demo", "asset": "EUR/USD OTC",
            "controls": ["BUY", "SELL"], "body": ""}

    def test_market_unavailable(self):
        result = classify("pocket-option", URLS["pocket-option"], dict(
            self.demo, body="Sorry, this trading instrument is currently unavailable."))
        self.assertEqual(result["status"], "demo_visible_market_unavailable")
        self.assertFalse(result["copy_enabled"])

    def test_visible_not_connected(self):
        result = classify("pocket-option", URLS["pocket-option"], self.demo)
        self.assertEqual(result["status"], "demo_visible_market_unverified")
        self.assertFalse(result["market_verified"])

    def test_live_account_refused(self):
        self.assertEqual(classify("pocket-option", URLS["pocket-option"],
            dict(self.demo, account="QT Real"))["status"], "demo_account_unverified")

    def test_wrong_url_refused(self):
        self.assertEqual(classify("pocket-option", "https://example.org/", self.demo)
            ["status"], "unexpected_page")

    def test_quotex_loading_not_connected(self):
        result = classify("quotex", URLS["quotex"], {"body": "WEB TRADING PLATFORM"})
        self.assertEqual(result["status"], "demo_page_unverified")
        self.assertFalse(result["copy_enabled"])


if __name__ == "__main__":
    unittest.main()
