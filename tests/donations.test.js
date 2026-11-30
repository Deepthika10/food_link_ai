const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const TEST_DB_PATH = path.join(__dirname, 'test_donations.db');

test('Donation lifecycle across donor and NGO portals', async (t) => {
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);

  const { initDb, seedDb, getDb, closeDb } = require('../server/db');
  initDb(TEST_DB_PATH);
  seedDb();

  const donationsModule = require('../server/services/donations');
  const db = getDb();
  const donor = db.prepare("SELECT id, name FROM users WHERE role = 'donor'").get();
  const ngo = db.prepare("SELECT id, name, organization_name FROM users WHERE role = 'ngo'").get();

  let createdDonationId = null;
  let createdDonationCode = null;

  await t.test('Donor registers surplus food donation with validation', () => {
    // Missing required fields
    const invalidRes = donationsModule.createDonation(donor.id, {
      food_type: '',
      quantity: 0,
      pickup_location: '',
      pickup_time: ''
    });
    assert.strictEqual(invalidRes.success, false);
    assert.ok(invalidRes.errors.length > 0, 'Should return validation errors');

    // Valid donation
    const in4Hours = new Date(Date.now() + 4 * 3600 * 1000).toISOString();
    const validRes = donationsModule.createDonation(donor.id, {
      food_type: 'Cooked Meals',
      quantity: 50,
      unit: 'portions',
      pickup_location: '142 Orchard Grove Blvd',
      pickup_time: in4Hours,
      expiry_time: in4Hours,
      special_notes: 'Hot soup and bread'
    });

    assert.strictEqual(validRes.success, true);
    assert.ok(validRes.donation.donation_code.startsWith('DON-'));
    assert.strictEqual(validRes.donation.status, 'Available');
    createdDonationId = validRes.donation.id;
    createdDonationCode = validRes.donation.donation_code;
  });

  await t.test('NGO views and filters available food donations', () => {
    // All available donations
    const available = donationsModule.getAvailableDonations({});
    assert.ok(available.length >= 2, 'Should list available donations');

    // Filter by food type
    const cookedOnly = donationsModule.getAvailableDonations({ food_type: 'Cooked Meals' });
    assert.ok(cookedOnly.every(d => d.food_type.toLowerCase().includes('cooked')));

    // Filter by location
    const orchardOnly = donationsModule.getAvailableDonations({ location: 'Orchard' });
    assert.ok(orchardOnly.length > 0);

    // Filter by quantity
    const minQty = donationsModule.getAvailableDonations({ min_quantity: 40 });
    assert.ok(minQty.every(d => d.quantity >= 40));

    // Filter with no match -> empty list
    const noMatch = donationsModule.getAvailableDonations({ food_type: 'NonExistentFoodTypeXYZ' });
    assert.strictEqual(noMatch.length, 0);
  });

  await t.test('NGO accepts donation and creates collection task', () => {
    const acceptRes = donationsModule.acceptDonation(ngo.id, createdDonationId);
    assert.strictEqual(acceptRes.success, true);
    assert.strictEqual(acceptRes.donation.status, 'Accepted');
    assert.strictEqual(acceptRes.donation.accepted_by_ngo_id, ngo.id);
    assert.ok(acceptRes.task, 'Should create collection task');
    assert.strictEqual(acceptRes.task.task_status, 'Available');

    const remainingAvailable = donationsModule.getAvailableDonations({});
    assert.ok(!remainingAvailable.some(d => d.id === createdDonationId), 'Accepted donation must leave the available portal');

    // Duplicate acceptance must be rejected safely
    const duplicateRes = donationsModule.acceptDonation(ngo.id, createdDonationId);
    assert.strictEqual(duplicateRes.success, false);
    assert.match(duplicateRes.message, /already (been )?accepted/i);
  });

  await t.test('Donor views donation history and tracking timeline', () => {
    const myDonations = donationsModule.getMyDonations(donor.id, 'donor');
    assert.ok(myDonations.length > 0);

    const tracking = donationsModule.getDonationTracking(donor.id, createdDonationId);
    assert.strictEqual(tracking.success, true);
    assert.strictEqual(tracking.donation.donation_code, createdDonationCode);
    assert.strictEqual(tracking.donation.status, 'Accepted');
    assert.ok(tracking.timeline.length >= 2, 'Should have registered and accepted milestones');
    assert.strictEqual(tracking.timeline[0].step, 'Registered');
    assert.ok(tracking.timeline.some(s => s.step === 'Accepted'), 'Should contain Accepted milestone');
  });

  await t.test('NGO views accepted donations list and tracking timeline', () => {
    const ngoDonations = donationsModule.getMyDonations(ngo.id, 'ngo');
    assert.ok(ngoDonations.length > 0, 'NGO should retrieve accepted donations');
    const matched = ngoDonations.find(d => d.id === createdDonationId);
    assert.ok(matched, 'Created donation should appear in NGO accepted donations');
    assert.strictEqual(matched.status, 'Accepted');
    assert.strictEqual(matched.accepted_by_ngo_id, ngo.id);
    assert.ok(matched.donor_name, 'Should include donor name');

    const ngoTracking = donationsModule.getDonationTracking(ngo.id, createdDonationId);
    assert.strictEqual(ngoTracking.success, true);
    assert.strictEqual(ngoTracking.donation.id, createdDonationId);
    assert.strictEqual(ngoTracking.timeline[1].status, 'completed');
  });

  closeDb();
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
});
