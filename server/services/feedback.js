const { getDb } = require('../db');
const { createNotification, notifyAdministrators } = require('./notifications');

function submitFeedback(userId, data) {
  const db = getDb();
  const { donation_id, rating, comment } = data;

  const numRating = Number(rating);
  if (!numRating || numRating < 1 || numRating > 5) {
    return { success: false, status: 400, message: 'Rating must be an integer between 1 and 5 stars' };
  }

  if (!comment || !comment.trim()) {
    return { success: false, status: 400, message: 'Written feedback comment is required' };
  }

  const donation = db.prepare('SELECT * FROM donations WHERE id = ?').get(donation_id);
  if (!donation) {
    return { success: false, status: 404, message: 'Donation not found' };
  }

  if (donation.status !== 'Completed') {
    return {
      success: false,
      status: 400,
      message: 'Feedback can only be submitted after a donation activity is Completed.'
    };
  }

  const participant = db.prepare(`
    SELECT 1
    FROM donations d
    LEFT JOIN collection_tasks t ON t.donation_id = d.id
    WHERE d.id = ?
      AND (d.donor_id = ? OR d.accepted_by_ngo_id = ? OR t.assigned_volunteer_id = ?)
  `).get(donation_id, userId, userId, userId);
  if (!participant) {
    return {
      success: false,
      status: 403,
      message: 'Only users who participated in this donation can submit feedback.'
    };
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) {
    return { success: false, status: 401, message: 'User not found' };
  }

  // Check duplicate feedback
  const existing = db.prepare('SELECT id FROM feedbacks WHERE user_id = ? AND donation_id = ?').get(userId, donation_id);
  if (existing) {
    return {
      success: false,
      status: 409,
      message: 'You have already submitted feedback for this completed donation activity.'
    };
  }

  const now = new Date().toISOString();

  try {
    const res = db.prepare(`
      INSERT INTO feedbacks (user_id, donation_id, role, rating, comment, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(userId, donation_id, user.role, numRating, comment.trim(), now);

    const feedback = db.prepare(`
      SELECT f.*, u.name as user_name, u.organization_name
      FROM feedbacks f
      JOIN users u ON f.user_id = u.id
      WHERE f.id = ?
    `).get(res.lastInsertRowid);

    const participants = db.prepare(`
      SELECT user_id FROM (
        SELECT donor_id as user_id FROM donations WHERE id = ?
        UNION SELECT accepted_by_ngo_id FROM donations WHERE id = ? AND accepted_by_ngo_id IS NOT NULL
        UNION SELECT assigned_volunteer_id FROM collection_tasks WHERE donation_id = ? AND assigned_volunteer_id IS NOT NULL
      ) WHERE user_id != ?
    `).all(donation_id, donation_id, donation_id, userId);

    for (const participant of participants) {
      createNotification({
        userId: participant.user_id,
        donationId: donation.id,
        eventType: 'FEEDBACK_RECEIVED',
        title: 'New Feedback Received',
        message: `${user.name} rated your donation ${numRating} stars: "${comment.trim()}"`
      });
    }

    notifyAdministrators({
      donationId: donation.id,
      eventType: 'FEEDBACK_RECEIVED',
      title: 'New Feedback Submitted',
      message: `${user.name} submitted a ${numRating}-star rating for donation ${donation.donation_code || donation.id}.`
    });

    return {
      success: true,
      feedback,
      message: 'Thank you! Your feedback has been recorded successfully.'
    };
  } catch (err) {
    if (err.message && err.message.includes('UNIQUE constraint')) {
      return {
        success: false,
        status: 409,
        message: 'You have already submitted feedback for this completed donation.'
      };
    }
    throw err;
  }
}

function getDonationFeedbacks(donationId) {
  const db = getDb();
  return db.prepare(`
    SELECT f.*, u.name as user_name, u.organization_name, u.role as user_role
    FROM feedbacks f
    JOIN users u ON f.user_id = u.id
    WHERE f.donation_id = ?
    ORDER BY f.created_at DESC
  `).all(donationId);
}

function getMyFeedback(userId) {
  const db = getDb();
  return db.prepare(`
    SELECT f.*, d.donation_code, d.food_name, d.status
    FROM feedbacks f
    JOIN donations d ON d.id = f.donation_id
    WHERE f.user_id = ?
    ORDER BY f.created_at DESC
  `).all(userId);
}

module.exports = {
  submitFeedback,
  getDonationFeedbacks,
  getMyFeedback
};
