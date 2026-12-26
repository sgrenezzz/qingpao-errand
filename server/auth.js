'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');

let cachedSecret = null;

function secretFilePath() {
  return path.join(path.dirname(config.dbPath), '.admin-token-secret');
}

function loadSecret() {
  if (cachedSecret) return cachedSecret;

  if (config.tokenSecret) {
    cachedSecret = config.tokenSecret;
    return cachedSecret;
  }

  const file = secretFilePath();
  try {
    const existing = fs.readFileSync(file, 'utf8').trim();
    if (existing.length >= 32) {
      cachedSecret = existing;
      return cachedSecret;
    }
  } catch {
    // File does not exist yet.
  }

  fs.mkdirSync(path.dirname(file), { recursive: true });
  const generated = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(file, generated, { mode: 0o600 });
  cachedSecret = generated;
  return cachedSecret;
}

function safeEqual(left, right) {
  const a = crypto.createHash('sha256').update(String(left)).digest();
  const b = crypto.createHash('sha256').update(String(right)).digest();
  return crypto.timingSafeEqual(a, b);
}

function base64url(value) {
  return Buffer.from(value).toString('base64url');
}

// 后台令牌与小程序用户令牌使用不同 scope 派生密钥，互不通用。
function sign(payloadPart, scope = 'admin') {
  return crypto
    .createHmac('sha256', `${loadSecret()}:${scope}`)
    .update(payloadPart)
    .digest('base64url');
}

function issue(payload, scope) {
  const payloadPart = base64url(JSON.stringify(payload));
  return {
    token: `${payloadPart}.${sign(payloadPart, scope)}`,
    expiresAt: new Date(payload.exp).toISOString()
  };
}

function parse(token, scope) {
  if (typeof token !== 'string' || !token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadPart, signature] = parts;
  if (!safeEqual(signature, sign(payloadPart, scope))) return null;
  try {
    const payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
    if (!payload || !Number.isFinite(payload.exp) || payload.exp <= Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function createToken(username) {
  const now = Date.now();
  return issue({
    sub: username,
    scope: 'admin',
    iat: now,
    exp: now + config.tokenTtlMs
  }, 'admin');
}

function verifyToken(token) {
  const payload = parse(token, 'admin');
  if (!payload || payload.sub !== config.adminUsername) return null;
  return payload;
}

function createUserToken(user) {
  const now = Date.now();
  return issue({
    sub: user.userId,
    uid: user.id,
    phone: user.phone,
    role: user.role,
    scope: 'user',
    iat: now,
    exp: now + config.tokenTtlMs
  }, 'user');
}

function verifyUserToken(token) {
  const payload = parse(token, 'user');
  if (!payload || payload.scope !== 'user' || !Number.isInteger(payload.uid)) return null;
  return payload;
}

module.exports = {
  createToken,
  verifyToken,
  createUserToken,
  verifyUserToken,
  safeEqual
};
