const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

// Test DB path
const TEST_DB_PATH = path.join(__dirname, 'test_database.db');

test('Database Engine & Schema Integrity', async (t) => {
  // Clean up previous test db if exists
  if (fs.existsSync(TEST_DB_PATH)) {
    fs.unlinkSync(TEST_DB_PATH);
  }

  const { initDb, seedDb, getDb, closeDb } = require('../server/db');

  await t.test('1. initDb creates all required tables', () => {
    const db = initDb(TEST_DB_PATH);
    assert.ok(db, 'Database instance should be initialized');

    // Check tables exist
    const tables = db.prepare(`SELECT name FROM sqlite_master WHERE type='table'`).all().map(r => r.name);
    const expectedTables = ['users', 'ngo_requirements', 'donations', 'collection_tasks', 'notifications', 'feedbacks'];
    for (const tbl of expectedTables) {
      assert.ok(tables.includes(tbl), `Table ${tbl} must exist in database`);
    }
  });

  await t.test('2. seedDb inserts seed users and sample donations', () => {
    seedDb();
    const db = getDb();
    const users = db.prepare('SELECT username, role FROM users').all();
    assert.strictEqual(users.length >= 4, true, 'At least 4 demo users should be seeded');

    const roles = users.map(u => u.role);
    assert.ok(roles.includes('donor'), 'Should have donor user');
    assert.ok(roles.includes('ngo'), 'Should have ngo user');
    assert.ok(roles.includes('volunteer'), 'Should have volunteer user');
    assert.ok(roles.includes('admin'), 'Should have admin user');

    const donations = db.prepare('SELECT * FROM donations').all();
    assert.ok(donations.length > 0, 'Should have initial sample donations');
  });

  await t.test('3. Unique constraints are enforced for donations and feedback', () => {
    const db = getDb();
    const donor = db.prepare("SELECT id FROM users WHERE role = 'donor'").get();
    const now = new Date().toISOString();

    // Insert donation
    db.prepare(`
      INSERT INTO donations (donation_code, donor_id, food_type, quantity, unit, pickup_location, pickup_time, expiry_time, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run('TEST-DON-01', donor.id, 'Cooked Meals', 10, 'kg', '123 Main St', now, now, 'Completed', now, now);

    const insertedDonation = db.prepare("SELECT id FROM donations WHERE donation_code = 'TEST-DON-01'").get();

    // Duplicate donation code must throw error
    assert.throws(() => {
      db.prepare(`
        INSERT INTO donations (donation_code, donor_id, food_type, quantity, unit, pickup_location, pickup_time, expiry_time, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run('TEST-DON-01', donor.id, 'Fresh Produce', 5, 'kg', '123 Main St', now, now, 'Available', now, now);
    }, /UNIQUE constraint failed/);

    // Feedback duplicate check: same user submitting feedback for same donation
    db.prepare(`
      INSERT INTO feedbacks (user_id, donation_id, role, rating, comment, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(donor.id, insertedDonation.id, 'donor', 5, 'Great coordination!', now);

    // Duplicate feedback should throw
    assert.throws(() => {
      db.prepare(`
        INSERT INTO feedbacks (user_id, donation_id, role, rating, comment, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(donor.id, insertedDonation.id, 'donor', 4, 'Duplicate feedback', now);
    }, /UNIQUE constraint failed/);
  });

  // Cleanup
  closeDb();
  if (fs.existsSync(TEST_DB_PATH)) {
    fs.unlinkSync(TEST_DB_PATH);
  }
});
