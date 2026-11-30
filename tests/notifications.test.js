const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const TEST_DB_PATH = path.join(__dirname, 'test_notifications.db');

test('Notifications and real-time updates', async (t) => {
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);

  const { initDb, seedDb, getDb, closeDb } = require('../server/db');
  initDb(TEST_DB_PATH);
  seedDb();

  const notifService = require('../server/services/notifications');
  const db = getDb();
  const donor = db.prepare("SELECT id FROM users WHERE role = 'donor'").get();
  const ngo = db.prepare("SELECT id FROM users WHERE role = 'ngo'").get();

  await t.test('1. Create notification and test recipient isolation', () => {
    notifService.createNotification({
      userId: donor.id,
      eventType: 'DONATION_ACCEPTED',
      title: 'Donation Accepted',
      message: 'NGO has accepted your donation.'
    });

    const donorNotifs = notifService.getNotificationsForUser(donor.id);
    assert.ok(donorNotifs.length > 0);
    assert.strictEqual(donorNotifs[0].title, 'Donation Accepted');

    // NGO should not see donor's notification
    const ngoNotifs = notifService.getNotificationsForUser(ngo.id);
    const hasDonorNotif = ngoNotifs.some(n => n.message === 'NGO has accepted your donation.');
    assert.strictEqual(hasDonorNotif, false, 'Notifications must be isolated to recipient');
  });

  await t.test('2. Unread counts and mark as read', () => {
    const unreadBefore = notifService.getUnreadCount(donor.id);
    assert.ok(unreadBefore >= 1);

    const donorNotifs = notifService.getNotificationsForUser(donor.id);
    const firstNotif = donorNotifs[0];

    // Mark single as read
    notifService.markAsRead(firstNotif.id, donor.id);
    const unreadAfter = notifService.getUnreadCount(donor.id);
    assert.strictEqual(unreadAfter, unreadBefore - 1);

    // Mark all as read
    notifService.markAllAsRead(donor.id);
    const unreadFinal = notifService.getUnreadCount(donor.id);
    assert.strictEqual(unreadFinal, 0);
  });

  closeDb();
  if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
});
