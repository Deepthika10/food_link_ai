const { getDb } = require('../db');

function haversineDistance(lat1, lon1, lat2, lon2) {
  if (!lat1 || !lon1 || !lat2 || !lon2) return 5.0; // default 5km if coordinates not set
  const R = 6371; // km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

function getRecommendationsForNgo(ngoId, options = {}) {
  const db = getDb();

  const ngo = db.prepare('SELECT * FROM users WHERE id = ?').get(ngoId);
  const reqs = db.prepare('SELECT * FROM ngo_requirements WHERE ngo_id = ?').get(ngoId) || {
    preferred_food_types: 'Cooked Meals,Fresh Produce,Bakery Items,Packaged Foods',
    food_category: 'Cooked Meals,Fresh Produce,Bakery Items,Packaged Foods',
    food_type: 'All',
    min_quantity: 5,
    max_quantity: 250,
    max_distance_km: 25,
    urgency_preference: 'all'
  };

  const ngoLat = ngo?.latitude || 12.9760;
  const ngoLon = ngo?.longitude || 77.6020;

  // Split preferred food types / categories
  const preferredCategories = (reqs.food_category || reqs.preferred_food_types || '')
    .split(',')
    .map(t => t.trim().toLowerCase())
    .filter(Boolean);

  const preferredFoodType = (reqs.food_type || 'All').trim().toLowerCase();

  // Fetch all Available donations
  const availableDonations = db.prepare(`
    SELECT d.*, u.name as donor_name, u.organization_name as donor_organization,
           u.phone as donor_phone, u.address as donor_address, u.city as donor_city
    FROM donations d
    JOIN users u ON d.donor_id = u.id
    WHERE d.status = 'Available'
  `).all();

  const scoredRecommendations = availableDonations.map(donation => {
    const reasons = [];

    // 1. Location Proximity Score (Weight: 25%)
    const donLat = donation.pickup_latitude || 12.9720;
    const donLon = donation.pickup_longitude || 77.5950;
    const distanceKm = haversineDistance(ngoLat, ngoLon, donLat, donLon);

    let locationScore = 100;
    if (distanceKm <= 2) {
      locationScore = 100;
      reasons.push(`Located very close (${distanceKm} km away)`);
    } else if (distanceKm <= 5) {
      locationScore = 90;
      reasons.push(`Located within 5 km (${distanceKm} km away)`);
    } else if (distanceKm <= 10) {
      locationScore = 75;
      reasons.push(`Moderate proximity (${distanceKm} km away)`);
    } else if (distanceKm <= 20) {
      locationScore = 60;
      reasons.push(`Within service radius (${distanceKm} km away)`);
    } else {
      locationScore = Math.max(15, Math.round(60 - (distanceKm - 20) * 2));
      reasons.push(`Further distance (${distanceKm} km away)`);
    }

    // 2. Food Category Compatibility Score (Weight: 20%)
    const donCat = (donation.category || donation.food_type || '').toLowerCase();
    let categoryScore = 40;
    let isCategoryMatch = false;

    if (preferredCategories.length === 0) {
      categoryScore = 80;
      reasons.push(`Acceptable surplus category (${donation.category || donation.food_type})`);
    } else {
      for (const pref of preferredCategories) {
        if (donCat.includes(pref) || pref.includes(donCat)) {
          categoryScore = 100;
          isCategoryMatch = true;
          reasons.push(`Direct match with your category requirement (${donation.category || donation.food_type})`);
          break;
        }
      }
      if (!isCategoryMatch) {
        if (['cooked', 'meals', 'produce', 'fruit', 'bakery'].some(w => donCat.includes(w))) {
          categoryScore = 65;
          reasons.push(`Partially related food category`);
        } else {
          categoryScore = 40;
          reasons.push(`Alternative food category (${donation.category})`);
        }
      }
    }

    // 3. Quantity Compatibility Score (Weight: 20%)
    const minQ = reqs.min_quantity || 1;
    const maxQ = reqs.max_quantity || 300;
    const qty = donation.quantity;
    let quantityScore = 100;

    if (qty >= minQ && qty <= maxQ) {
      quantityScore = 100;
      reasons.push(`Optimal volume (${qty} ${donation.unit}) within capacity range (${minQ}–${maxQ} ${donation.unit})`);
    } else if (qty < minQ) {
      quantityScore = Math.max(25, Math.round((qty / minQ) * 85));
      reasons.push(`Quantity (${qty} ${donation.unit}) is slightly below preferred minimum (${minQ} ${donation.unit})`);
    } else {
      quantityScore = Math.max(25, Math.round((maxQ / qty) * 85));
      reasons.push(`Quantity (${qty} ${donation.unit}) exceeds standard single batch (${maxQ} ${donation.unit})`);
    }

    // 4. Urgency and Expiry Score (Weight: 20%)
    const now = Date.now();
    const expiryTime = new Date(donation.expiry_time).getTime();
    let urgencyScore = 50;
    let hoursRemaining = 24;

    if (!isNaN(expiryTime)) {
      hoursRemaining = (expiryTime - now) / (1000 * 3600);
      if (hoursRemaining <= 0) {
        urgencyScore = 0; // Expired
      } else if (hoursRemaining <= 4) {
        urgencyScore = 100;
        reasons.push(`CRITICAL URGENCY: expires in ${hoursRemaining.toFixed(1)} hours — prioritize rescue`);
      } else if (hoursRemaining <= 8) {
        urgencyScore = 88;
        reasons.push(`High urgency: safe for consumption for ${hoursRemaining.toFixed(1)} more hours`);
      } else if (hoursRemaining <= 16) {
        urgencyScore = 75;
        reasons.push(`Moderate shelf life (${hoursRemaining.toFixed(1)} hours remaining)`);
      } else {
        urgencyScore = 60;
        reasons.push(`Stable shelf life (${Math.round(hoursRemaining / 24)} days remaining)`);
      }
    }

    // 5. Pickup Time Compatibility Score (Weight: 10%)
    let pickupScore = 90;
    const pickupTime = new Date(donation.pickup_time).getTime();
    if (!isNaN(pickupTime)) {
      const hoursUntilPickup = (pickupTime - now) / (1000 * 3600);
      if (hoursUntilPickup < 0 && Math.abs(hoursUntilPickup) < 6) {
        pickupScore = 95; // Ready right now
        reasons.push('Food is ready for immediate pickup');
      } else if (hoursUntilPickup >= 0 && hoursUntilPickup <= 4) {
        pickupScore = 100;
        reasons.push(`Ready for pickup in ${hoursUntilPickup.toFixed(1)} hours`);
      } else if (hoursUntilPickup > 4 && hoursUntilPickup <= 12) {
        pickupScore = 80;
        reasons.push('Scheduled for pickup later today');
      } else {
        pickupScore = 70;
      }
    }

    // 6. Food Type (Dietary) Compatibility Score (Weight: 5%)
    let foodTypeScore = 80;
    const donFoodType = (donation.food_type || '').toLowerCase();
    if (preferredFoodType === 'all' || !preferredFoodType) {
      foodTypeScore = 100;
      reasons.push('Dietary profile compatible with open distribution');
    } else if (preferredFoodType.includes('veg') && !preferredFoodType.includes('non')) {
      if (donFoodType.includes('non-veg') || donFoodType.includes('meat') || donFoodType.includes('chicken')) {
        foodTypeScore = 20;
        reasons.push('Contains non-vegetarian items (organization prefers vegetarian)');
      } else {
        foodTypeScore = 100;
        reasons.push('Matches vegetarian dietary requirement');
      }
    } else {
      foodTypeScore = 90;
    }

    // Weighted composite calculation:
    // Location: 25%, Category: 20%, Quantity: 20%, Urgency: 20%, Pickup: 10%, FoodType: 5% = 100%
    const totalWeightedScore =
      locationScore * 0.25 +
      categoryScore * 0.20 +
      quantityScore * 0.20 +
      urgencyScore * 0.20 +
      pickupScore * 0.10 +
      foodTypeScore * 0.05;

    const normalizedScore = Math.max(5, Math.min(100, Math.round(totalWeightedScore)));

    return {
      ...donation,
      distance_km: distanceKm,
      hours_remaining: Math.max(0, Number(hoursRemaining.toFixed(1))),
      match_score: normalizedScore,
      score_breakdown: {
        location: locationScore,
        category: categoryScore,
        food_category: categoryScore,
        food_type: categoryScore,
        dietary: foodTypeScore,
        quantity: quantityScore,
        urgency: urgencyScore,
        pickup_time: pickupScore
      },
      weights: {
        location: '25%',
        category: '20%',
        quantity: '20%',
        urgency: '20%',
        pickup_time: '10%',
        dietary: '5%'
      },
      reasons: reasons.slice(0, 4),
      explanation: reasons.slice(0, 4).join('. ')
    };
  });

  // Apply sorting
  const sortBy = options.sort || 'match';
  if (sortBy === 'distance') {
    scoredRecommendations.sort((a, b) => a.distance_km - b.distance_km);
  } else if (sortBy === 'urgency') {
    scoredRecommendations.sort((a, b) => b.score_breakdown.urgency - a.score_breakdown.urgency);
  } else if (sortBy === 'quantity') {
    scoredRecommendations.sort((a, b) => b.quantity - a.quantity);
  } else {
    // Default: Highest match score first
    scoredRecommendations.sort((a, b) => b.match_score - a.match_score);
  }

  return scoredRecommendations;
}

module.exports = {
  haversineDistance,
  getRecommendationsForNgo
};
