#!/usr/bin/env python3
"""List the five published shops with the oldest public information check dates."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SHOP_CATEGORIES = {
    "food", "cafe", "bakery", "cake", "convenience", "grocery", "pharmacy", "shop",
}


def main():
    shops = []
    for path in (ROOT / "data" / "spots").glob("*.json"):
        spot = json.loads(path.read_text())["spot"]
        if spot["publishState"] != "published" or spot["category"] not in SHOP_CATEGORIES:
            continue
        # Same source fields as PublicSpot.checkedAt in release-prepare.ts.
        dates = [spot[field].get("checkedAt") for field in ("name", "position", "hours")]
        checked_at = max(filter(None, dates), default=None)
        if checked_at:
            shops.append((checked_at, spot["id"], spot["name"]["value"], spot["officialUrl"]["value"]))
    for checked_at, _, name, url in sorted(shops)[:5]:
        print(f"{checked_at}\t{name}\t{url or '公式URLなし'}")


if __name__ == "__main__":
    main()
