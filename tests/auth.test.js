const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

process.env.JWT_SECRET = require('node:crypto').randomBytes(32).toString('hex');

const TEST_DB_PATH = path.join(__dirname, 'test_auth.db');

test('Authentication, profile, and RBAC', async (t) => {
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);

  const { initDb, seedDb, closeDb } = require('../server/db');
  initDb(TEST_DB_PATH);
  seedDb();

  const auth = require('../server/auth');

  let donorToken = '';
  let ngoToken = '';

  await t.test('1. Login with valid seed credentials', () => {
    const res = auth.loginUser('donor@foodlink.org', 'Donor123!');
    assert.ok(res.success, 'Login should succeed');
    assert.ok(res.token, 'Should return session token');
    assert.strictEqual(res.user.role, 'donor');
    donorToken = res.token;

    const ngoRes = auth.loginUser('ngo@foodlink.org', 'Ngo123!');
    assert.ok(ngoRes.success);
    ngoToken = ngoRes.token;
  });

  await t.test('2. Login with invalid password fails', () => {
    const res = auth.loginUser('donor@foodlink.org', 'WrongPass!');
    assert.strictEqual(res.success, false);
    assert.match(res.message, /invalid/i);
  });

  await t.test('3. Register new user with validation', () => {
    // Missing required field
    const invalid = auth.registerUser({
      username: '',
      password: 'Password123!',
      role: 'volunteer',
      name: 'Sam Volunteer',
      email: 'sam@vol.org',
      phone: '1234567890',
      address: '77 City Rd'
    });
    assert.strictEqual(invalid.success, false);
    assert.match(invalid.message, /username/i);

    // Valid registration
    const valid = auth.registerUser({
      username: 'sam_vol',
      password: 'Password123!',
      role: 'volunteer',
      name: 'Sam Volunteer',
      email: 'sam@vol.org',
      phone: '1234567890',
      address: '77 City Rd'
    });
    assert.strictEqual(valid.success, true);
    assert.ok(valid.token);
    assert.strictEqual(valid.user.username, 'sam_vol');
  });

  await t.test('4. Get and update profile', () => {
    // Authenticate token
    const user = auth.verifyToken(donorToken);
    assert.ok(user);
    assert.strictEqual(user.role, 'donor');

    // Get profile
    const profile = auth.getProfile(user.id);
    assert.strictEqual(profile.email, 'donor@foodlink.org');
    assert.strictEqual(profile.organization_name, 'Green Garden Bistro');

    // Update profile
    const updateRes = auth.updateProfile(user.id, {
      name: 'Marcus Vance Senior',
      phone: '+1 555-9999',
      organization_name: 'Green Garden Bistro & Organic Cafe',
      address: '142 Orchard Grove Blvd, Central District'
    });
    assert.strictEqual(updateRes.success, true);
    assert.strictEqual(updateRes.user.name, 'Marcus Vance Senior');
    assert.strictEqual(updateRes.user.organization_name, 'Green Garden Bistro & Organic Cafe');

    // Verify persistence
    const reloaded = auth.getProfile(user.id);
    assert.strictEqual(reloaded.name, 'Marcus Vance Senior');
  });

  await t.test('5. Seed quick switch helper', () => {
    const adminSwitch = auth.switchSeedRole('admin');
    assert.ok(adminSwitch.success);
    assert.strictEqual(adminSwitch.user.role, 'admin');
  });

  closeDb();
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
});
