"""Isolated third-party Pocket Option guest-demo probe, not a live account connector."""
import argparse
import asyncio
import json
import sys

ASSET = "EURUSD_otc"
DURATION = 60
VIRTUAL_AMOUNT = 1.0

def require_demo(client):
    if client.is_demo() is not True or client.is_connected() is not True:
        raise RuntimeError("Demo connection not confirmed; stopped.")

async def verify_opened(client, order_id):
    require_demo(client)
    for _ in range(5):
        deals = await asyncio.wait_for(client.opened_deals(), timeout=3)
        for deal in deals:
            if str(deal.get("id")) == str(order_id):
                if deal.get("asset") != ASSET or str(deal.get("direction")).lower() != "call":
                    raise RuntimeError("Broker deal fields differ from the test; stopped.")
                return
        await asyncio.sleep(0.2)
    raise RuntimeError("Broker did not confirm the opened deal; stopped.")

async def copy_test(master, follower):
    """One virtual master order, then one virtual follower order.
    No retry on ambiguous acknowledgment; never infer success from a local event."""
    require_demo(master)
    require_demo(follower)
    master_id, _ = await asyncio.wait_for(master.buy(ASSET, VIRTUAL_AMOUNT, DURATION), timeout=8)
    await verify_opened(master, master_id)
    require_demo(master)
    require_demo(follower)
    follower_id, _ = await asyncio.wait_for(follower.buy(ASSET, VIRTUAL_AMOUNT, DURATION), timeout=8)
    await verify_opened(follower, follower_id)
    return {"demo": True, "copied": 1, "asset": ASSET, "direction": "CALL", "durationSeconds": DURATION}

async def run(copy=False):
    from BinaryOptionsToolsV2 import PocketOptionAsync
    clients = []
    try:
        # Generate independent guest sessions; never accept account credentials or tokens.
        master = await asyncio.wait_for(PocketOptionAsync.try_demo(), timeout=15)
        clients.append(master)
        require_demo(master)
        if not copy:
            deals = await asyncio.wait_for(master.opened_deals(), timeout=5)
            return {"demo": True, "connected": True, "openDeals": len(deals), "copied": 0}
        follower = await asyncio.wait_for(PocketOptionAsync.try_demo(), timeout=15)
        clients.append(follower)
        require_demo(follower)
        return await copy_test(master, follower)
    finally:
        for client in clients:
            try:
                await asyncio.wait_for(client.shutdown(), timeout=3)
            except Exception:
                pass

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--copy-test", action="store_true", help="Explicit opt-in to one virtual order per fresh guest session.")
    args = parser.parse_args()
    try:
        print(json.dumps(asyncio.run(run(args.copy_test))))
    except Exception as exc:
        # Do not log raw authentication messages, URLs or session data.
        print(json.dumps({"connected": False, "errorType": type(exc).__name__, "note": "Test incomplete; no success asserted."}))
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
