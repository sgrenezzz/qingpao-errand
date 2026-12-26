'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');
const db = require('./db');
const auth = require('./auth');

const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_FAILURES = 8;
const loginFailures = new Map();

class HttpError extends Error {
  constructor(status, message, code = 'BAD_REQUEST') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function applyCommonHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Auth-Token');
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function fail(res, status, message, code = 'BAD_REQUEST') {
  sendJson(res, status, { error: { message, code } });
}

function redirect(res, location) {
  res.writeHead(302, { Location: location, 'Cache-Control': 'no-store' });
  res.end();
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;

    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > config.maxBodyBytes) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (tooLarge) {
        reject(new HttpError(413, '请求内容过大', 'PAYLOAD_TOO_LARGE'));
        return;
      }
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('not an object');
        }
        resolve(parsed);
      } catch {
        reject(new HttpError(400, '请求格式不正确', 'INVALID_JSON'));
      }
    });

    req.on('error', reject);
  });
}

function requiredText(value, label, { min = 1, max = 200 } = {}) {
  if (typeof value !== 'string') {
    throw new HttpError(400, `请填写${label}`, 'VALIDATION_ERROR');
  }
  const trimmed = value.trim();
  if (trimmed.length < min) {
    throw new HttpError(400, min > 1 ? `${label}至少需要 ${min} 个字符` : `请填写${label}`, 'VALIDATION_ERROR');
  }
  if (trimmed.length > max) {
    throw new HttpError(400, `${label}不能超过 ${max} 个字符`, 'VALIDATION_ERROR');
  }
  return trimmed;
}

function optionalText(value, label, max = 200) {
  if (value === undefined || value === null || value === '') return '';
  return requiredText(value, label, { min: 0, max });
}

function parsePhone(value, label = '手机号') {
  const phone = requiredText(value, label, { min: 11, max: 11 });
  if (!/^1[3-9]\d{9}$/.test(phone)) {
    throw new HttpError(400, '请填写正确的 11 位手机号', 'VALIDATION_ERROR');
  }
  return phone;
}

function parsePassword(value) {
  const password = typeof value === 'string' ? value : '';
  if (password.length < 6 || password.length > 32) {
    throw new HttpError(400, '密码需要 6 - 32 位', 'VALIDATION_ERROR');
  }
  return password;
}

function parseUserId(value) {
  const userId = requiredText(value, '用户标识', { min: 8, max: 80 });
  if (!/^[A-Za-z0-9_-]+$/.test(userId)) {
    throw new HttpError(400, '用户标识格式不正确', 'VALIDATION_ERROR');
  }
  return userId;
}

function parseId(value) {
  const id = Number.parseInt(value, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, '无效的编号', 'VALIDATION_ERROR');
  }
  return id;
}

// 地图选点坐标是可选项：手写地址的订单没有坐标。
function optionalCoord(value, label, min, max) {
  if (value === undefined || value === null || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    throw new HttpError(400, `${label}格式不正确`, 'VALIDATION_ERROR');
  }
  return Math.round(number * 1e6) / 1e6;
}

function canManagePrice(session) {
  if (!config.ownerPhones.length) return true;
  return config.ownerPhones.includes(session.phone);
}

function parseServiceBody(body) {
  const name = requiredText(body.name, '服务名称', { min: 1, max: 20 });
  const subtitle = requiredText(body.subtitle, '服务简介', { min: 1, max: 60 });
  const description = optionalText(body.description, '服务说明', 300);
  const price = Number(body.price);
  if (!Number.isFinite(price) || price < 0 || price > 9999) {
    throw new HttpError(400, '服务价格需要在 0 - 9999 元之间', 'VALIDATION_ERROR');
  }

  const icon = requiredText(body.icon, '服务图标', { min: 1, max: 2 });
  const color = body.color === undefined ? '#FF6B35' : String(body.color).trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) {
    throw new HttpError(400, '服务颜色格式不正确', 'VALIDATION_ERROR');
  }

  const badge = optionalText(body.badge, '服务标签', 8);
  const sortOrder = Number.parseInt(body.sortOrder, 10);
  if (body.sortOrder !== undefined && !Number.isFinite(sortOrder)) {
    throw new HttpError(400, '排序值必须是数字', 'VALIDATION_ERROR');
  }

  return {
    name,
    subtitle,
    description,
    price: Math.round(price * 100) / 100,
    icon,
    color,
    badge,
    active: body.active === undefined ? true : Boolean(body.active),
    sortOrder: Number.isFinite(sortOrder) ? sortOrder : 0
  };
}

function getClientIp(req) {
  return req.socket.remoteAddress || 'unknown';
}

function isLoginRateLimited(ip, scope = 'admin') {
  const entry = loginFailures.get(`${scope}:${ip}`);
  if (!entry) return false;
  if (entry.resetAt <= Date.now()) {
    loginFailures.delete(ip);
    return false;
  }
  return entry.count >= LOGIN_MAX_FAILURES;
}

function recordLoginFailure(ip, scope = 'admin') {
  const key = `${scope}:${ip}`;
  const now = Date.now();
  const entry = loginFailures.get(key);
  if (!entry || entry.resetAt <= now) {
    loginFailures.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return;
  }
  entry.count += 1;
}

function clearLoginFailures(ip, scope = 'admin') {
  loginFailures.delete(`${scope}:${ip}`);
}

// 令牌可能出现在多个位置：公网网关会用自己的值覆盖 Authorization，
// 所以按 X-Auth-Token、查询参数 token、Authorization 的顺序依次尝试。
function readAuthTokens(req, searchParams) {
  const tokens = [];
  const alternative = req.headers['x-auth-token'];
  if (typeof alternative === 'string' && alternative.trim()) {
    tokens.push(alternative.trim());
  }
  if (searchParams) {
    const queryToken = searchParams.get('token');
    if (queryToken) tokens.push(String(queryToken).trim());
  }
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    if (token) tokens.push(token);
  }
  return tokens;
}

function requireUser(req, res, searchParams) {
  const payload = readAuthTokens(req, searchParams)
    .map((token) => auth.verifyUserToken(token))
    .find(Boolean) || null;
  if (!payload) {
    fail(res, 401, '登录已过期，请重新登录', 'UNAUTHORIZED');
    return null;
  }
  return payload;
}

function requireAdmin(req, res, searchParams) {
  const payload = readAuthTokens(req, searchParams)
    .map((token) => auth.verifyToken(token))
    .find(Boolean) || null;
  if (!payload) {
    fail(res, 401, '登录已过期，请重新登录', 'UNAUTHORIZED');
    return null;
  }
  return payload;
}

function getUserOrder(orderId, userId) {
  const order = db.getOrderById(orderId);
  if (!order || order.userId !== userId) {
    throw new HttpError(404, '订单不存在', 'NOT_FOUND');
  }
  return order;
}

async function handleApi(req, res, pathname, searchParams) {
  if (pathname === '/api/health' && req.method === 'GET') {
    sendJson(res, 200, { status: 'ok', service: 'qingpao', time: new Date().toISOString() });
    return;
  }

  // 小程序用户注册 / 登录 / 资料，与后台管理员账号体系完全隔离。
  if (pathname === '/api/auth/register' && req.method === 'POST') {
    const ip = getClientIp(req);
    if (isLoginRateLimited(ip, 'user')) {
      throw new HttpError(429, '操作过于频繁，请稍后再试', 'TOO_MANY_ATTEMPTS');
    }
    const body = await readJson(req);
    const phone = parsePhone(body.phone);
    const password = parsePassword(body.password);
    const nickname = optionalText(body.nickname, '昵称', 20) || `用户${phone.slice(-4)}`;
    const user = db.createUser({ phone, password, nickname });
    clearLoginFailures(ip, 'user');
    const session = auth.createUserToken(user);
    sendJson(res, 201, {
      token: session.token,
      expiresAt: session.expiresAt,
      user: db.toPublicUser(user)
    });
    return;
  }

  if (pathname === '/api/auth/login' && req.method === 'POST') {
    const ip = getClientIp(req);
    if (isLoginRateLimited(ip, 'user')) {
      throw new HttpError(429, '登录尝试过于频繁，请稍后再试', 'TOO_MANY_ATTEMPTS');
    }
    const body = await readJson(req);
    const phone = parsePhone(body.phone);
    const password = parsePassword(body.password);
    const record = db.getUserByPhone(phone);
    if (!record || !db.verifyPassword(password, record.passwordHash)) {
      recordLoginFailure(ip, 'user');
      throw new HttpError(401, '手机号或密码不正确', 'INVALID_CREDENTIALS');
    }
    clearLoginFailures(ip, 'user');
    const session = auth.createUserToken(record);
    sendJson(res, 200, {
      token: session.token,
      expiresAt: session.expiresAt,
      user: db.toPublicUser(record)
    });
    return;
  }

  if (pathname === '/api/auth/profile' && req.method === 'GET') {
    const session = requireUser(req, res, searchParams);
    if (!session) return;
    const user = db.getUserById(session.uid);
    if (!user) {
      fail(res, 401, '账号不存在，请重新注册', 'UNAUTHORIZED');
      return;
    }
    sendJson(res, 200, { user: db.toPublicUser(user) });
    return;
  }

  if (pathname === '/api/services' && req.method === 'GET') {
    sendJson(res, 200, { services: db.listServices(false) });
    return;
  }

  // 小程序发布需求页里直接改服务起步价，登录用户可调用（可由 OWNER_PHONES 收紧）。
  const priceMatch = pathname.match(/^\/api\/services\/(\d+)\/price$/);
  if (priceMatch && req.method === 'PUT') {
    const session = requireUser(req, res, searchParams);
    if (!session) return;
    if (!canManagePrice(session)) {
      throw new HttpError(403, '当前账号没有调整价格的权限', 'FORBIDDEN');
    }

    const body = await readJson(req);
    const price = Number(body.price);
    if (!Number.isFinite(price) || price < 0 || price > 9999) {
      throw new HttpError(400, '服务价格需要在 0 - 9999 元之间', 'VALIDATION_ERROR');
    }

    const service = db.updateServicePrice(parseId(priceMatch[1]), Math.round(price * 100) / 100);
    if (!service) {
      throw new HttpError(404, '服务不存在', 'NOT_FOUND');
    }
    sendJson(res, 200, { service });
    return;
  }

  if (pathname === '/api/orders' && req.method === 'POST') {
    const body = await readJson(req);
    const userId = parseUserId(body.userId);
    const serviceId = parseId(body.serviceId);
    const service = db.getServiceById(serviceId);
    if (!service || !service.active) {
      throw new HttpError(400, '所选服务已下线，请刷新后重试', 'SERVICE_UNAVAILABLE');
    }

    const order = db.createOrder({
      userId,
      serviceId,
      serviceName: service.name,
      pickupAddress: requiredText(body.pickupAddress, '起点地址', { min: 2, max: 100 }),
      deliveryAddress: requiredText(body.deliveryAddress, '终点地址', { min: 2, max: 100 }),
      pickupLat: optionalCoord(body.pickupLat, '取件点纬度', -90, 90),
      pickupLng: optionalCoord(body.pickupLng, '取件点经度', -180, 180),
      deliveryLat: optionalCoord(body.deliveryLat, '送达点纬度', -90, 90),
      deliveryLng: optionalCoord(body.deliveryLng, '送达点经度', -180, 180),
      contactName: requiredText(body.contactName, '联系人', { min: 1, max: 20 }),
      contactPhone: parsePhone(body.contactPhone),
      expectedTime: requiredText(body.expectedTime, '期望时间', { min: 1, max: 40 }),
      description: requiredText(body.description, '需求说明', { min: 2, max: 300 }),
      note: optionalText(body.note, '备注', 200),
      amount: service.price
    });

    sendJson(res, 201, { order });
    return;
  }

  if (pathname === '/api/orders' && req.method === 'GET') {
    const userId = parseUserId(searchParams.get('userId'));
    sendJson(res, 200, { orders: db.listOrdersByUser(userId) });
    return;
  }

  const userOrderMatch = pathname.match(/^\/api\/orders\/(\d+)(\/cancel)?$/);
  if (userOrderMatch) {
    const orderId = parseId(userOrderMatch[1]);

    if (!userOrderMatch[2] && req.method === 'GET') {
      const userId = parseUserId(searchParams.get('userId'));
      const order = getUserOrder(orderId, userId);
      sendJson(res, 200, { order });
      return;
    }

    if (userOrderMatch[2] && req.method === 'POST') {
      const body = await readJson(req);
      const userId = parseUserId(body.userId);
      const order = getUserOrder(orderId, userId);
      if (!['pending', 'assigned'].includes(order.status)) {
        throw new HttpError(409, '当前订单状态不可取消', 'INVALID_TRANSITION');
      }
      const updated = db.transitionOrder(orderId, 'canceled');
      sendJson(res, 200, { order: updated });
      return;
    }
  }

  if (pathname === '/api/admin/login' && req.method === 'POST') {
    const ip = getClientIp(req);
    if (isLoginRateLimited(ip)) {
      throw new HttpError(429, '登录尝试过于频繁，请稍后再试', 'TOO_MANY_ATTEMPTS');
    }

    const body = await readJson(req);
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const usernameOk = auth.safeEqual(username, config.adminUsername);
    const passwordOk = auth.safeEqual(password, config.adminPassword);

    if (!usernameOk || !passwordOk) {
      recordLoginFailure(ip);
      throw new HttpError(401, '账号或密码不正确', 'INVALID_CREDENTIALS');
    }

    clearLoginFailures(ip);
    const session = auth.createToken(config.adminUsername);
    sendJson(res, 200, {
      token: session.token,
      expiresAt: session.expiresAt,
      username: config.adminUsername
    });
    return;
  }

  if (pathname.startsWith('/api/admin/')) {
    const admin = requireAdmin(req, res, searchParams);
    if (!admin) return;

    if (pathname === '/api/admin/stats' && req.method === 'GET') {
      sendJson(res, 200, { stats: db.getStats() });
      return;
    }

    if (pathname === '/api/admin/orders' && req.method === 'GET') {
      const status = searchParams.get('status') || '';
      const search = searchParams.get('search') || '';
      const limit = searchParams.get('limit') || 100;
      const orders = db.listAdminOrders({
        status: status === 'all' ? '' : status,
        search,
        limit
      });
      sendJson(res, 200, { orders });
      return;
    }

    if (pathname === '/api/admin/services' && req.method === 'GET') {
      sendJson(res, 200, { services: db.listServices(true) });
      return;
    }

    if (pathname === '/api/admin/services' && req.method === 'POST') {
      const body = await readJson(req);
      const service = db.createService(parseServiceBody(body));
      sendJson(res, 201, { service });
      return;
    }

    const adminOrderMatch = pathname.match(/^\/api\/admin\/orders\/(\d+)(?:\/(dispatch|status))?$/);
    if (adminOrderMatch) {
      const orderId = parseId(adminOrderMatch[1]);
      const action = adminOrderMatch[2];
      const order = db.getOrderById(orderId);
      if (!order) {
        throw new HttpError(404, '订单不存在', 'NOT_FOUND');
      }

      if (!action && req.method === 'GET') {
        sendJson(res, 200, { order });
        return;
      }

      if (action === 'dispatch' && req.method === 'POST') {
        const body = await readJson(req);
        const updated = db.dispatchOrder(orderId, {
          runnerName: requiredText(body.runnerName, '跑腿员姓名', { min: 1, max: 20 }),
          runnerPhone: parsePhone(body.runnerPhone, '跑腿员手机号'),
          adminNote: optionalText(body.adminNote, '内部备注', 200)
        });
        sendJson(res, 200, { order: updated });
        return;
      }

      if (action === 'status' && req.method === 'POST') {
        const body = await readJson(req);
        const nextStatus = requiredText(body.status, '订单状态', { min: 1, max: 20 });
        const updated = db.transitionOrder(orderId, nextStatus);
        sendJson(res, 200, { order: updated });
        return;
      }
    }

    const adminServiceMatch = pathname.match(/^\/api\/admin\/services\/(\d+)$/);
    if (adminServiceMatch && req.method === 'PUT') {
      const serviceId = parseId(adminServiceMatch[1]);
      const body = await readJson(req);
      const service = db.updateService(serviceId, parseServiceBody(body));
      if (!service) {
        throw new HttpError(404, '服务不存在', 'NOT_FOUND');
      }
      sendJson(res, 200, { service });
      return;
    }
  }

  throw new HttpError(404, '接口不存在', 'NOT_FOUND');
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8'
};

function serveAdmin(res, pathname, method) {
  if (method !== 'GET' && method !== 'HEAD') {
    fail(res, 405, '不支持的请求方法', 'METHOD_NOT_ALLOWED');
    return;
  }

  let relativePath = pathname.replace(/^\/admin\/?/, '');
  if (!relativePath || relativePath.endsWith('/')) {
    relativePath += 'index.html';
  }

  let filePath;
  try {
    filePath = path.resolve(config.adminRoot, decodeURIComponent(relativePath));
  } catch {
    fail(res, 400, '路径格式不正确', 'INVALID_PATH');
    return;
  }

  const rootPrefix = config.adminRoot + path.sep;
  if (!filePath.startsWith(rootPrefix)) {
    fail(res, 403, '禁止访问', 'FORBIDDEN');
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      if (error.code === 'ENOENT' || error.code === 'EISDIR') {
        fail(res, 404, '页面不存在', 'NOT_FOUND');
      } else {
        console.error('[static]', error);
        fail(res, 500, '页面加载失败', 'INTERNAL_ERROR');
      }
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const headers = {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Content-Length': content.length,
      'Cache-Control': 'no-cache'
    };
    if (ext === '.html') {
      headers['Content-Security-Policy'] = [
        "default-src 'self'",
        "img-src 'self' data:",
        "style-src 'self' 'unsafe-inline'",
        "script-src 'self'",
        "connect-src 'self'",
        "font-src 'self'",
        "base-uri 'none'",
        "form-action 'self'",
        "frame-ancestors 'none'"
      ].join('; ');
    }

    res.writeHead(200, headers);
    res.end(method === 'HEAD' ? undefined : content);
  });
}

const server = http.createServer(async (req, res) => {
  applyCommonHeaders(res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Content-Length': 0 });
    res.end();
    return;
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  } catch {
    fail(res, 400, '请求地址不正确', 'INVALID_URL');
    return;
  }

  const pathname = parsedUrl.pathname;

  try {
    if (pathname.startsWith('/api/')) {
      await handleApi(req, res, pathname, parsedUrl.searchParams);
      return;
    }

    if (pathname === '/' || pathname === '/admin') {
      redirect(res, '/admin/');
      return;
    }

    if (pathname === '/admin/' || pathname.startsWith('/admin/')) {
      serveAdmin(res, pathname, req.method);
      return;
    }

    sendJson(res, 404, { error: { message: '页面不存在', code: 'NOT_FOUND' } });
  } catch (error) {
    if (res.writableEnded) return;
    if (error instanceof HttpError || error instanceof db.DbError) {
      fail(res, error.status || 400, error.message, error.code);
      return;
    }
    console.error('[server]', error);
    fail(res, 500, '服务器开小差了，请稍后再试', 'INTERNAL_ERROR');
  }
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`端口 ${config.port} 已被占用，请设置 PORT 环境变量后重试。`);
  } else {
    console.error('[server]', error);
  }
  process.exit(1);
});

server.listen(config.port, config.host, () => {
  console.log('');
  console.log('  轻跑 · 同城跑腿服务已启动');
  console.log(`  管理后台：http://localhost:${config.port}/admin/`);
  console.log(`  接口地址：http://localhost:${config.port}/api/health`);
  if (!process.env.ADMIN_PASSWORD) {
    console.log('  提示：当前使用配置文件里的默认管理密码，正式部署前请设置 ADMIN_PASSWORD 环境变量。');
  }
  console.log('');
});

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => {
    db.close();
    process.exit(0);
  }, 5000).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
