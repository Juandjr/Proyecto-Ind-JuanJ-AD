const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const db = require('../db');
const logger = require('../logger');

const JWT_SECRET = process.env.JWT_SECRET || 'change_this_secret';
const JWT_EXPIRES = process.env.JWT_EXPIRES || '7d';
const GOOGLE_CLIENT_ID = process.env.SESSION_CLIENT_ID;

async function hashPassword(password) {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(password, salt);
}

async function comparePassword(password, hash) {
  return bcrypt.compare(password, hash);
}

function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES });
}

function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

async function registerLocal({ username, email, password }) {
  const pool = db.getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [existing] = await conn.query('SELECT username, email FROM users WHERE username = ? OR email = ? LIMIT 1', [username, email]);
    if (existing.length > 0) {
      const user = existing[0];
      if (user.email === email) throw new Error('Email already exists');
      if (user.username === username) throw new Error('Username already exists');
      throw new Error('Username or email already exists');
    }
    const passwordHash = await hashPassword(password);
    const [res] = await conn.query('INSERT INTO users (username, email, passwordHash, oauthProvider) VALUES (?, ?, ?, ?)', [username, email, passwordHash, 'local']);
    await conn.commit();
    const user = { id: res.insertId, username, email };
    logger.info('User registered', { username, email });
    return user;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function loginLocal({ username, password }) {
  const pool = db.getPool();
  const [rows] = await pool.query('SELECT * FROM users WHERE username = ? LIMIT 1', [username]);
  if (rows.length === 0) throw new Error('Invalid credentials');
  const user = rows[0];
  if (!user.passwordHash) throw new Error('Local login not configured for this user');
  const ok = await comparePassword(password, user.passwordHash);
  if (!ok) throw new Error('Invalid credentials');
  const token = signToken({ sub: user.id, username: user.username });
  return { user, token };
}

async function loginOrRegisterGoogle(idToken) {
  if (!GOOGLE_CLIENT_ID) throw new Error('Google client id not configured');
  const client = new OAuth2Client(GOOGLE_CLIENT_ID);
  const ticket = await client.verifyIdToken({ idToken, audience: GOOGLE_CLIENT_ID });
  const payload = ticket.getPayload();
  const email = payload.email;
  const usernameBase = email ? String(email).split('@')[0].trim() : '';
  const normalizedUsername = usernameBase || email;

  const pool = db.getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [userByEmail] = await conn.query('SELECT * FROM users WHERE email = ? LIMIT 1', [email]);
    let user;
    if (userByEmail.length > 0) {
      user = userByEmail[0];
    } else {
      const [duplicate] = await conn.query('SELECT username FROM users WHERE username = ? LIMIT 1', [normalizedUsername]);
      let usernameToSave = normalizedUsername;
      if (duplicate.length > 0) {
        usernameToSave = `${normalizedUsername}_${Date.now()}`;
      }
      const [res] = await conn.query('INSERT INTO users (username, email, oauthProvider) VALUES (?, ?, ?)', [usernameToSave, email, 'google']);
      user = { id: res.insertId, username: usernameToSave, email };
    }
    await conn.commit();
    const token = signToken({ sub: user.id, username: user.username });
    return { user, token };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = {
  hashPassword,
  comparePassword,
  signToken,
  verifyToken,
  registerLocal,
  loginLocal,
  loginOrRegisterGoogle
};
