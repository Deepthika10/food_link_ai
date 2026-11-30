const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const TEST_DB_PATH = path.join(__dirname, 'test_admin_feedback.db');

test('Admin monitoring, delay detection, and feedback', async (t) => {
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);

  const { initDb, seedDb, getDb, closeDb } = require('../server/db');
  initDb(TEST_DB_PATH);
  seedDb();

  const adminModule = require('../server/services/admin');
  const feedbackModule = require('../server/services/feedback');
  const db = getDb();

  const donor = db.prepare("SELECT id, name FROM users WHERE role = 'donor'").get();
  const ngo = db.prepare("SELECT id, name FROM users WHERE role = 'ngo'").get();
  const volunteer = db.prepare("SELECT id, name FROM users WHERE role = 'volunteer'").get();

  // Find a completed donation from seed
  const completedDonation = db.prepare("SELECT * FROM donations WHERE status = 'Completed'").get();
  assert.ok(completedDonation, 'Should have a completed donation in seed');

  // Find an available donation from seed
  const availableDonation = db.prepare("SELECT * FROM donations WHERE status = 'Available'").get();

  await t.test('Admin dashboard metrics and status filtering', () => {
    const dashboard = adminModule.getAdminDashboard({});
    assert.ok(dashboard.metrics, 'Must return KPI metrics');
    assert.ok(dashboard.metrics.total_donations >= 3);
    assert.ok(dashboard.metrics.available_count >= 1);
    assert.ok(dashboard.metrics.completed_count >= 1);
    assert.ok(dashboard.metrics.total_kg >= 0);

    // Records table
    assert.ok(Array.isArray(dashboard.donations));
    assert.ok(dashboard.donations.length >= 3);

    // Filter by status
    const availableOnly = adminModule.getAdminDashboard({ status: 'Available' });
    assert.ok(availableOnly.donations.every(d => d.status === 'Available'));
  });

  await t.test('Delayed donation detection algorithm', () => {
    // Insert an artificially delayed donation (> 14 hours available)
    const past14Hours = new Date(Date.now() - 14 * 3600 * 1000).toISOString();
    db.prepare(`
      INSERT INTO donations (
        donation_code, donor_id, food_type, quantity, unit,
        pickup_location, pickup_time, expiry_time, status,
        created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Available', ?, ?)
    `).run('DON-DELAYED-TEST', donor.id, 'Cooked Meals', 30, 'kg', 'Downtown Depot', past14Hours, past14Hours, past14Hours, past14Hours);

    const delayedList = adminModule.getDelayedActivities();
    assert.ok(delayedList.length > 0, 'Should detect delayed donation');
    const delayed = delayedList.find(d => d.donation_code === 'DON-DELAYED-TEST');
    assert.ok(delayed);
    assert.strictEqual(delayed.is_delayed, true);
    assert.ok(delayed.delay_reason.length > 0);
  });

  await t.test('Feedback submission for completed donation', () => {
    // Attempt feedback on non-completed donation -> must fail
    const invalidStatusRes = feedbackModule.submitFeedback(donor.id, {
      donation_id: availableDonation.id,
      rating: 5,
      comment: 'Too early for feedback'
    });
    assert.strictEqual(invalidStatusRes.success, false);
    assert.match(invalidStatusRes.message, /completed/i);

    // Missing rating
    const missingRating = feedbackModule.submitFeedback(donor.id, {
      donation_id: completedDonation.id,
      rating: 0,
      comment: 'No stars'
    });
    assert.strictEqual(missingRating.success, false);

    // Valid feedback submission by donor
    const validRes = feedbackModule.submitFeedback(donor.id, {
      donation_id: completedDonation.id,
      rating: 5,
      comment: 'Seamless pickup and distribution. Glad food did not go to waste!'
    });
    assert.strictEqual(validRes.success, true);
    assert.strictEqual(validRes.feedback.rating, 5);

    // Duplicate feedback by same donor -> must fail
    const duplicateRes = feedbackModule.submitFeedback(donor.id, {
      donation_id: completedDonation.id,
      rating: 4,
      comment: 'Trying duplicate'
    });
    assert.strictEqual(duplicateRes.success, false);
    assert.strictEqual(duplicateRes.status, 409);
    assert.match(duplicateRes.message, /already submitted/i);

    // Get feedbacks for completed donation
    const allFeedbacks = feedbackModule.getDonationFeedbacks(completedDonation.id);
    assert.ok(allFeedbacks.length >= 2, 'Should include seeded NGO feedback + new donor feedback');
  });

  closeDb();
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
});
