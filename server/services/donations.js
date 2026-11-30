const crypto = require('node:crypto');
const { getDb } = require('../db');
const { createNotification, notifyAdministrators } = require('./notifications');

function generateDonationCode() {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `DON-${dateStr}-${randomSuffix}`;
}

function generateTaskCode() {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `TSK-${dateStr}-${randomSuffix}`;
}

function createDonation(donorId, data) {
  const db = getDb();
  const errors = [];

  const {
    food_name = '',
    category = 'Cooked Meals',
    description = '',
    food_type,
    quantity,
    quantity_unit = 'kg',
    unit = 'kg',
    preparation_date = '',
    expiry_date = '',
    expiry_time,
    storage_requirements = 'Ambient / Room Temperature',
    pickup_address = '',
    pickup_city = 'Central District',
    pickup_location,
    pickup_date = '',
    pickup_time,
    special_notes = '',
    image_url = '',
    pickup_latitude = 12.9720,
    pickup_longitude = 77.5950
  } = data;

  // Resolve fields
  const finalFoodName = (food_name || food_type || '').trim();
  const finalFoodType = (food_type || 'Vegetarian').trim();
  const finalCategory = (category || 'Cooked Meals').trim();
  const finalQuantityUnit = (quantity_unit || unit || 'kg').trim();
  const finalLocation = (pickup_address || pickup_location || '').trim();

  if (!finalFoodName) errors.push('Food name or type is required');
  const numQty = Number(quantity);
  if (isNaN(numQty) || numQty <= 0) errors.push('Quantity must be a positive number');
  if (!finalLocation) errors.push('Pickup location address is required');
  if (!pickup_time || !String(pickup_time).trim()) errors.push('Pickup time is required');

  // Dates validation
  let finalExpiry = expiry_date || expiry_time;
  if (!finalExpiry || !String(finalExpiry).trim()) {
    const pickupDate = new Date(pickup_time);
    finalExpiry = isNaN(pickupDate.getTime())
      ? new Date(Date.now() + 6 * 3600 * 1000).toISOString()
      : new Date(pickupDate.getTime() + 6 * 3600 * 1000).toISOString();
  }

  const expiryTimestamp = new Date(finalExpiry).getTime();
  if (isNaN(expiryTimestamp)) {
    errors.push('Valid expiry date or time is required');
  } else if (expiryTimestamp <= Date.now()) {
    errors.push('Expiry date cannot be in the past. Expired food listings are prohibited.');
  }

  if (preparation_date && String(preparation_date).trim()) {
    const prepTimestamp = new Date(preparation_date).getTime();
    if (!isNaN(prepTimestamp) && !isNaN(expiryTimestamp) && prepTimestamp > expiryTimestamp) {
      errors.push('Preparation date cannot be after expiry date');
    }
  }

  if (errors.length > 0) {
    return { success: false, errors, message: errors.join('. ') };
  }

  const now = new Date().toISOString();
  let donationCode = generateDonationCode();

  // Retry if unique code collision (rare)
  let tries = 0;
  while (tries < 5) {
    const exists = db.prepare('SELECT id FROM donations WHERE donation_code = ?').get(donationCode);
    if (!exists) break;
    donationCode = generateDonationCode();
    tries++;
  }

  const insert = db.prepare(`
    INSERT INTO donations (
      donation_code, donor_id, food_name, category, description,
      food_type, quantity, quantity_unit, unit, preparation_date,
      expiry_date, expiry_time, storage_requirements, pickup_address,
      pickup_city, pickup_location, pickup_latitude, pickup_longitude,
      pickup_date, pickup_time, image_url, special_notes,
      status, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Available', ?, ?)
  `);

  const res = insert.run(
    donationCode, donorId, finalFoodName, finalCategory, description.trim(),
    finalFoodType, numQty, finalQuantityUnit, finalQuantityUnit, preparation_date || now,
    finalExpiry, finalExpiry, storage_requirements.trim(), finalLocation,
    pickup_city.trim() || 'Central District', finalLocation, Number(pickup_latitude) || 12.9720, Number(pickup_longitude) || 77.5950,
    pickup_date || now.slice(0, 10), pickup_time, image_url.trim(), special_notes.trim(),
    now, now
  );

  const donationId = res.lastInsertRowid;
  const donation = db.prepare('SELECT * FROM donations WHERE id = ?').get(donationId);

  // Record initial status in status history table
  db.prepare(`
    INSERT INTO donation_status_history (donation_id, previous_status, new_status, changed_by, remarks, created_at)
    VALUES (?, NULL, 'Available', ?, 'Donation registered and published as Available', ?)
  `).run(donationId, donorId, now);

  // Notify donor of successful registration
  createNotification({
    userId: donorId,
    donationId: donation.id,
    eventType: 'DONATION_REGISTERED',
    title: 'Donation Registered Successfully',
    message: `Your donation "${donation.food_name || donation.food_type}" (${donation.quantity} ${donation.unit}) has been listed under ID ${donation.donation_code}.`
  });

  notifyAdministrators({
    donationId: donation.id,
    eventType: 'DONATION_REGISTERED',
    title: 'New Donation Registered',
    message: `${donation.donation_code} was registered by ${donation.donor_organization || 'a donor'} and is now available.`
  });

  return {
    success: true,
    donation,
    message: `Donation ${donation.donation_code} registered successfully and is now available for NGOs to accept.`
  };
}

function getAvailableDonations(filters = {}) {
  const db = getDb();
  let sql = `
    SELECT d.*, u.name as donor_name, u.organization_name as donor_organization, u.phone as donor_phone, u.city as donor_city
    FROM donations d
    JOIN users u ON d.donor_id = u.id
    WHERE d.status = 'Available'
  `;
  const params = [];

  // Filter by Category
  if (filters.category && filters.category.trim() && filters.category !== 'All') {
    sql += ` AND (LOWER(d.category) = ? OR LOWER(d.food_type) LIKE ?)`;
    const cat = filters.category.trim().toLowerCase();
    params.push(cat, `%${cat}%`);
  }

  // Filter by food_type (Veg / Non-Veg / Vegan)
  if (filters.food_type && filters.food_type.trim() && filters.food_type !== 'All') {
    sql += ` AND (LOWER(d.food_type) LIKE ? OR LOWER(d.category) LIKE ?)`;
    params.push(`%${filters.food_type.trim().toLowerCase()}%`, `%${filters.food_type.trim().toLowerCase()}%`);
  }

  // Filter by Location / City
  if (filters.location && filters.location.trim()) {
    sql += ` AND (LOWER(d.pickup_location) LIKE ? OR LOWER(d.pickup_city) LIKE ? OR LOWER(u.city) LIKE ?)`;
    const locPattern = `%${filters.location.trim().toLowerCase()}%`;
    params.push(locPattern, locPattern, locPattern);
  }

  if (filters.city && filters.city.trim() && filters.city !== 'All') {
    sql += ` AND (LOWER(d.pickup_city) = ? OR LOWER(d.pickup_location) LIKE ?)`;
    const city = filters.city.trim().toLowerCase();
    params.push(city, `%${city}%`);
  }

  // Quantity filters
  if (filters.min_quantity !== undefined && filters.min_quantity !== '') {
    sql += ` AND d.quantity >= ?`;
    params.push(Number(filters.min_quantity));
  }

  if (filters.max_quantity !== undefined && filters.max_quantity !== '') {
    sql += ` AND d.quantity <= ?`;
    params.push(Number(filters.max_quantity));
  }

  // Urgency filter (urgent: expiry within 6 hours)
  if (filters.urgency === 'urgent') {
    const sixHoursLater = new Date(Date.now() + 6 * 3600 * 1000).toISOString();
    sql += ` AND d.expiry_time <= ?`;
    params.push(sixHoursLater);
  } else if (filters.urgency === '24h') {
    const twentyFourHours = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    sql += ` AND d.expiry_time <= ?`;
    params.push(twentyFourHours);
  }

  // Pickup Date filter
  if (filters.pickup_date && filters.pickup_date.trim()) {
    sql += ` AND (d.pickup_date = ? OR d.pickup_time LIKE ?)`;
    params.push(filters.pickup_date.trim(), `${filters.pickup_date.trim()}%`);
  }

  // Search keyword (food name, description, address)
  if (filters.search && filters.search.trim()) {
    const s = `%${filters.search.trim().toLowerCase()}%`;
    sql += ` AND (
      LOWER(d.food_name) LIKE ? OR
      LOWER(d.description) LIKE ? OR
      LOWER(d.category) LIKE ? OR
      LOWER(d.food_type) LIKE ? OR
      LOWER(d.pickup_location) LIKE ? OR
      LOWER(d.donation_code) LIKE ? OR
      LOWER(u.name) LIKE ? OR
      LOWER(u.organization_name) LIKE ?
    )`;
    params.push(s, s, s, s, s, s, s, s);
  }

  sql += ` ORDER BY d.created_at DESC`;

  return db.prepare(sql).all(...params);
}

function getDonationById(donationId) {
  const db = getDb();
  const donation = db.prepare(`
    SELECT d.*,
           donor.name as donor_name, donor.organization_name as donor_organization, donor.phone as donor_phone, donor.email as donor_email,
           ngo.name as ngo_name, ngo.organization_name as ngo_organization, ngo.phone as ngo_phone,
           vol.name as volunteer_name, vol.phone as volunteer_phone,
           t.id as task_id, t.task_code, t.task_status
    FROM donations d
    JOIN users donor ON d.donor_id = donor.id
    LEFT JOIN users ngo ON d.accepted_by_ngo_id = ngo.id
    LEFT JOIN collection_tasks t ON t.donation_id = d.id
    LEFT JOIN users vol ON t.assigned_volunteer_id = vol.id
    WHERE d.id = ?
  `).get(donationId);

  if (!donation) return null;

  // Fetch status history
  const history = db.prepare(`
    SELECT h.*, u.name as changed_by_name, u.role as changed_by_role
    FROM donation_status_history h
    LEFT JOIN users u ON h.changed_by = u.id
    WHERE h.donation_id = ?
    ORDER BY h.created_at ASC
  `).all(donationId);

  donation.history = history;

  // Fetch feedbacks
  const feedbacks = db.prepare(`
    SELECT f.*, u.name as user_name, u.organization_name
    FROM feedbacks f
    JOIN users u ON f.user_id = u.id
    WHERE f.donation_id = ?
    ORDER BY f.created_at DESC
  `).all(donationId);

  donation.feedbacks = feedbacks;

  return donation;
}

function getDonationHistory(donationId) {
  const db = getDb();
  return db.prepare(`
    SELECT h.*, u.name as changed_by_name, u.role as changed_by_role
    FROM donation_status_history h
    LEFT JOIN users u ON h.changed_by = u.id
    WHERE h.donation_id = ?
    ORDER BY h.created_at ASC
  `).all(donationId);
}

function getMyDonations(userId, role = null) {
  const db = getDb();
  let whereClause;
  let params;

  if (role === 'ngo') {
    whereClause = 'WHERE d.accepted_by_ngo_id = ?';
    params = [userId, userId];
  } else if (role === 'donor') {
    whereClause = 'WHERE d.donor_id = ?';
    params = [userId, userId];
  } else {
    // If role is omitted, check either donor or accepting NGO
    whereClause = 'WHERE (d.donor_id = ? OR d.accepted_by_ngo_id = ?)';
    params = [userId, userId, userId];
  }

  return db.prepare(`
    SELECT d.*,
           donor.name as donor_name, donor.organization_name as donor_organization, donor.phone as donor_phone,
           ngo.name as ngo_name, ngo.organization_name as ngo_organization, ngo.phone as ngo_phone,
           t.id as task_id, t.task_code, t.task_status,
           vol.name as volunteer_name, vol.phone as volunteer_phone,
           f.id as feedback_id, f.rating as feedback_rating
    FROM donations d
    LEFT JOIN users donor ON d.donor_id = donor.id
    LEFT JOIN users ngo ON d.accepted_by_ngo_id = ngo.id
    LEFT JOIN collection_tasks t ON t.donation_id = d.id
    LEFT JOIN users vol ON t.assigned_volunteer_id = vol.id
    LEFT JOIN feedbacks f ON f.donation_id = d.id AND f.user_id = ?
    ${whereClause}
    ORDER BY d.created_at DESC
  `).all(...params);
}

function acceptDonation(ngoId, donationId) {
  const db = getDb();

  // Concurrency-safe check
  const donation = db.prepare('SELECT * FROM donations WHERE id = ?').get(donationId);
  if (!donation) {
    return { success: false, status: 404, message: 'Donation record not found' };
  }

  if (donation.status !== 'Available') {
    return {
      success: false,
      status: 409,
      message: `Donation ${donation.donation_code} has already been accepted by another organization or is no longer available.`
    };
  }

  const ngo = db.prepare('SELECT * FROM users WHERE id = ?').get(ngoId);
  if (!ngo || ngo.role !== 'ngo') {
    return { success: false, status: 403, message: 'Only authorized NGO coordinators can accept donations' };
  }

  const now = new Date().toISOString();

  // Atomic update
  const updateDonation = db.prepare(`
    UPDATE donations
    SET status = 'Accepted',
        accepted_by_ngo_id = ?,
        accepted_at = ?,
        updated_at = ?
    WHERE id = ? AND status = 'Available'
  `).run(ngoId, now, now, donationId);

  if (updateDonation.changes === 0) {
    return {
      success: false,
      status: 409,
      message: 'Donation was just accepted by another coordinator. Please select another donation.'
    };
  }

  // Record in donation_acceptances
  db.prepare(`
    INSERT INTO donation_acceptances (donation_id, ngo_id, accepted_at)
    VALUES (?, ?, ?)
  `).run(donationId, ngoId, now);

  // Record in donation_status_history
  const ngoLabel = ngo.organization_name || ngo.name;
  db.prepare(`
    INSERT INTO donation_status_history (donation_id, previous_status, new_status, changed_by, remarks, created_at)
    VALUES (?, 'Available', 'Accepted', ?, ?, ?)
  `).run(donationId, ngoId, `Donation accepted by ${ngoLabel}`, now);

  // Create associated collection task for volunteers
  const taskCode = generateTaskCode();
  const deliveryAddress = ngo.organization_name
    ? `${ngo.organization_name} - ${ngo.address}`
    : ngo.address;

  const insertTask = db.prepare(`
    INSERT INTO collection_tasks (
      task_code, donation_id, donor_id, ngo_id,
      pickup_location, delivery_location,
      pickup_time, food_quantity, unit,
      task_status, status, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Available', 'Available', ?, ?)
  `);

  const taskRes = insertTask.run(
    taskCode, donationId, donation.donor_id, ngoId,
    donation.pickup_location, deliveryAddress,
    donation.pickup_time, donation.quantity, donation.unit,
    now, now
  );

  const task = db.prepare('SELECT * FROM collection_tasks WHERE id = ?').get(taskRes.lastInsertRowid);
  const updatedDonation = getDonationById(donationId);

  // Notify donor
  createNotification({
    userId: donation.donor_id,
    donationId,
    taskId: task.id,
    eventType: 'DONATION_ACCEPTED',
    title: 'Donation Accepted!',
    message: `${ngoLabel} has accepted your donation (${donation.food_name || donation.food_type}, ${donation.quantity} ${donation.unit}). A collection task has been generated.`
  });

  notifyAdministrators({
    donationId,
    taskId: task.id,
    eventType: 'DONATION_ACCEPTED',
    title: 'Donation Accepted',
    message: `${ngoLabel} accepted donation ${donation.donation_code}.`
  });

  // Notify volunteer pool (all active volunteers)
  const volunteers = db.prepare("SELECT id FROM users WHERE role = 'volunteer'").all();
  for (const vol of volunteers) {
    createNotification({
      userId: vol.id,
      donationId,
      taskId: task.id,
      eventType: 'TASK_AVAILABLE',
      title: 'New Food Collection Task Available',
      message: `Pickup ${donation.quantity} ${donation.unit} of ${donation.food_name || donation.food_type} from ${donation.pickup_location} for ${ngoLabel}.`
    });
  }

  notifyAdministrators({
    donationId,
    taskId: task.id,
    eventType: 'TASK_AVAILABLE',
    title: 'Collection Task Created',
    message: `Task ${taskCode} is available for volunteer assignment for donation ${donation.donation_code}.`
  });

  return {
    success: true,
    donation: updatedDonation,
    task,
    message: `Successfully accepted donation ${donation.donation_code}. Collection task ${taskCode} created.`
  };
}

function getDonationTracking(userId, donationId) {
  const db = getDb();
  const donation = getDonationById(donationId);
  if (!donation) return { success: false, message: 'Donation not found' };

  const task = db.prepare(`
    SELECT t.*, v.name as volunteer_name, v.phone as volunteer_phone, v.email as volunteer_email
    FROM collection_tasks t
    LEFT JOIN users v ON t.assigned_volunteer_id = v.id
    WHERE t.donation_id = ?
  `).get(donationId);

  if (userId && donation.donor_id !== userId && donation.accepted_by_ngo_id !== userId && task?.assigned_volunteer_id !== userId) {
    return { success: false, message: 'Unauthorized access to donation tracking' };
  }

  const isAvailable = true; // Registered and published
  const isAccepted = !!donation.accepted_at;
  const isAssigned = !!(task && task.assigned_at);
  const isCollected = !!(task && task.collected_at);
  const isDelivered = !!(task && (task.delivered_at || task.task_status === 'Delivered' || task.task_status === 'Completed' || donation.status === 'Delivered' || donation.status === 'Completed'));
  const isCompleted = donation.status === 'Completed' || (task && task.task_status === 'Completed');

  // Build the complete seven-stage visual timeline from persisted history.
  const timeline = [
    {
      stage: 1,
      step: 'Registered',
      title: '1. Donation Registered',
      description: `Registered with ${donation.quantity} ${donation.unit} of ${donation.food_name || donation.food_type}`,
      timestamp: donation.created_at,
      status: 'completed'
    },
    {
      stage: 2,
      step: 'Available',
      title: '2. Donation Available',
      description: 'Surplus food published on FoodLink AI platform and matched with eligible NGOs',
      timestamp: donation.created_at,
      status: 'completed'
    },
    {
      stage: 3,
      step: 'Accepted',
      title: '3. Donation Accepted',
      description: donation.accepted_by_ngo_id
        ? `Accepted by ${donation.ngo_organization || donation.ngo_name || 'NGO'}`
        : 'Awaiting acceptance by a recipient NGO organization',
      timestamp: donation.accepted_at,
      status: isAccepted ? 'completed' : 'pending'
    },
    {
      stage: 4,
      step: 'Volunteer_Assigned',
      title: '4. Volunteer Assigned',
      description: task && task.assigned_volunteer_id
        ? `Assigned to courier ${task.volunteer_name}`
        : (isAccepted ? 'Posted to volunteer courier network — awaiting pickup confirmation' : 'Awaiting NGO acceptance'),
      timestamp: task ? task.assigned_at : null,
      status: isAssigned ? 'completed' : (isAccepted ? 'in_progress' : 'pending')
    },
    {
      stage: 5,
      step: 'Collected',
      title: '5. Food Collected',
      description: isCollected
        ? `Collected from ${donation.pickup_location} and in transit`
        : (isAssigned ? 'Volunteer courier traveling to donor facility' : 'Pending courier assignment'),
      timestamp: task ? task.collected_at : null,
      status: isCollected ? 'completed' : (isAssigned ? 'in_progress' : 'pending')
    },
    {
      stage: 6,
      step: 'Delivered',
      title: '6. Food Delivered',
      description: isDelivered
        ? `Safely arrived at ${donation.ngo_organization || 'NGO'}`
        : (isCollected ? 'Courier in transit with food to NGO facility' : 'Awaiting collection'),
      timestamp: task ? (task.delivered_at || task.completed_at) : null,
      status: isDelivered ? 'completed' : (isCollected ? 'in_progress' : 'pending')
    },
    {
      stage: 7,
      step: 'Completed',
      title: '7. Donation Completed',
      description: isCompleted
        ? `Delivery verified and lifecycle completed. Community nourished!`
        : (isDelivered ? 'Delivery verification in progress' : 'Pending final confirmation'),
      timestamp: donation.completed_at || (task ? task.completed_at : null),
      status: isCompleted ? 'completed' : (isDelivered ? 'in_progress' : 'pending')
    }
  ];

  return {
    success: true,
    donation,
    task,
    timeline,
    history: donation.history || []
  };
}

module.exports = {
  createDonation,
  getAvailableDonations,
  getDonationById,
  getDonationHistory,
  getMyDonations,
  acceptDonation,
  getDonationTracking
};
