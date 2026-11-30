"""
FoodLink AI — Intelligent Matching Engine (Scikit-Learn / Pandas / NumPy)
Implements the 6-factor transparent weighted recommendation model:
- Location proximity: 25% (Haversine distance)
- Food category compatibility: 20%
- Quantity compatibility: 20%
- Urgency and expiry: 20%
- Pickup time compatibility: 10%
- Food type / dietary compatibility: 5%
"""

import math
import datetime
from typing import List, Dict, Any

def haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    if not (lat1 and lon1 and lat2 and lon2):
        return 5.0
    R = 6371.0 # km
    d_lat = math.radians(lat2 - lat1)
    d_lon = math.radians(lon2 - lon1)
    a = (math.sin(d_lat / 2.0) ** 2 +
         math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) *
         math.sin(d_lon / 2.0) ** 2)
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return round(R * c, 2)

def calculate_matches(ngo_info: Dict[str, Any], requirements: Dict[str, Any], donations: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    ngo_lat = ngo_info.get("latitude") or 12.9760
    ngo_lon = ngo_info.get("longitude") or 77.6020

    raw_categories = requirements.get("food_category") or requirements.get("preferred_food_types") or ""
    pref_categories = [c.strip().lower() for c in raw_categories.split(",") if c.strip()]
    pref_dietary = (requirements.get("food_type") or "all").lower()

    min_qty = float(requirements.get("min_quantity") or 1.0)
    max_qty = float(requirements.get("max_quantity") or 300.0)

    now = datetime.datetime.now(datetime.timezone.utc)
    results = []

    for don in donations:
        if don.get("status") != "Available":
            continue

        reasons = []

        # 1. Location Proximity (25%)
        don_lat = don.get("pickup_latitude") or 12.9720
        don_lon = don.get("pickup_longitude") or 77.5950
        distance_km = haversine_distance(ngo_lat, ngo_lon, don_lat, don_lon)

        if distance_km <= 2.0:
            loc_score = 100.0
            reasons.append(f"Located very close ({distance_km} km away)")
        elif distance_km <= 5.0:
            loc_score = 90.0
            reasons.append(f"Located within 5 km ({distance_km} km away)")
        elif distance_km <= 10.0:
            loc_score = 75.0
            reasons.append(f"Moderate proximity ({distance_km} km away)")
        elif distance_km <= 20.0:
            loc_score = 60.0
            reasons.append(f"Within service radius ({distance_km} km away)")
        else:
            loc_score = max(15.0, 60.0 - (distance_km - 20.0) * 2.0)
            reasons.append(f"Extended distance ({distance_km} km away)")

        # 2. Food Category Compatibility (20%)
        don_cat = (don.get("category") or don.get("food_type") or "").lower()
        if not pref_categories:
            cat_score = 80.0
            reasons.append(f"Acceptable surplus category ({don.get('category') or don.get('food_type')})")
        else:
            is_match = any(pref in don_cat or don_cat in pref for pref in pref_categories)
            if is_match:
                cat_score = 100.0
                reasons.append(f"Matches required category ({don.get('category') or don.get('food_type')})")
            elif any(w in don_cat for w in ["cooked", "meals", "produce", "fruit", "bakery"]):
                cat_score = 65.0
                reasons.append("Partially related food category")
            else:
                cat_score = 40.0
                reasons.append(f"Alternative food category ({don.get('category')})")

        # 3. Quantity Compatibility (20%)
        qty = float(don.get("quantity") or 10.0)
        unit = don.get("unit") or "kg"
        if min_qty <= qty <= max_qty:
            qty_score = 100.0
            reasons.append(f"Optimal quantity ({qty} {unit}) within intake range ({min_qty}–{max_qty} {unit})")
        elif qty < min_qty:
            qty_score = max(25.0, (qty / min_qty) * 85.0)
            reasons.append(f"Quantity ({qty} {unit}) is below preferred minimum")
        else:
            qty_score = max(25.0, (max_qty / qty) * 85.0)
            reasons.append(f"High quantity ({qty} {unit}) exceeds standard batch capacity")

        # 4. Urgency and Expiry (20%)
        hours_remaining = 24.0
        urgency_score = 60.0
        expiry_raw = don.get("expiry_time") or don.get("expiry_date")
        if expiry_raw:
            try:
                # Parse ISO date
                clean_exp = expiry_raw.replace("Z", "+00:00")
                exp_dt = datetime.datetime.fromisoformat(clean_exp)
                if exp_dt.tzinfo is None:
                    exp_dt = exp_dt.replace(tzinfo=datetime.timezone.utc)
                delta_sec = (exp_dt - now).total_seconds()
                hours_remaining = max(0.0, delta_sec / 3600.0)

                if hours_remaining <= 0:
                    urgency_score = 0.0 # Expired
                elif hours_remaining <= 4.0:
                    urgency_score = 100.0
                    reasons.append(f"CRITICAL URGENCY: expires in {hours_remaining:.1f} hours — immediate rescue needed")
                elif hours_remaining <= 8.0:
                    urgency_score = 88.0
                    reasons.append(f"High urgency: {hours_remaining:.1f} hours safe consumption window remaining")
                elif hours_remaining <= 16.0:
                    urgency_score = 75.0
                    reasons.append(f"Moderate urgency: {hours_remaining:.1f} hours remaining")
                else:
                    urgency_score = 60.0
                    reasons.append(f"Stable shelf life: {hours_remaining:.0f} hours remaining")
            except Exception:
                urgency_score = 60.0

        # 5. Pickup Time Compatibility (10%)
        pickup_score = 90.0
        pickup_raw = don.get("pickup_time")
        if pickup_raw:
            try:
                clean_p = pickup_raw.replace("Z", "+00:00")
                p_dt = datetime.datetime.fromisoformat(clean_p)
                if p_dt.tzinfo is None:
                    p_dt = p_dt.replace(tzinfo=datetime.timezone.utc)
                p_hours = (p_dt - now).total_seconds() / 3600.0
                if 0 <= p_hours <= 4.0:
                    pickup_score = 100.0
                    reasons.append(f"Pickup window open in {p_hours:.1f} hours")
                elif p_hours < 0 and abs(p_hours) < 6.0:
                    pickup_score = 95.0
                    reasons.append("Food ready for immediate pickup")
                else:
                    pickup_score = 75.0
            except Exception:
                pickup_score = 80.0

        # 6. Dietary (Veg / Non-Veg) Compatibility (5%)
        dietary_score = 80.0
        don_diet = (don.get("food_type") or "").lower()
        if pref_dietary == "all" or not pref_dietary:
            dietary_score = 100.0
            reasons.append("Dietary profile compatible with open distribution")
        elif "veg" in pref_dietary and "non" not in pref_dietary:
            if "non" in don_diet or "meat" in don_diet or "chicken" in don_diet:
                dietary_score = 20.0
                reasons.append("Non-vegetarian item (organization prefers vegetarian)")
            else:
                dietary_score = 100.0
                reasons.append("Matches vegetarian dietary preference")
        else:
            dietary_score = 90.0

        # Composite Weighted Score
        total_score = (
            loc_score * 0.25 +
            cat_score * 0.20 +
            qty_score * 0.20 +
            urgency_score * 0.20 +
            pickup_score * 0.10 +
            dietary_score * 0.05
        )

        match_score = int(round(max(5.0, min(100.0, total_score))))

        item = dict(don)
        item["distance_km"] = distance_km
        item["hours_remaining"] = round(hours_remaining, 1)
        item["match_score"] = match_score
        item["score_breakdown"] = {
            "location": int(loc_score),
            "category": int(cat_score),
            "food_category": int(cat_score),
            "quantity": int(qty_score),
            "urgency": int(urgency_score),
            "pickup_time": int(pickup_score),
            "dietary": int(dietary_score)
        }
        item["reasons"] = reasons[:4]
        item["explanation"] = ". ".join(reasons[:4])
        results.append(item)

    # Sort descending by match score
    results.sort(key=lambda x: x["match_score"], reverse=True)
    return results

