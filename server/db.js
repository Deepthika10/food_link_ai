const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

let dbInstance = null;

const DEFAULT_DB_PATH = path.join(__dirname, '..', 'data', 'foodlink.db');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, key] = storedHash.split(':');
  const keyBuffer = Buffer.from(key, 'hex');
  const derivedKey = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(keyBuffer, derivedKey);
}

function initDb(dbPath = DEFAULT_DB_PATH) {
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  dbInstance = new DatabaseSync(dbPath);

  // Enable foreign keys
  dbInstance.exec('PRAGMA foreign_keys = ON;');

  // Create tables
  dbInstance.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('donor', 'ngo', 'volunteer', 'admin')),
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      organization_name TEXT DEFAULT '',
      address TEXT NOT NULL,
      city TEXT DEFAULT 'Central District',
      latitude REAL DEFAULT 0.0,
      longitude REAL DEFAULT 0.0,
      profile_image TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS ngo_requirements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ngo_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      food_category TEXT DEFAULT 'Cooked Meals,Fresh Produce,Bakery Items,Packaged Foods',
      preferred_food_types TEXT NOT NULL,
      food_type TEXT DEFAULT 'All',
      min_quantity REAL DEFAULT 1.0,
      max_quantity REAL DEFAULT 500.0,
      required_quantity REAL DEFAULT 50.0,
      preferred_location TEXT DEFAULT '',
      max_distance_km REAL DEFAULT 25.0,
      urgency_preference TEXT DEFAULT 'all',
      pickup_preferences TEXT DEFAULT 'Immediate pickup available',
      created_at TEXT DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS donations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      donation_code TEXT UNIQUE NOT NULL,
      donor_id INTEGER NOT NULL REFERENCES users(id),
      food_name TEXT DEFAULT '',
      category TEXT DEFAULT 'Cooked Meals',
      description TEXT DEFAULT '',
      food_type TEXT NOT NULL,
      quantity REAL NOT NULL,
      quantity_unit TEXT DEFAULT 'kg',
      unit TEXT NOT NULL DEFAULT 'kg',
      preparation_date TEXT DEFAULT '',
      expiry_date TEXT DEFAULT '',
      expiry_time TEXT NOT NULL,
      storage_requirements TEXT DEFAULT 'Ambient / Room Temperature',
      pickup_address TEXT DEFAULT '',
      pickup_city TEXT DEFAULT 'Central District',
      pickup_location TEXT NOT NULL,
      pickup_latitude REAL DEFAULT 0.0,
      pickup_longitude REAL DEFAULT 0.0,
      pickup_date TEXT DEFAULT '',
      pickup_time TEXT NOT NULL,
      image_url TEXT DEFAULT '',
      special_notes TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Available' CHECK(status IN ('Available', 'Accepted', 'Volunteer_Assigned', 'Collected', 'Delivered', 'Completed', 'Cancelled', 'Expired')),
      accepted_by_ngo_id INTEGER REFERENCES users(id),
      accepted_at TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS donation_acceptances (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      donation_id INTEGER NOT NULL REFERENCES donations(id) ON DELETE CASCADE,
      ngo_id INTEGER NOT NULL REFERENCES users(id),
      accepted_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS collection_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_code TEXT UNIQUE NOT NULL,
      donation_id INTEGER NOT NULL UNIQUE REFERENCES donations(id) ON DELETE CASCADE,
      donor_id INTEGER NOT NULL REFERENCES users(id),
      ngo_id INTEGER NOT NULL REFERENCES users(id),
      pickup_location TEXT NOT NULL,
      delivery_location TEXT NOT NULL,
      pickup_time TEXT NOT NULL,
      food_quantity REAL NOT NULL,
      unit TEXT NOT NULL,
      assigned_volunteer_id INTEGER REFERENCES users(id),
      task_status TEXT NOT NULL DEFAULT 'Available' CHECK(task_status IN ('Available', 'Assigned', 'Collected', 'Delivered', 'Completed')),
      status TEXT DEFAULT 'Available',
      assigned_at TEXT,
      collected_at TEXT,
      delivered_at TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS donation_status_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      donation_id INTEGER NOT NULL REFERENCES donations(id) ON DELETE CASCADE,
      previous_status TEXT,
      new_status TEXT NOT NULL,
      changed_by INTEGER REFERENCES users(id),
      remarks TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      donation_id INTEGER REFERENCES donations(id) ON DELETE SET NULL,
      task_id INTEGER REFERENCES collection_tasks(id) ON DELETE SET NULL,
      event_type TEXT NOT NULL,
      notification_type TEXT DEFAULT '',
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS feedbacks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      donation_id INTEGER NOT NULL REFERENCES donations(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
      comment TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, donation_id)
    );

    CREATE INDEX IF NOT EXISTS idx_donations_status ON donations(status);
    CREATE INDEX IF NOT EXISTS idx_donations_donor ON donations(donor_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_status ON collection_tasks(task_status);
    CREATE INDEX IF NOT EXISTS idx_tasks_volunteer ON collection_tasks(assigned_volunteer_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
    CREATE INDEX IF NOT EXISTS idx_history_donation ON donation_status_history(donation_id);
  `);

  migrateExistingSchema();

  return dbInstance;
}

function migrateExistingSchema() {
  const migrations = {
    users: {
      city: "TEXT DEFAULT 'Central District'",
      profile_image: "TEXT DEFAULT ''",
      updated_at: "TEXT DEFAULT ''"
    },
    ngo_requirements: {
      food_category: "TEXT DEFAULT 'Cooked Meals,Fresh Produce,Bakery Items,Packaged Foods'",
      food_type: "TEXT DEFAULT 'All'",
      required_quantity: 'REAL DEFAULT 50.0',
      preferred_location: "TEXT DEFAULT ''",
      pickup_preferences: "TEXT DEFAULT 'Immediate pickup available'",
      created_at: "TEXT DEFAULT ''"
    },
    donations: {
      food_name: "TEXT DEFAULT ''",
      category: "TEXT DEFAULT 'Cooked Meals'",
      description: "TEXT DEFAULT ''",
      quantity_unit: "TEXT DEFAULT 'kg'",
      preparation_date: "TEXT DEFAULT ''",
      expiry_date: "TEXT DEFAULT ''",
      storage_requirements: "TEXT DEFAULT 'Ambient / Room Temperature'",
      pickup_address: "TEXT DEFAULT ''",
      pickup_city: "TEXT DEFAULT 'Central District'",
      pickup_date: "TEXT DEFAULT ''",
      image_url: "TEXT DEFAULT ''",
      special_notes: "TEXT DEFAULT ''"
    },
    collection_tasks: {
      status: "TEXT DEFAULT 'Available'",
      completed_at: 'TEXT'
    },
    notifications: {
      notification_type: "TEXT DEFAULT ''"
    }
  };

  for (const [table, columns] of Object.entries(migrations)) {
    const existingColumns = new Set(dbInstance.prepare(`PRAGMA table_info(${table})`).all().map(column => column.name));
    for (const [column, definition] of Object.entries(columns)) {
      if (!existingColumns.has(column)) {
        dbInstance.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
      }
    }
  }
}

function getDb() {
  if (!dbInstance) {
    return initDb();
  }
  return dbInstance;
}

function closeDb() {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch (_) {}
    dbInstance = null;
  }
}

function seedDb() {
  const db = getDb();
  const now = new Date().toISOString();

  // Check if users already seeded
  const existingUsers = db.prepare('SELECT count(*) as count FROM users').get();
  if (existingUsers.count > 0) {
    return;
  }

  // Insert standard seed accounts
  const insertUser = db.prepare(`
    INSERT INTO users (username, password_hash, role, name, email, phone, organization_name, address, city, latitude, longitude, profile_image, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const donorPass = hashPassword('Donor123!');
  const ngoPass = hashPassword('Ngo123!');
  const volPass = hashPassword('Volunteer123!');
  const adminPass = hashPassword('Admin123!');

  // 1. Primary Donor: Marcus Vance (Green Garden Bistro)
  const d1Res = insertUser.run(
    'donor@foodlink.org', donorPass, 'donor', 'Marcus Vance', 'donor@foodlink.org',
    '+1 555-0101', 'Green Garden Bistro', '142 Orchard Grove Blvd, Central District',
    'Central District', 12.9720, 77.5950, '', now, now
  );
  const donor1Id = d1Res.lastInsertRowid;

  // 2. Second Donor: Priya Sharma (Royal Feast Banquet Hall)
  const d2Res = insertUser.run(
    'donor2@foodlink.org', donorPass, 'donor', 'Priya Sharma', 'donor2@foodlink.org',
    '+1 555-0105', 'Royal Feast Banquet Hall', '75 Grand Palace Road, West District',
    'West District', 12.9650, 77.5820, '', now, now
  );
  const donor2Id = d2Res.lastInsertRowid;

  // 3. Primary NGO: Elena Rostova (Hope Harbor Food Bank)
  const n1Res = insertUser.run(
    'ngo@foodlink.org', ngoPass, 'ngo', 'Elena Rostova', 'ngo@foodlink.org',
    '+1 555-0102', 'Hope Harbor Food Bank', '88 Hope Valley Ave, East District',
    'East District', 12.9760, 77.6020, '', now, now
  );
  const ngo1Id = n1Res.lastInsertRowid;

  // 4. Second NGO: David Chen (Community Care Relief)
  const n2Res = insertUser.run(
    'ngo2@foodlink.org', ngoPass, 'ngo', 'David Chen', 'ngo2@foodlink.org',
    '+1 555-0106', 'Community Care Relief', '310 Unity Center Way, North District',
    'North District', 12.9850, 77.5980, '', now, now
  );
  const ngo2Id = n2Res.lastInsertRowid;

  // 5. Volunteer 1: Alex Rivera (Urban Cycle Courier)
  const v1Res = insertUser.run(
    'volunteer@foodlink.org', volPass, 'volunteer', 'Alex Rivera', 'volunteer@foodlink.org',
    '+1 555-0103', 'Urban Cycle Couriers', '210 Pine Creek Rd, South District',
    'South District', 12.9680, 77.5910, '', now, now
  );
  const vol1Id = v1Res.lastInsertRowid;

  // 6. Volunteer 2: Samira Khan (Rapid Community Transit)
  const v2Res = insertUser.run(
    'volunteer2@foodlink.org', volPass, 'volunteer', 'Samira Khan', 'volunteer2@foodlink.org',
    '+1 555-0107', 'Rapid Community Transit', '45 Maplewood Crescent, West District',
    'West District', 12.9640, 77.5850, '', now, now
  );
  const vol2Id = v2Res.lastInsertRowid;

  // 7. Volunteer 3: Jordan Taylor (Metro Aid Volunteer)
  const v3Res = insertUser.run(
    'volunteer3@foodlink.org', volPass, 'volunteer', 'Jordan Taylor', 'volunteer3@foodlink.org',
    '+1 555-0108', 'Metro Aid Volunteer Network', '19 Elm Street, Central District',
    'Central District', 12.9730, 77.5970, '', now, now
  );
  const vol3Id = v3Res.lastInsertRowid;

  // 8. Administrator: Chief System Admin (Platform Oversight)
  const aRes = insertUser.run(
    'admin@foodlink.org', adminPass, 'admin', 'Chief System Admin', 'admin@foodlink.org',
    '+1 555-0100', 'FoodLink AI Foundation', '100 Governance Plaza, Suite 400',
    'Central District', 12.9716, 77.5946, '', now, now
  );
  const adminId = aRes.lastInsertRowid;

  // NGO Requirements
  const insertReqs = db.prepare(`
    INSERT INTO ngo_requirements (
      ngo_id, food_category, preferred_food_types, food_type,
      min_quantity, max_quantity, required_quantity, preferred_location,
      max_distance_km, urgency_preference, pickup_preferences, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertReqs.run(
    ngo1Id, 'Cooked Meals,Fresh Produce,Bakery Items', 'Cooked Meals,Fresh Produce,Bakery Items', 'Vegetarian',
    5, 200, 50, 'East District', 15, 'all', 'Refrigerated or insulated transport available', now, now
  );

  insertReqs.run(
    ngo2Id, 'Cooked Meals,Packaged Foods,Dairy Products', 'Cooked Meals,Packaged Foods,Dairy Products', 'All',
    10, 350, 100, 'North District', 25, 'urgent', 'Can dispatch large capacity vans for immediate pickup', now, now
  );

  // Helper timestamps
  const hour = 3600 * 1000;
  const in2Hours = new Date(Date.now() + 2 * hour).toISOString();
  const in4Hours = new Date(Date.now() + 4 * hour).toISOString();
  const in6Hours = new Date(Date.now() + 6 * hour).toISOString();
  const in12Hours = new Date(Date.now() + 12 * hour).toISOString();
  const tomorrow = new Date(Date.now() + 24 * hour).toISOString();
  const dayAfterTomorrow = new Date(Date.now() + 48 * hour).toISOString();

  const past1Hour = new Date(Date.now() - 1 * hour).toISOString();
  const past3Hours = new Date(Date.now() - 3 * hour).toISOString();
  const past8Hours = new Date(Date.now() - 8 * hour).toISOString();
  const past14Hours = new Date(Date.now() - 14 * hour).toISOString(); // for delayed threshold (> 12h)
  const pastYesterday = new Date(Date.now() - 24 * hour).toISOString();
  const past2Days = new Date(Date.now() - 48 * hour).toISOString();

  const insertDonation = db.prepare(`
    INSERT INTO donations (
      donation_code, donor_id, food_name, category, description,
      food_type, quantity, quantity_unit, unit, preparation_date,
      expiry_date, expiry_time, storage_requirements, pickup_address,
      pickup_city, pickup_location, pickup_latitude, pickup_longitude,
      pickup_date, pickup_time, image_url, special_notes,
      status, accepted_by_ngo_id, accepted_at, completed_at, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertHistory = db.prepare(`
    INSERT INTO donation_status_history (donation_id, previous_status, new_status, changed_by, remarks, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const insertTask = db.prepare(`
    INSERT INTO collection_tasks (
      task_code, donation_id, donor_id, ngo_id, pickup_location, delivery_location,
      pickup_time, food_quantity, unit, assigned_volunteer_id, task_status, status,
      assigned_at, collected_at, delivered_at, completed_at, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertAcceptance = db.prepare(`
    INSERT INTO donation_acceptances (donation_id, ngo_id, accepted_at)
    VALUES (?, ?, ?)
  `);

  const insertFeedback = db.prepare(`
    INSERT INTO feedbacks (user_id, donation_id, role, rating, comment, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const insertNotif = db.prepare(`
    INSERT INTO notifications (user_id, donation_id, task_id, event_type, notification_type, title, message, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // --- SEED DONATIONS (12 records covering all lifecycle stages and criteria) ---

  // 1. Available: Fresh Vegetable Biryani & Lentil Stew (High Match for Hope Harbor)
  const d1 = insertDonation.run(
    'DON-20261013-001', donor1Id, 'Nutritious Vegetable Biryani & Dal', 'Cooked Meals',
    'Freshly cooked aromatic basmati rice with mixed seasonal vegetables, served with spiced yellow lentil dal.',
    'Cooked Meals', 45, 'kg', 'kg', past1Hour,
    in4Hours, in4Hours, 'Insulated Thermal Containers / Keep Warm', '142 Orchard Grove Blvd',
    'Central District', 'Green Garden Bistro - 142 Orchard Grove Blvd', 12.9720, 77.5950,
    new Date().toISOString().slice(0, 10), in2Hours, 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=500&auto=format&fit=crop&q=60',
    'Packed in sanitized thermal containers. Ready for immediate pickup.',
    'Available', null, null, null, past1Hour, past1Hour
  );
  insertHistory.run(d1.lastInsertRowid, null, 'Available', donor1Id, 'Donation registered and published', past1Hour);

  // 2. Available: Organic Farm Crisp Produce Crates
  const d2 = insertDonation.run(
    'DON-20261013-002', donor1Id, 'Organic Farm Crisp Produce Crates', 'Fresh Produce',
    'Surplus farm-fresh organic tomatoes, crisp garden lettuce, green bell peppers, and cucumbers in wooden crates.',
    'Fresh Produce', 80, 'kg', 'kg', past3Hours,
    tomorrow, tomorrow, 'Cool Dry Storage', '142 Orchard Grove Blvd',
    'Central District', 'Green Garden Bistro - 142 Orchard Grove Blvd', 12.9720, 77.5950,
    new Date().toISOString().slice(0, 10), in4Hours, 'https://images.unsplash.com/photo-1610348725531-843dff563e2c?w=500&auto=format&fit=crop&q=60',
    'Loaded in 8 sturdy stackable crates. Easy for van pickup.',
    'Available', null, null, null, past3Hours, past3Hours
  );
  insertHistory.run(d2.lastInsertRowid, null, 'Available', donor1Id, 'Donation registered and published', past3Hours);

  // 3. Available: Artisanal Sourdough & Whole Wheat Breads
  const d3 = insertDonation.run(
    'DON-20261013-003', donor1Id, 'Artisanal Sourdough & Wheat Loaves', 'Bakery Items',
    'Daily surplus from artisan bakery: freshly baked sourdough boules, seeded whole wheat loaves, and French baguettes.',
    'Bakery Items', 30, 'kg', 'kg', past1Hour,
    in12Hours, in12Hours, 'Room Temperature / Keep Dry', '142 Orchard Grove Blvd',
    'Central District', 'Green Garden Bistro - 142 Orchard Grove Blvd', 12.9720, 77.5950,
    new Date().toISOString().slice(0, 10), in2Hours, 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=500&auto=format&fit=crop&q=60',
    'Individually bagged in food-grade paper packaging.',
    'Available', null, null, null, past1Hour, past1Hour
  );
  insertHistory.run(d3.lastInsertRowid, null, 'Available', donor1Id, 'Donation registered and published', past1Hour);

  // 4. Available: Royal Feast Chicken Pulao & Gravy (Non-Veg)
  const d4 = insertDonation.run(
    'DON-20261013-004', donor2Id, 'Royal Feast Chicken Pulao & Gravy', 'Cooked Meals',
    'Surplus wedding banquet chicken pulao prepared with tender chicken pieces, saffron spices, and rich curry gravy.',
    'Cooked Meals', 120, 'kg', 'kg', past3Hours,
    in4Hours, in4Hours, 'Heated Storage / Immediate Consumption', '75 Grand Palace Road',
    'West District', 'Royal Feast Banquet Hall - 75 Grand Palace Road', 12.9650, 77.5820,
    new Date().toISOString().slice(0, 10), in2Hours, 'https://images.unsplash.com/photo-1589302168068-964664d93dc0?w=500&auto=format&fit=crop&q=60',
    'Stored in heavy commercial chafing dishes. Bring suitable transfer buckets.',
    'Available', null, null, null, past3Hours, past3Hours
  );
  insertHistory.run(d4.lastInsertRowid, null, 'Available', donor2Id, 'Donation registered and published', past3Hours);

  // 5. Available and delayed for administrator monitoring: Surplus Canned Stew & Preserves
  const d5 = insertDonation.run(
    'DON-20261012-005', donor2Id, 'Surplus Canned Stews & Beans', 'Packaged Foods',
    'Unopened commercial carton boxes of nutritious hearty bean stew and canned vegetables.',
    'Vegetarian', 50, 'kg', 'kg', pastYesterday,
    dayAfterTomorrow, dayAfterTomorrow, 'Ambient Shelf Storage', '75 Grand Palace Road',
    'West District', 'Royal Feast Banquet Hall - 75 Grand Palace Road', 12.9650, 77.5820,
    pastYesterday.slice(0, 10), past14Hours, 'https://images.unsplash.com/photo-1584269600464-37b1b58a9fe7?w=500&auto=format&fit=crop&q=60',
    'Factory sealed boxes, ready whenever courier arrives.',
    'Available', null, null, null, past14Hours, past14Hours
  );
  insertHistory.run(d5.lastInsertRowid, null, 'Available', donor2Id, 'Donation registered and published', past14Hours);

  // 6. Accepted: Fresh Dairy Milk & Yogurt Cartons (Accepted by NGO 1, Task awaiting volunteer)
  const d6 = insertDonation.run(
    'DON-20261013-006', donor1Id, 'Chilled Dairy Milk & Yogurt Tubs', 'Dairy Products',
    'Pasteurized whole milk crates (40 liters) and organic probiotic Greek yogurt tubs (20 kg).',
    'Vegetarian', 60, 'kg', 'kg', past3Hours,
    in6Hours, in6Hours, 'Strict Refrigeration (< 4°C)', '142 Orchard Grove Blvd',
    'Central District', 'Green Garden Bistro - 142 Orchard Grove Blvd', 12.9720, 77.5950,
    new Date().toISOString().slice(0, 10), in2Hours, 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=500&auto=format&fit=crop&q=60',
    'Requires chilled container or ice packs during transit.',
    'Accepted', ngo1Id, past1Hour, null, past3Hours, past1Hour
  );
  const don6Id = d6.lastInsertRowid;
  insertAcceptance.run(don6Id, ngo1Id, past1Hour);
  insertHistory.run(don6Id, null, 'Available', donor1Id, 'Donation registered', past3Hours);
  insertHistory.run(don6Id, 'Available', 'Accepted', ngo1Id, 'Accepted by Hope Harbor Food Bank', past1Hour);
  insertTask.run(
    'TSK-20261013-001', don6Id, donor1Id, ngo1Id,
    'Green Garden Bistro - 142 Orchard Grove Blvd', 'Hope Harbor Food Bank - 88 Hope Valley Ave',
    in2Hours, 60, 'kg', null, 'Available', 'Available',
    null, null, null, null, past1Hour, past1Hour
  );

  // 7. Volunteer Assigned: Continental Pasta & Roasted Veggies (Accepted by NGO 1, Assigned to Vol 1)
  const d7 = insertDonation.run(
    'DON-20261013-007', donor1Id, 'Continental Penne Pasta & Roasted Veggies', 'Cooked Meals',
    'Penne pasta tossed in roasted garlic marinara with zucchini, cherry tomatoes, and basil.',
    'Cooked Meals', 35, 'kg', 'kg', past3Hours,
    in6Hours, in6Hours, 'Warm Storage / Insulated Carrier', '142 Orchard Grove Blvd',
    'Central District', 'Green Garden Bistro - 142 Orchard Grove Blvd', 12.9720, 77.5950,
    new Date().toISOString().slice(0, 10), in2Hours, 'https://images.unsplash.com/photo-1621996346565-e3d5d62816e8?w=500&auto=format&fit=crop&q=60',
    'Ready for immediate pickup. Packed in 5 foil trays.',
    'Volunteer_Assigned', ngo1Id, past2Days, null, past3Hours, past1Hour
  );
  const don7Id = d7.lastInsertRowid;
  insertAcceptance.run(don7Id, ngo1Id, past3Hours);
  insertHistory.run(don7Id, null, 'Available', donor1Id, 'Donation registered', past3Hours);
  insertHistory.run(don7Id, 'Available', 'Accepted', ngo1Id, 'Accepted by Hope Harbor Food Bank', past2Days);
  insertHistory.run(don7Id, 'Accepted', 'Volunteer_Assigned', vol1Id, 'Courier Alex Rivera assigned for pickup', past1Hour);
  insertTask.run(
    'TSK-20261013-002', don7Id, donor1Id, ngo1Id,
    'Green Garden Bistro - 142 Orchard Grove Blvd', 'Hope Harbor Food Bank - 88 Hope Valley Ave',
    in2Hours, 35, 'kg', vol1Id, 'Assigned', 'Assigned',
    past1Hour, null, null, null, past2Days, past1Hour
  );

  // 8. Collected (In Transit): Banquet Mixed Sandwiches & Wraps (Assigned to Vol 2, currently en route)
  const d8 = insertDonation.run(
    'DON-20261013-008', donor2Id, 'Gourmet Club Sandwiches & Wraps', 'Cooked Meals',
    'Assorted whole-grain deli sandwiches and tortilla wraps (paneer, egg salad, and roasted vegetable).',
    'Cooked Meals', 40, 'kg', 'kg', past3Hours,
    in4Hours, in4Hours, 'Insulated Cool Bags', '75 Grand Palace Road',
    'West District', 'Royal Feast Banquet Hall - 75 Grand Palace Road', 12.9650, 77.5820,
    new Date().toISOString().slice(0, 10), past1Hour, 'https://images.unsplash.com/photo-1509722747041-616f39b57569?w=500&auto=format&fit=crop&q=60',
    'Courier has picked up food and is traveling towards North District.',
    'Collected', ngo2Id, past3Hours, null, past3Hours, past1Hour
  );
  const don8Id = d8.lastInsertRowid;
  insertAcceptance.run(don8Id, ngo2Id, past3Hours);
  insertHistory.run(don8Id, null, 'Available', donor2Id, 'Donation registered', past3Hours);
  insertHistory.run(don8Id, 'Available', 'Accepted', ngo2Id, 'Accepted by Community Care Relief', past2Days);
  insertHistory.run(don8Id, 'Accepted', 'Volunteer_Assigned', vol2Id, 'Courier Samira Khan assigned', past3Hours);
  insertHistory.run(don8Id, 'Volunteer_Assigned', 'Collected', vol2Id, 'Food picked up from donor facility. En route.', past1Hour);
  insertTask.run(
    'TSK-20261013-003', don8Id, donor2Id, ngo2Id,
    'Royal Feast Banquet Hall - 75 Grand Palace Road', 'Community Care Relief - 310 Unity Center Way',
    past1Hour, 40, 'kg', vol2Id, 'Collected', 'Collected',
    past3Hours, past1Hour, null, null, past3Hours, past1Hour
  );

  // 9. Delivered (Awaiting Delivery Confirmation / Completed): Fresh Harvest Apples & Citrus
  const d9 = insertDonation.run(
    'DON-20261013-009', donor1Id, 'Fresh Honeycrisp Apples & Sweet Oranges', 'Fresh Produce',
    'Crisp sweet apples and ripe oranges in reinforced crates from fresh morning delivery surplus.',
    'Vegan', 70, 'kg', 'kg', past8Hours,
    tomorrow, tomorrow, 'Ventilated Crates', '142 Orchard Grove Blvd',
    'Central District', 'Green Garden Bistro - 142 Orchard Grove Blvd', 12.9720, 77.5950,
    new Date().toISOString().slice(0, 10), past3Hours, 'https://images.unsplash.com/photo-1560806887-1e4cd0b6cbd6?w=500&auto=format&fit=crop&q=60',
    'Successfully delivered at NGO receiving dock. Signed for by receiving staff.',
    'Delivered', ngo1Id, past8Hours, null, past8Hours, past1Hour
  );
  const don9Id = d9.lastInsertRowid;
  insertAcceptance.run(don9Id, ngo1Id, past8Hours);
  insertHistory.run(don9Id, null, 'Available', donor1Id, 'Donation registered', past8Hours);
  insertHistory.run(don9Id, 'Available', 'Accepted', ngo1Id, 'Accepted by Hope Harbor Food Bank', past8Hours);
  insertHistory.run(don9Id, 'Accepted', 'Volunteer_Assigned', vol3Id, 'Courier Jordan Taylor assigned', past3Hours);
  insertHistory.run(don9Id, 'Volunteer_Assigned', 'Collected', vol3Id, 'Food collected from Bistro', past2Days);
  insertHistory.run(don9Id, 'Collected', 'Delivered', vol3Id, 'Delivered safely at Hope Harbor Food Bank', past1Hour);
  insertTask.run(
    'TSK-20261013-004', don9Id, donor1Id, ngo1Id,
    'Green Garden Bistro - 142 Orchard Grove Blvd', 'Hope Harbor Food Bank - 88 Hope Valley Ave',
    past3Hours, 70, 'kg', vol3Id, 'Delivered', 'Delivered',
    past3Hours, past2Days, past1Hour, null, past8Hours, past1Hour
  );

  // 10. Completed (Full Lifecycle with Feedback): Dinner Buffet Stew & Steamed Rice
  const d10 = insertDonation.run(
    'DON-20261012-010', donor1Id, 'Dinner Buffet Vegetable Stew & Rice', 'Cooked Meals',
    'Evening dinner buffet surplus: steamed jasmine rice, hearty mixed vegetable curry, and garlic naan.',
    'Cooked Meals', 60, 'kg', 'kg', pastYesterday,
    pastYesterday, pastYesterday, 'Insulated Warmers', '142 Orchard Grove Blvd',
    'Central District', 'Green Garden Bistro - 142 Orchard Grove Blvd', 12.9720, 77.5950,
    pastYesterday.slice(0, 10), pastYesterday, 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=500&auto=format&fit=crop&q=60',
    'Delivered safely and fully distributed to community kitchen.',
    'Completed', ngo1Id, pastYesterday, pastYesterday, pastYesterday, pastYesterday
  );
  const don10Id = d10.lastInsertRowid;
  insertAcceptance.run(don10Id, ngo1Id, pastYesterday);
  insertHistory.run(don10Id, null, 'Available', donor1Id, 'Donation registered', pastYesterday);
  insertHistory.run(don10Id, 'Available', 'Accepted', ngo1Id, 'Accepted by Hope Harbor Food Bank', pastYesterday);
  insertHistory.run(don10Id, 'Accepted', 'Volunteer_Assigned', vol1Id, 'Assigned to Alex Rivera', pastYesterday);
  insertHistory.run(don10Id, 'Volunteer_Assigned', 'Collected', vol1Id, 'Food collected', pastYesterday);
  insertHistory.run(don10Id, 'Collected', 'Delivered', vol1Id, 'Food delivered to Hope Harbor', pastYesterday);
  insertHistory.run(don10Id, 'Delivered', 'Completed', adminId, 'Delivery verified and marked completed', pastYesterday);
  insertTask.run(
    'TSK-20261012-005', don10Id, donor1Id, ngo1Id,
    'Green Garden Bistro - 142 Orchard Grove Blvd', 'Hope Harbor Food Bank - 88 Hope Valley Ave',
    pastYesterday, 60, 'kg', vol1Id, 'Completed', 'Completed',
    pastYesterday, pastYesterday, pastYesterday, pastYesterday, pastYesterday, pastYesterday
  );
  insertFeedback.run(ngo1Id, don10Id, 'ngo', 5, 'Exceptional quality food, packed perfectly and delivered warm. Nourished 85 shelter residents!', pastYesterday);

  // 11. Completed: Fresh Morning Muffins & Danish Pastries (From Royal Feast to Community Care)
  const d11 = insertDonation.run(
    'DON-20261012-011', donor2Id, 'Morning Blueberry Muffins & Danish Pastries', 'Bakery Items',
    'Conference breakfast surplus: fresh blueberry streusel muffins, chocolate croissants, and fruit danishes.',
    'Vegetarian', 25, 'kg', 'kg', past2Days,
    pastYesterday, pastYesterday, 'Clean Pastry Boxes', '75 Grand Palace Road',
    'West District', 'Royal Feast Banquet Hall - 75 Grand Palace Road', 12.9650, 77.5820,
    past2Days.slice(0, 10), past2Days, 'https://images.unsplash.com/photo-1558961363-fa8fdf82db35?w=500&auto=format&fit=crop&q=60',
    'Distributed to after-school youth shelter with warm tea.',
    'Completed', ngo2Id, past2Days, pastYesterday, past2Days, pastYesterday
  );
  const don11Id = d11.lastInsertRowid;
  insertAcceptance.run(don11Id, ngo2Id, past2Days);
  insertHistory.run(don11Id, null, 'Available', donor2Id, 'Donation registered', past2Days);
  insertHistory.run(don11Id, 'Available', 'Accepted', ngo2Id, 'Accepted by Community Care Relief', past2Days);
  insertHistory.run(don11Id, 'Accepted', 'Volunteer_Assigned', vol2Id, 'Courier Samira Khan assigned', past2Days);
  insertHistory.run(don11Id, 'Volunteer_Assigned', 'Collected', vol2Id, 'Pastries collected', past2Days);
  insertHistory.run(don11Id, 'Collected', 'Delivered', vol2Id, 'Delivered to Community Care Center', pastYesterday);
  insertHistory.run(don11Id, 'Delivered', 'Completed', adminId, 'Verified and completed', pastYesterday);
  insertTask.run(
    'TSK-20261012-006', don11Id, donor2Id, ngo2Id,
    'Royal Feast Banquet Hall - 75 Grand Palace Road', 'Community Care Relief - 310 Unity Center Way',
    past2Days, 25, 'kg', vol2Id, 'Completed', 'Completed',
    past2Days, past2Days, pastYesterday, pastYesterday, past2Days, pastYesterday
  );
  insertFeedback.run(ngo2Id, don11Id, 'ngo', 5, 'The youth at our shelter loved the fresh bakery treats. Thank you Royal Feast!', pastYesterday);

  // 12. Available: Healthy Fruit Juice & Smoothie Bottles (Packaged)
  const d12 = insertDonation.run(
    'DON-20261013-012', donor1Id, 'Cold-Pressed Orange & Mango Juices', 'Beverages',
    'Unopened 500ml cold-pressed citrus and mango juices from weekend brunch event.',
    'Vegan', 30, 'kg', 'kg', past1Hour,
    in12Hours, in12Hours, 'Chilled Cooler (< 5°C)', '142 Orchard Grove Blvd',
    'Central District', 'Green Garden Bistro - 142 Orchard Grove Blvd', 12.9720, 77.5950,
    new Date().toISOString().slice(0, 10), in4Hours, 'https://images.unsplash.com/photo-1600271886742-f049cd451bba?w=500&auto=format&fit=crop&q=60',
    'Packed in chilled insulated ice chest for pickup.',
    'Available', null, null, null, past1Hour, past1Hour
  );
  insertHistory.run(d12.lastInsertRowid, null, 'Available', donor1Id, 'Donation registered and published', past1Hour);

  // Notifications for demonstration
  insertNotif.run(donor1Id, don6Id, 1, 'DONATION_ACCEPTED', 'DONATION_ACCEPTED', 'Donation Accepted', 'Hope Harbor Food Bank has accepted your donation DON-20261013-006 (Chilled Dairy Milk).', 0, now);
  insertNotif.run(vol1Id, don6Id, 1, 'TASK_AVAILABLE', 'TASK_AVAILABLE', 'Task Available', 'A new collection task TSK-20261013-001 is available in Central District.', 0, now);
  insertNotif.run(donor1Id, don7Id, 2, 'TASK_ASSIGNED', 'TASK_ASSIGNED', 'Volunteer Courier Assigned', 'Alex Rivera has accepted the task to collect your donation DON-20261013-007.', 0, now);
  insertNotif.run(ngo2Id, don8Id, 3, 'FOOD_COLLECTED', 'FOOD_COLLECTED', 'Food Collected & En Route', 'Samira Khan has collected 40 kg of Gourmet Club Sandwiches from Royal Feast.', 0, now);
  insertNotif.run(ngo1Id, don9Id, 4, 'FOOD_DELIVERED', 'FOOD_DELIVERED', 'Food Delivered Safely', 'Jordan Taylor has delivered 70 kg of Fresh Apples & Sweet Oranges. Please verify receipt.', 0, now);
  insertNotif.run(donor1Id, don10Id, 5, 'DONATION_COMPLETED', 'DONATION_COMPLETED', 'Donation Completed & Feedback Received', 'Hope Harbor Food Bank completed donation DON-20261012-010 and left a 5-star review!', 1, pastYesterday);
}

module.exports = {
  initDb,
  getDb,
  closeDb,
  seedDb,
  hashPassword,
  verifyPassword
};
