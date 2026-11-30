const { getDb } = require('../db');

const DELAY_HOURS_AVAILABLE = 12; // Unclaimed donation threshold
const DELAY_HOURS_UNASSIGNED = 6;  // Accepted donation waiting for volunteer
const DELAY_HOURS_UNCOLLECTED = 4; // Assigned task waiting for pickup
const DELAY_HOURS_UNDELIVERED = 4; // Collected task waiting for delivery

function checkDonationDelay(donation) {
  const now = Date.now();
  const createdAt = new Date(donation.created_at).getTime();
  const acceptedAt = donation.accepted_at ? new Date(donation.accepted_at).getTime() : null;
  const assignedAt = donation.task_assigned_at ? new Date(donation.task_assigned_at).getTime() : null;
  const expiryTime = donation.expiry_time ? new Date(donation.expiry_time).getTime() : null;

  // 1. Expired while not completed
  if (expiryTime && now > expiryTime && donation.status !== 'Completed') {
    return {
      is_delayed: true,
      delay_reason: `Passed expiry deadline without completion (${new Date(donation.expiry_time).toLocaleTimeString()})`
    };
  }

  // 2. Available for > 12 hours without acceptance
  if (donation.status === 'Available') {
    const hours = (now - createdAt) / (1000 * 3600);
    if (hours > DELAY_HOURS_AVAILABLE) {
      return {
        is_delayed: true,
        delay_reason: `Available for ${hours.toFixed(1)}h without NGO acceptance (> ${DELAY_HOURS_AVAILABLE}h threshold)`
      };
    }
  }

  // 3. Accepted for > 6 hours without volunteer assignment
  if (donation.status === 'Accepted' && (!donation.task_assigned_at || donation.task_status === 'Available')) {
    const hours = (now - (acceptedAt || createdAt)) / (1000 * 3600);
    if (hours > DELAY_HOURS_UNASSIGNED) {
      return {
        is_delayed: true,
        delay_reason: `Accepted for ${hours.toFixed(1)}h but no courier has accepted pickup (> ${DELAY_HOURS_UNASSIGNED}h threshold)`
      };
    }
  }

  // 4. Assigned for > 4 hours without pickup confirmation
  if (donation.task_status === 'Assigned' && !donation.task_collected_at) {
    const hours = (now - assignedAt) / (1000 * 3600);
    if (hours > DELAY_HOURS_UNCOLLECTED) {
      return {
        is_delayed: true,
        delay_reason: `Assigned for ${hours.toFixed(1)}h without pickup confirmation (> ${DELAY_HOURS_UNCOLLECTED}h threshold)`
      };
    }
  }

  if (donation.task_status === 'Collected' && donation.task_collected_at && !donation.task_delivered_at) {
    const hours = (now - new Date(donation.task_collected_at).getTime()) / (1000 * 3600);
    if (hours > DELAY_HOURS_UNDELIVERED) {
      return {
        is_delayed: true,
        delay_reason: `Collected for ${hours.toFixed(1)}h without delivery confirmation (> ${DELAY_HOURS_UNDELIVERED}h threshold)`
      };
    }
  }

  return { is_delayed: false, delay_reason: null };
}

function getAdminDashboard(filters = {}) {
  const db = getDb();

  // Basic Metrics
  const totalUsers = db.prepare('SELECT COUNT(*) as count FROM users').get().count;
  const totalDonors = db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'donor'").get().count;
  const totalNgos = db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'ngo'").get().count;
  const totalVolunteers = db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'volunteer'").get().count;

  const totalDonations = db.prepare('SELECT COUNT(*) as count FROM donations').get().count;
  const availableCount = db.prepare("SELECT COUNT(*) as count FROM donations WHERE status = 'Available'").get().count;
  const acceptedCount = db.prepare("SELECT COUNT(*) as count FROM donations WHERE status = 'Accepted'").get().count;
  const volunteerAssignedCount = db.prepare("SELECT COUNT(*) as count FROM donations WHERE status = 'Volunteer_Assigned'").get().count;
  const collectedCount = db.prepare("SELECT COUNT(*) as count FROM donations WHERE status = 'Collected'").get().count;
  const deliveredCount = db.prepare("SELECT COUNT(*) as count FROM donations WHERE status = 'Delivered'").get().count;
  const completedCount = db.prepare("SELECT COUNT(*) as count FROM donations WHERE status = 'Completed'").get().count;
  const cancelledCount = db.prepare("SELECT COUNT(*) as count FROM donations WHERE status = 'Cancelled'").get().count;
  const expiredCount = db.prepare("SELECT COUNT(*) as count FROM donations WHERE status = 'Expired'").get().count;

  const inTransitCount = db.prepare(`
    SELECT COUNT(*) as count
    FROM collection_tasks
    WHERE task_status IN ('Assigned', 'Collected')
  `).get().count;

  const totalKg = db.prepare("SELECT SUM(quantity) as total FROM donations WHERE status = 'Completed'").get().total || 0;

  const avgRatingRes = db.prepare('SELECT AVG(rating) as avg, COUNT(*) as count FROM feedbacks').get();
  const avgRating = avgRatingRes.count > 0 ? Number(avgRatingRes.avg.toFixed(1)) : 5.0;

  // Query records
  let sql = `
    SELECT d.*,
           donor.name as donor_name, donor.organization_name as donor_organization, donor.phone as donor_phone,
           ngo.name as ngo_name, ngo.organization_name as ngo_organization, ngo.phone as ngo_phone,
           t.id as task_id, t.task_code, t.task_status, t.assigned_at as task_assigned_at, t.collected_at as task_collected_at, t.delivered_at as task_delivered_at,
           vol.name as volunteer_name, vol.phone as volunteer_phone
    FROM donations d
    JOIN users donor ON d.donor_id = donor.id
    LEFT JOIN users ngo ON d.accepted_by_ngo_id = ngo.id
    LEFT JOIN collection_tasks t ON t.donation_id = d.id
    LEFT JOIN users vol ON t.assigned_volunteer_id = vol.id
    WHERE 1=1
  `;
  const params = [];

  if (filters.status && filters.status !== 'All') {
    if (filters.status === 'In-Transit') {
      sql += ` AND (t.task_status IN ('Assigned', 'Collected') OR d.status IN ('Volunteer_Assigned', 'Collected', 'Delivered'))`;
    } else {
      sql += ` AND d.status = ?`;
      params.push(filters.status);
    }
  }

  if (filters.category && filters.category !== 'All') {
    sql += ` AND (LOWER(d.category) = ? OR LOWER(d.food_type) LIKE ?)`;
    const cat = filters.category.toLowerCase();
    params.push(cat, `%${cat}%`);
  }

  if (filters.date && filters.date.trim()) {
    sql += ` AND (d.created_at LIKE ? OR d.pickup_date = ?)`;
    params.push(`${filters.date.trim()}%`, filters.date.trim());
  }

  if (filters.search && filters.search.trim()) {
    sql += ` AND (
      LOWER(d.donation_code) LIKE ? OR
      LOWER(d.food_name) LIKE ? OR
      LOWER(d.food_type) LIKE ? OR
      LOWER(d.pickup_location) LIKE ? OR
      LOWER(donor.name) LIKE ? OR
      LOWER(ngo.name) LIKE ?
    )`;
    const s = `%${filters.search.trim().toLowerCase()}%`;
    params.push(s, s, s, s, s, s);
  }

  sql += ` ORDER BY d.created_at DESC`;

  const rows = db.prepare(sql).all(...params);

  // Apply delay check
  let delayedCount = 0;
  const enrichedDonations = rows.map(r => {
    const delayInfo = checkDonationDelay(r);
    if (delayInfo.is_delayed) delayedCount++;
    return {
      ...r,
      is_delayed: delayInfo.is_delayed,
      delay_reason: delayInfo.delay_reason
    };
  });

  return {
    metrics: {
      total_users: totalUsers,
      total_donors: totalDonors,
      total_ngos: totalNgos,
      total_volunteers: totalVolunteers,
      total_donations: totalDonations,
      available_count: availableCount,
      accepted_count: acceptedCount,
      volunteer_assigned_count: volunteerAssignedCount,
      collected_count: collectedCount,
      delivered_count: deliveredCount,
      in_transit_count: inTransitCount,
      completed_count: completedCount,
      cancelled_count: cancelledCount,
      expired_count: expiredCount,
      total_kg: Number(totalKg),
      avg_rating: avgRating,
      delayed_count: delayedCount
    },
    donations: enrichedDonations
  };
}

function getDelayedActivities() {
  const dash = getAdminDashboard({});
  return dash.donations.filter(d => d.is_delayed);
}

function getAllUsers() {
  const db = getDb();
  return db.prepare(`
    SELECT id, username, role, name, email, phone, organization_name, address, city, created_at
    FROM users
    ORDER BY created_at DESC
  `).all();
}

function getAdminAnalytics() {
  const db = getDb();

  // Status distribution
  const statusStats = db.prepare(`
    SELECT status, COUNT(*) as count
    FROM donations
    GROUP BY status
  `).all();

  // Category distribution
  const categoryStats = db.prepare(`
    SELECT category, COUNT(*) as count, SUM(quantity) as total_kg
    FROM donations
    GROUP BY category
  `).all();

  // Role distribution
  const roleStats = db.prepare(`
    SELECT role, COUNT(*) as count
    FROM users
    GROUP BY role
  `).all();

  // Monthly completed
  const monthlyCompleted = db.prepare(`
    SELECT strftime('%Y-%m', completed_at) as month, COUNT(*) as count, SUM(quantity) as total_kg
    FROM donations
    WHERE status = 'Completed' AND completed_at IS NOT NULL
    GROUP BY strftime('%Y-%m', completed_at)
    ORDER BY month ASC
  `).all();

  // Recent 7 days volume
  const dailyVolume = db.prepare(`
    SELECT strftime('%Y-%m-%d', created_at) as day, COUNT(*) as count, SUM(quantity) as total_kg
    FROM donations
    GROUP BY strftime('%Y-%m-%d', created_at)
    ORDER BY day DESC
    LIMIT 7
  `).all().reverse();

  return {
    status_distribution: statusStats,
    category_distribution: categoryStats,
    role_distribution: roleStats,
    monthly_completed: monthlyCompleted,
    daily_volume: dailyVolume
  };
}

function getFeedbackOverview() {
  const db = getDb();
  return db.prepare(`
    SELECT f.*, d.donation_code, d.food_name,
           u.name as user_name, u.email as user_email, u.role as user_role,
           u.organization_name
    FROM feedbacks f
    JOIN donations d ON d.id = f.donation_id
    JOIN users u ON u.id = f.user_id
    ORDER BY f.created_at DESC
  `).all();
}

module.exports = {
  getAdminDashboard,
  getDelayedActivities,
  checkDonationDelay,
  getAllUsers,
  getAdminAnalytics,
  getFeedbackOverview
};
