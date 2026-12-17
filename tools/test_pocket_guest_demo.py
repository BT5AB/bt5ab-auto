import unittest
from pocket_guest_demo import copy_test

class FakeGuest:
    def __init__(self, demo=True, asset="EURUSD_otc"):
        self.demo = demo
        self.asset = asset
        self.orders = []
    def is_demo(self): return self.demo
    def is_connected(self): return True
    async def buy(self, asset, amount, duration):
        self.orders.append((asset, amount, duration))
        return "id-1", {}
    async def opened_deals(self):
        return [{"id":"id-1", "asset":self.asset, "direction":"call"}]

class Tests(unittest.IsolatedAsyncioTestCase):
    async def test_confirmed_copy(self):
        master, follower = FakeGuest(), FakeGuest()
        result = await copy_test(master, follower)
        self.assertEqual(result["copied"], 1)
        self.assertEqual(master.orders, follower.orders)
    async def test_real_account_stops_before_order(self):
        master, follower = FakeGuest(), FakeGuest(demo=False)
        with self.assertRaises(RuntimeError):
            await copy_test(master, follower)
        self.assertEqual(master.orders, [])
        self.assertEqual(follower.orders, [])
    async def test_mismatched_asset_stops_copy(self):
        master, follower = FakeGuest(asset="EURUSD"), FakeGuest()
        with self.assertRaises(RuntimeError):
            await copy_test(master, follower)
        self.assertEqual(follower.orders, [])

if __name__ == "__main__":
    unittest.main()
