const crypto = require('node:crypto');
const { getDb, hashPassword, verifyPassword } = require('./db');

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error('JWT_SECRET is required. Set it in the environment before starting the server.');
}

function base64UrlEncode(str) {
  return Buffer.from(str)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(str) {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  return Buffer.from(str, 'base64').toString('utf8');
}

function createToken(payload) {
  const header = JSON.stringify({ alg: 'HS256', typ: 'JWT' });
  const encodedHeader = base64UrlEncode(header);
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${encodedHeader}.${encodedPayload}.${signature}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [encodedHeader, encodedPayload, signature] = parts;
  const expectedSig = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  if (signature !== expectedSig) return null;

  try {
    const payload = JSON.parse(base64UrlDecode(encodedPayload));
    if (payload.exp && payload.exp < Date.now()) return null;
    return payload;
  } catch (_) {
    return null;
  }
}

function loginUser(username, password) {
  const db = getDb();
  if (!username || !password) {
    return { success: false, message: 'Username and password are required' };
  }

  const user = db.prepare('SELECT * FROM users WHERE username = ? OR email = ?').get(username, username);
  if (!user) {
    return { success: false, message: 'Invalid credentials. User not found.' };
  }

  const valid = verifyPassword(password, user.password_hash);
  if (!valid) {
    return { success: false, message: 'Invalid credentials. Password mismatch.' };
  }

  const token = createToken({
    id: user.id,
    username: user.username,
    role: user.role,
    name: user.name,
    exp: Date.now() + 7 * 24 * 3600 * 1000 // 7 days
  });

  const safeUser = sanitizeUser(user);
  return { success: true, token, user: safeUser };
}

function registerUser(data) {
  const db = getDb();
  const { username, password, role, name, email, phone, organization_name = '', address } = data;

  if (!username || !username.trim()) return { success: false, message: 'Username is required' };
  if (!password || password.length < 6) return { success: false, message: 'Password must be at least 6 characters' };
  if (role === 'admin') {
    return { success: false, message: 'Administrator accounts cannot be created through public registration. Contact a system administrator.' };
  }
  if (!role || !['donor', 'ngo', 'volunteer'].includes(role)) {
    return { success: false, message: 'Valid role is required (donor, ngo, volunteer)' };
  }
  if (!name || !name.trim()) return { success: false, message: 'Name is required' };
  if (!email || !email.includes('@')) return { success: false, message: 'Valid email is required' };
  if (!phone || !phone.trim()) return { success: false, message: 'Phone number is required' };
  if (!address || !address.trim()) return { success: false, message: 'Address is required' };

  // Check unique username
  const existing = db.prepare('SELECT id FROM users WHERE username = ? OR email = ?').get(username, email);
  if (existing) {
    return { success: false, message: 'Username or email is already registered' };
  }

  const now = new Date().toISOString();
  const passHash = hashPassword(password);

  const res = db.prepare(`
    INSERT INTO users (username, password_hash, role, name, email, phone, organization_name, address, city, latitude, longitude, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(username.trim(), passHash, role, name.trim(), email.trim(), phone.trim(), organization_name.trim(), address.trim(), (data.city || 'Central District').trim(), 12.9716, 77.5946, now, now);

  const newUserId = res.lastInsertRowid;

  // If registering as NGO, insert default NGO requirements
  if (role === 'ngo') {
    db.prepare(`
      INSERT INTO ngo_requirements (ngo_id, preferred_food_types, min_quantity, max_quantity, max_distance_km, urgency_preference, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(newUserId, data.preferred_food_types || 'Cooked Meals,Fresh Produce', data.min_quantity || 5, data.max_quantity || 150, 20, 'all', now);
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(newUserId);
  const token = createToken({
    id: user.id,
    username: user.username,
    role: user.role,
    name: user.name,
    exp: Date.now() + 7 * 24 * 3600 * 1000
  });

  return { success: true, token, user: sanitizeUser(user) };
}

function getProfile(userId) {
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) return null;

  const result = sanitizeUser(user);
  if (user.role === 'ngo') {
    const reqs = db.prepare('SELECT * FROM ngo_requirements WHERE ngo_id = ?').get(userId);
    result.ngo_requirements = reqs || null;
  }
  return result;
}

function updateProfile(userId, data) {
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) return { success: false, message: 'User not found' };

  const { name, phone, organization_name, address } = data;
  if (name !== undefined && !name.trim()) return { success: false, message: 'Name cannot be empty' };
  if (phone !== undefined && !phone.trim()) return { success: false, message: 'Phone cannot be empty' };
  if (address !== undefined && !address.trim()) return { success: false, message: 'Address cannot be empty' };

  db.prepare(`
    UPDATE users SET
      name = COALESCE(?, name),
      phone = COALESCE(?, phone),
      organization_name = COALESCE(?, organization_name),
      address = COALESCE(?, address)
    WHERE id = ?
  `).run(name || null, phone || null, organization_name !== undefined ? organization_name : null, address || null, userId);

  // If NGO requirements provided
  if (user.role === 'ngo' && (data.preferred_food_types || data.min_quantity !== undefined || data.max_quantity !== undefined || data.max_distance_km !== undefined)) {
    const existing = db.prepare('SELECT id FROM ngo_requirements WHERE ngo_id = ?').get(userId);
    const now = new Date().toISOString();
    if (existing) {
      db.prepare(`
        UPDATE ngo_requirements SET
          preferred_food_types = COALESCE(?, preferred_food_types),
          min_quantity = COALESCE(?, min_quantity),
          max_quantity = COALESCE(?, max_quantity),
          max_distance_km = COALESCE(?, max_distance_km),
          updated_at = ?
        WHERE ngo_id = ?
      `).run(
        data.preferred_food_types || null,
        data.min_quantity !== undefined ? Number(data.min_quantity) : null,
        data.max_quantity !== undefined ? Number(data.max_quantity) : null,
        data.max_distance_km !== undefined ? Number(data.max_distance_km) : null,
        now,
        userId
      );
    } else {
      db.prepare(`
        INSERT INTO ngo_requirements (ngo_id, preferred_food_types, min_quantity, max_quantity, max_distance_km, urgency_preference, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(userId, data.preferred_food_types || 'Cooked Meals', Number(data.min_quantity) || 5, Number(data.max_quantity) || 150, Number(data.max_distance_km) || 20, 'all', now);
    }
  }

  const updated = getProfile(userId);
  return { success: true, user: updated };
}

function switchSeedRole(role) {
  const db = getDb();
  const seedEmails = {
    donor: 'donor@foodlink.org',
    ngo: 'ngo@foodlink.org',
    volunteer: 'volunteer@foodlink.org',
    admin: 'admin@foodlink.org'
  };

  const email = seedEmails[role];
  if (!email) return { success: false, message: 'Invalid role' };

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user) return { success: false, message: `Seed account for ${role} not found` };

  const token = createToken({
    id: user.id,
    username: user.username,
    role: user.role,
    name: user.name,
    exp: Date.now() + 7 * 24 * 3600 * 1000
  });

  return { success: true, token, user: getProfile(user.id) };
}

function sanitizeUser(user) {
  if (!user) return null;
  const { password_hash, ...safe } = user;
  return safe;
}

// Middleware
function authMiddleware(req, res, next) {
  let token = null;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.substring(7);
  } else if (req.cookies && req.cookies.token) {
    token = req.cookies.token;
  }

  if (!token) {
    req.user = null;
    return next();
  }

  const payload = verifyToken(token);
  req.user = payload;
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Authentication required. Please sign in.' });
  }
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Forbidden. Action requires role: ${roles.join(' or ')}. Your role is: ${req.user.role}`
      });
    }
    next();
  };
}

module.exports = {
  createToken,
  verifyToken,
  loginUser,
  registerUser,
  getProfile,
  updateProfile,
  switchSeedRole,
  authMiddleware,
  requireAuth,
  requireRole
};
