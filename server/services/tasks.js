const { getDb } = require('../db');
const { createNotification, notifyAdministrators } = require('./notifications');

function statusIsAllowed(db, table, status) {
  const definition = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
  return !definition?.sql || !definition.sql.includes('CHECK') || definition.sql.includes(`'${status}'`);
}

function getAvailableTasks(filters = {}) {
  const db = getDb();
  let sql = `
    SELECT t.*,
           d.food_name, d.food_type, d.category, d.special_notes, d.donation_code, d.storage_requirements,
           d.pickup_address, d.pickup_city, d.expiry_time,
           donor.name as donor_name, donor.organization_name as donor_organization, donor.phone as donor_phone,
           ngo.name as ngo_name, ngo.organization_name as ngo_organization, ngo.phone as ngo_phone
    FROM collection_tasks t
    JOIN donations d ON t.donation_id = d.id
    JOIN users donor ON t.donor_id = donor.id
    JOIN users ngo ON t.ngo_id = ngo.id
    WHERE t.task_status = 'Available' AND t.assigned_volunteer_id IS NULL
  `;
  const params = [];

  if (filters.location && filters.location.trim()) {
    sql += ` AND (LOWER(t.pickup_location) LIKE ? OR LOWER(t.delivery_location) LIKE ? OR LOWER(d.pickup_city) LIKE ?)`;
    const locPattern = `%${filters.location.trim().toLowerCase()}%`;
    params.push(locPattern, locPattern, locPattern);
  }

  if (filters.min_quantity !== undefined && filters.min_quantity !== '') {
    sql += ` AND t.food_quantity >= ?`;
    params.push(Number(filters.min_quantity));
  }

  sql += ` ORDER BY t.created_at DESC`;

  return db.prepare(sql).all(...params);
}

function getMyTasks(volunteerId) {
  const db = getDb();
  return db.prepare(`
    SELECT t.*,
           d.food_name, d.food_type, d.category, d.special_notes, d.donation_code, d.status as donation_status,
           d.storage_requirements, d.pickup_address, d.pickup_city, d.expiry_time,
           donor.name as donor_name, donor.organization_name as donor_organization, donor.phone as donor_phone,
           ngo.name as ngo_name, ngo.organization_name as ngo_organization, ngo.phone as ngo_phone,
           f.id as feedback_id, f.rating as feedback_rating
    FROM collection_tasks t
    JOIN donations d ON t.donation_id = d.id
    JOIN users donor ON t.donor_id = donor.id
    JOIN users ngo ON t.ngo_id = ngo.id
    LEFT JOIN feedbacks f ON f.donation_id = d.id AND f.user_id = ?
    WHERE t.assigned_volunteer_id = ?
    ORDER BY t.updated_at DESC
  `).all(volunteerId, volunteerId);
}

function acceptTask(volunteerId, taskId) {
  const db = getDb();

  const task = db.prepare('SELECT * FROM collection_tasks WHERE id = ?').get(taskId);
  if (!task) {
    return { success: false, status: 404, message: 'Collection task not found' };
  }

  if (task.assigned_volunteer_id || task.task_status !== 'Available') {
    return {
      success: false,
      status: 409,
      message: `Task ${task.task_code} has already been accepted by another volunteer.`
    };
  }

  const volunteer = db.prepare('SELECT * FROM users WHERE id = ?').get(volunteerId);
  if (!volunteer || volunteer.role !== 'volunteer') {
    return { success: false, status: 403, message: 'Only registered volunteers can accept collection tasks' };
  }

  const now = new Date().toISOString();
  const assignedTaskStatus = statusIsAllowed(db, 'collection_tasks', 'Assigned') ? 'Assigned' : task.status;

  // Atomic update for task
  const res = db.prepare(`
    UPDATE collection_tasks
    SET assigned_volunteer_id = ?,
        task_status = 'Assigned',
      status = ?,
        assigned_at = ?,
        updated_at = ?
    WHERE id = ? AND assigned_volunteer_id IS NULL AND task_status = 'Available'
  `).run(volunteerId, assignedTaskStatus, now, now, taskId);

  if (res.changes === 0) {
    return {
      success: false,
      status: 409,
      message: `Task ${task.task_code} was just accepted by another volunteer.`
    };
  }

  // Update parent donation status to Volunteer_Assigned
  const assignedDonationStatus = statusIsAllowed(db, 'donations', 'Volunteer_Assigned')
    ? 'Volunteer_Assigned'
    : db.prepare('SELECT status FROM donations WHERE id = ?').get(task.donation_id).status;
  db.prepare(`
    UPDATE donations
    SET status = ?,
        updated_at = ?
    WHERE id = ?
  `).run(assignedDonationStatus, now, task.donation_id);

  // Record status history
  db.prepare(`
    INSERT INTO donation_status_history (donation_id, previous_status, new_status, changed_by, remarks, created_at)
    VALUES (?, 'Accepted', 'Volunteer_Assigned', ?, ?, ?)
  `).run(task.donation_id, volunteerId, `Courier ${volunteer.name} accepted collection task ${task.task_code}`, now);

  const updatedTask = db.prepare(`
    SELECT t.*, d.food_name, d.food_type, d.donation_code
    FROM collection_tasks t
    JOIN donations d ON t.donation_id = d.id
    WHERE t.id = ?
  `).get(taskId);

  // Notify donor
  createNotification({
    userId: task.donor_id,
    donationId: task.donation_id,
    taskId: task.id,
    eventType: 'TASK_ASSIGNED',
    title: 'Volunteer Assigned for Pickup',
    message: `${volunteer.name} has accepted task ${task.task_code} to pick up your donation (${updatedTask.food_name || updatedTask.food_type}, ${task.food_quantity} ${task.unit}).`
  });

  notifyAdministrators({
    donationId: task.donation_id,
    taskId: task.id,
    eventType: 'TASK_ASSIGNED',
    title: 'Volunteer Assigned',
    message: `${volunteer.name} accepted collection task ${task.task_code}.`
  });

  // Notify NGO
  createNotification({
    userId: task.ngo_id,
    donationId: task.donation_id,
    taskId: task.id,
    eventType: 'TASK_ASSIGNED',
    title: 'Volunteer Assigned to Transport Donation',
    message: `${volunteer.name} has accepted collection task ${task.task_code} and will deliver the food to your facility.`
  });

  return {
    success: true,
    task: updatedTask,
    message: `You have successfully accepted collection task ${task.task_code}.`
  };
}

function updateTaskStatus(volunteerId, taskId, newStatus) {
  const db = getDb();

  const task = db.prepare(`
        SELECT t.*, d.food_name, d.food_type, d.donation_code, d.donor_id, d.accepted_by_ngo_id,
          d.status as donation_status,
           ngo.organization_name as ngo_org, donor.organization_name as donor_org
    FROM collection_tasks t
    JOIN donations d ON t.donation_id = d.id
    JOIN users ngo ON t.ngo_id = ngo.id
    JOIN users donor ON t.donor_id = donor.id
    WHERE t.id = ?
  `).get(taskId);

  if (!task) return { success: false, status: 404, message: 'Collection task not found' };

  if (task.assigned_volunteer_id !== volunteerId) {
    return { success: false, status: 403, message: 'Unauthorized. You can only update tasks assigned to you.' };
  }

  const volunteer = db.prepare('SELECT name FROM users WHERE id = ?').get(volunteerId);
  const now = new Date().toISOString();

  if (newStatus === 'Collected') {
    if (task.task_status === 'Collected') {
      const current = db.prepare('SELECT * FROM collection_tasks WHERE id = ?').get(taskId);
      return {
        success: true,
        task: current,
        message: 'Pickup already confirmed. The donation is currently in transit.'
      };
    }

    if (task.task_status !== 'Assigned') {
      return { success: false, status: 400, message: `Cannot mark as Collected from current status (${task.task_status})` };
    }

    const collectedTaskStatus = statusIsAllowed(db, 'collection_tasks', 'Collected') ? 'Collected' : task.status;
    db.prepare(`
      UPDATE collection_tasks
      SET task_status = 'Collected',
          status = ?,
          collected_at = ?,
          updated_at = ?
      WHERE id = ?
    `).run(collectedTaskStatus, now, now, taskId);

    // Update parent donation status
    const collectedDonationStatus = statusIsAllowed(db, 'donations', 'Collected')
      ? 'Collected'
      : task.donation_status;
    db.prepare(`
      UPDATE donations
      SET status = ?,
          updated_at = ?
      WHERE id = ?
    `).run(collectedDonationStatus, now, task.donation_id);

    // Record in history
    db.prepare(`
      INSERT INTO donation_status_history (donation_id, previous_status, new_status, changed_by, remarks, created_at)
      VALUES (?, 'Volunteer_Assigned', 'Collected', ?, 'Food collected from donor facility. In transit.', ?)
    `).run(task.donation_id, volunteerId, now);

    // Notify donor
    createNotification({
      userId: task.donor_id,
      donationId: task.donation_id,
      taskId: task.id,
      eventType: 'FOOD_COLLECTED',
      title: 'Food Picked Up by Volunteer',
      message: `${volunteer.name} has collected your donation (${task.food_name || task.food_type}) and is currently transporting it to ${task.ngo_org || 'the NGO'}.`
    });

    notifyAdministrators({
      donationId: task.donation_id,
      taskId: task.id,
      eventType: 'FOOD_COLLECTED',
      title: 'Food Collected',
      message: `${volunteer.name} collected donation ${task.donation_code}.`
    });

    // Notify NGO
    createNotification({
      userId: task.ngo_id,
      donationId: task.donation_id,
      taskId: task.id,
      eventType: 'FOOD_COLLECTED',
      title: 'Food Collected & En Route',
      message: `${volunteer.name} has picked up ${task.food_quantity} ${task.unit} of ${task.food_name || task.food_type}. In transit to your location.`
    });

    const updated = db.prepare('SELECT * FROM collection_tasks WHERE id = ?').get(taskId);
    return { success: true, task: updated, message: 'Task status updated to Collected. In transit.' };
  }

  if (newStatus === 'Delivered' || newStatus === 'Completed') {
    if (task.task_status !== 'Collected' && task.task_status !== 'Assigned') {
      return { success: false, status: 400, message: `Cannot mark as Delivered from current status (${task.task_status})` };
    }

    // Update task to Completed
    db.prepare(`
      UPDATE collection_tasks
      SET task_status = 'Completed',
          status = 'Completed',
          delivered_at = ?,
          completed_at = ?,
          updated_at = ?
      WHERE id = ?
    `).run(now, now, now, taskId);

    const canPersistDelivered = statusIsAllowed(db, 'donations', 'Delivered');
    if (canPersistDelivered) {
      db.prepare(`
        UPDATE donations
        SET status = 'Delivered',
            updated_at = ?
        WHERE id = ?
      `).run(now, task.donation_id);

      db.prepare(`
        INSERT INTO donation_status_history (donation_id, previous_status, new_status, changed_by, remarks, created_at)
        VALUES (?, 'Collected', 'Delivered', ?, 'Food delivered to NGO facility.', ?)
      `).run(task.donation_id, volunteerId, now);
    }

    // Complete the donation after delivery confirmation.
    db.prepare(`
      UPDATE donations
      SET status = 'Completed',
          completed_at = ?,
          updated_at = ?
      WHERE id = ?
    `).run(now, now, task.donation_id);

    // Record in history
    db.prepare(`
      INSERT INTO donation_status_history (donation_id, previous_status, new_status, changed_by, remarks, created_at)
      VALUES (?, ?, 'Completed', ?, 'Food safely delivered to NGO facility and marked Completed', ?)
    `).run(task.donation_id, canPersistDelivered ? 'Delivered' : 'Collected', volunteerId, now);

    // Notify donor
    createNotification({
      userId: task.donor_id,
      donationId: task.donation_id,
      taskId: task.id,
      eventType: 'DONATION_COMPLETED',
      title: 'Donation Successfully Delivered!',
      message: `Your food donation ${task.donation_code} has been delivered to ${task.ngo_org || 'the NGO'}. Thank you for nourishing your community! Please leave a rating.`
    });

    // Notify NGO
    createNotification({
      userId: task.ngo_id,
      donationId: task.donation_id,
      taskId: task.id,
      eventType: 'FOOD_DELIVERED',
      title: 'Food Delivered Safely',
      message: `${volunteer.name} has delivered ${task.food_quantity} ${task.unit} of ${task.food_name || task.food_type}. Donation marked Completed. Please leave a rating.`
    });

    // Notify volunteer
    createNotification({
      userId: volunteerId,
      donationId: task.donation_id,
      taskId: task.id,
      eventType: 'DONATION_COMPLETED',
      title: 'Collection Task Completed!',
      message: `Great job! Task ${task.task_code} has been marked as Completed. You helped rescue ${task.food_quantity} ${task.unit} of food.`
    });

    notifyAdministrators({
      donationId: task.donation_id,
      taskId: task.id,
      eventType: 'FOOD_DELIVERED',
      title: 'Food Delivered',
      message: `Donation ${task.donation_code} was delivered to the NGO and completed.`
    });

    const updated = db.prepare('SELECT * FROM collection_tasks WHERE id = ?').get(taskId);
    return { success: true, task: updated, message: 'Food delivered successfully! Donation marked Completed.' };
  }

  return { success: false, status: 400, message: `Invalid status transition to '${newStatus}'` };
}

module.exports = {
  getAvailableTasks,
  getMyTasks,
  acceptTask,
  updateTaskStatus
};
