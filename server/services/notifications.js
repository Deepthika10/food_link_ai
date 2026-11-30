const { getDb } = require('../db');

let wsBroadcaster = null;

function setWsBroadcaster(broadcaster) {
  wsBroadcaster = broadcaster;
}

function createNotification({ userId, donationId = null, taskId = null, eventType, title, message }) {
  const db = getDb();
  const now = new Date().toISOString();

  const res = db.prepare(`
    INSERT INTO notifications (user_id, donation_id, task_id, event_type, title, message, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?)
  `).run(userId, donationId, taskId, eventType, title, message, now);

  const notif = db.prepare('SELECT * FROM notifications WHERE id = ?').get(res.lastInsertRowid);

  if (wsBroadcaster) {
    wsBroadcaster(userId, {
      type: 'NOTIFICATION',
      data: notif
    });
  }

  return notif;
}

function notifyMultipleUsers(userIds, payload) {
  const created = [];
  for (const uid of userIds) {
    if (uid) {
      created.push(createNotification({ ...payload, userId: uid }));
    }
  }
  return created;
}

function notifyAdministrators(payload) {
  const db = getDb();
  const administrators = db.prepare("SELECT id FROM users WHERE role = 'admin'").all();
  return notifyMultipleUsers(administrators.map(admin => admin.id), payload);
}

function getNotificationsForUser(userId, limit = 50) {
  const db = getDb();
  return db.prepare(`
    SELECT n.*, d.donation_code, t.task_code
    FROM notifications n
    LEFT JOIN donations d ON n.donation_id = d.id
    LEFT JOIN collection_tasks t ON n.task_id = t.id
    WHERE n.user_id = ?
    ORDER BY n.created_at DESC
    LIMIT ?
  `).all(userId, limit);
}

function getUnreadCount(userId) {
  const db = getDb();
  const res = db.prepare('SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND is_read = 0').get(userId);
  return res ? res.count : 0;
}

function markAsRead(notificationId, userId) {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(notificationId, userId);
  return { success: true };
}

function markAllAsRead(userId) {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(userId);
  return { success: true };
}

module.exports = {
  setWsBroadcaster,
  createNotification,
  notifyMultipleUsers,
  notifyAdministrators,
  getNotificationsForUser,
  getUnreadCount,
  markAsRead,
  markAllAsRead
};
