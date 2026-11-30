const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const TEST_DB_PATH = path.join(__dirname, 'test_tasks.db');

test('Volunteer collection tasks and lifecycle', async (t) => {
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);

  const { initDb, seedDb, getDb, closeDb } = require('../server/db');
  initDb(TEST_DB_PATH);
  seedDb();

  const tasksModule = require('../server/services/tasks');
  const db = getDb();
  const volunteer = db.prepare("SELECT id, name FROM users WHERE role = 'volunteer'").get();

  // Find the seeded available collection task
  const seededTask = db.prepare("SELECT * FROM collection_tasks WHERE task_status = 'Available'").get();
  assert.ok(seededTask, 'Should find seeded available collection task');

  await t.test('1. Get available collection tasks with location info', () => {
    const available = tasksModule.getAvailableTasks({});
    assert.ok(available.length > 0);
    const task = available[0];
    assert.ok(task.pickup_location);
    assert.ok(task.delivery_location);
    assert.ok(task.food_quantity > 0);
    assert.ok(task.pickup_time);
    assert.strictEqual(task.task_status, 'Available');

    // Filter by location
    const filtered = tasksModule.getAvailableTasks({ location: 'Orchard' });
    assert.ok(filtered.length > 0);
  });

  await t.test('2. Volunteer accepts collection task', () => {
    const acceptRes = tasksModule.acceptTask(volunteer.id, seededTask.id);
    assert.strictEqual(acceptRes.success, true);
    assert.strictEqual(acceptRes.task.assigned_volunteer_id, volunteer.id);
    assert.strictEqual(acceptRes.task.task_status, 'Assigned');

    // Duplicate assignment should fail
    const duplicateRes = tasksModule.acceptTask(volunteer.id, seededTask.id);
    assert.strictEqual(duplicateRes.success, false);
    assert.strictEqual(duplicateRes.status, 409);
  });

  await t.test('3. Volunteer views assigned tasks', () => {
    const myTasks = tasksModule.getMyTasks(volunteer.id);
    assert.ok(myTasks.length >= 1);
    const assigned = myTasks.find(t => t.id === seededTask.id);
    assert.ok(assigned);
    assert.strictEqual(assigned.task_status, 'Assigned');
  });

  await t.test('4. Volunteer updates status to Collected', () => {
    const collectedRes = tasksModule.updateTaskStatus(volunteer.id, seededTask.id, 'Collected');
    assert.strictEqual(collectedRes.success, true);
    assert.strictEqual(collectedRes.task.task_status, 'Collected');
    assert.ok(collectedRes.task.collected_at);

    const repeatedPickup = tasksModule.updateTaskStatus(volunteer.id, seededTask.id, 'Collected');
    assert.strictEqual(repeatedPickup.success, true);
    assert.match(repeatedPickup.message, /already confirmed|in transit/i);
  });

  await t.test('5. Volunteer updates status to Delivered (completes donation)', () => {
    const deliveredRes = tasksModule.updateTaskStatus(volunteer.id, seededTask.id, 'Delivered');
    assert.strictEqual(deliveredRes.success, true);
    assert.strictEqual(deliveredRes.task.task_status, 'Completed');
    assert.ok(deliveredRes.task.delivered_at);

    // Verify linked donation status is now 'Completed'
    const donation = db.prepare('SELECT status, completed_at FROM donations WHERE id = ?').get(seededTask.donation_id);
    assert.strictEqual(donation.status, 'Completed');
    assert.ok(donation.completed_at);
  });

  closeDb();
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
});
