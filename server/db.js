'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const config = require('./config');

const ORDER_STATUSES = ['pending', 'assigned', 'running', 'completed', 'canceled'];
const ACTIVE_STATUSES = new Set(['assigned', 'running']);
const ALLOWED_TRANSITIONS = {
  pending: ['canceled'],
  assigned: ['running', 'completed', 'canceled'],
  running: ['completed', 'canceled'],
  completed: [],
  canceled: []
};

class DbError extends Error {
  constructor(message, status = 400, code = 'BAD_REQUEST') {
    super(message);
    this.name = 'DbError';
    this.status = status;
    this.code = code;
  }
}

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
const db = new DatabaseSync(config.dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    nickname TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'user',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS services (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    subtitle TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    price REAL NOT NULL DEFAULT 0,
    icon TEXT NOT NULL DEFAULT '跑',
    color TEXT NOT NULL DEFAULT '#FF6B35',
    badge TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_no TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL,
    service_id INTEGER,
    service_name TEXT NOT NULL,
    pickup_address TEXT NOT NULL,
    delivery_address TEXT NOT NULL,
    contact_name TEXT NOT NULL,
    contact_phone TEXT NOT NULL,
    expected_time TEXT NOT NULL,
    description TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    amount REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending',
    runner_name TEXT NOT NULL DEFAULT '',
    runner_phone TEXT NOT NULL DEFAULT '',
    admin_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    dispatched_at TEXT,
    started_at TEXT,
    completed_at TEXT,
    canceled_at TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, created_at DESC);
`);

// 地图选点坐标是可选项。老库没有这几列，启动时按需补齐，避免手动迁移。
function ensureColumn(table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  if (columns.some((item) => item.name === column)) return;
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

ensureColumn('orders', 'pickup_lat', 'REAL');
ensureColumn('orders', 'pickup_lng', 'REAL');
ensureColumn('orders', 'delivery_lat', 'REAL');
ensureColumn('orders', 'delivery_lng', 'REAL');

const ORDER_SELECT = `
  SELECT o.*, s.icon AS service_icon, s.color AS service_color
  FROM orders o
  LEFT JOIN services s ON s.id = o.service_id
`;

function nowIso() {
  return new Date().toISOString();
}

function toNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function mapService(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    name: row.name,
    subtitle: row.subtitle,
    description: row.description,
    price: toNumber(row.price),
    icon: row.icon,
    color: row.color,
    badge: row.badge,
    active: Boolean(row.active),
    sortOrder: Number(row.sort_order),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapOrder(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    orderNo: row.order_no,
    userId: row.user_id,
    serviceId: row.service_id === null ? null : Number(row.service_id),
    serviceName: row.service_name,
    serviceIcon: row.service_icon || '跑',
    serviceColor: row.service_color || '#FF6B35',
    pickupAddress: row.pickup_address,
    deliveryAddress: row.delivery_address,
    pickupLat: row.pickup_lat === null || row.pickup_lat === undefined ? null : Number(row.pickup_lat),
    pickupLng: row.pickup_lng === null || row.pickup_lng === undefined ? null : Number(row.pickup_lng),
    deliveryLat: row.delivery_lat === null || row.delivery_lat === undefined ? null : Number(row.delivery_lat),
    deliveryLng: row.delivery_lng === null || row.delivery_lng === undefined ? null : Number(row.delivery_lng),
    contactName: row.contact_name,
    contactPhone: row.contact_phone,
    expectedTime: row.expected_time,
    description: row.description,
    note: row.note,
    amount: toNumber(row.amount),
    status: row.status,
    runnerName: row.runner_name,
    runnerPhone: row.runner_phone,
    adminNote: row.admin_note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    dispatchedAt: row.dispatched_at,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    canceledAt: row.canceled_at
  };
}

/* ---------- 用户账号 ---------- */

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (typeof stored !== 'string') return false;
  const pieces = stored.split(':');
  if (pieces.length !== 2 || !pieces[0] || !pieces[1]) return false;
  try {
    const actual = crypto.scryptSync(password, pieces[0], 32);
    const expected = Buffer.from(pieces[1], 'hex');
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function mapUser(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    userId: `qp_user_${row.id}`,
    phone: row.phone,
    nickname: row.nickname,
    role: row.role,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function toPublicUser(user) {
  if (!user) return null;
  const { passwordHash, ...publicUser } = user;
  return publicUser;
}

function getUserById(id) {
  return mapUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
}

function getUserByPhone(phone) {
  const row = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone);
  if (!row) return null;
  return Object.assign(mapUser(row), { passwordHash: row.password_hash });
}

function createUser({ phone, password, nickname }) {
  const stamp = nowIso();
  try {
    const result = db.prepare(`
      INSERT INTO users (phone, password_hash, nickname, role, created_at, updated_at)
      VALUES (?, ?, ?, 'user', ?, ?)
    `).run(phone, hashPassword(password), nickname, stamp, stamp);
    return getUserById(Number(result.lastInsertRowid));
  } catch (error) {
    if (String(error && error.message).includes('UNIQUE')) {
      throw new DbError('该手机号已注册，请直接登录', 409, 'PHONE_EXISTS');
    }
    throw error;
  }
}

function seedServicesIfEmpty() {
  const row = db.prepare('SELECT COUNT(*) AS count FROM services').get();
  if (Number(row.count) > 0) return;

  const services = [
    {
      name: '帮我取',
      subtitle: '快递、包裹、文件，帮你取到手',
      description: '快递柜、驿站、商家取件，也可代取外卖。告诉我取件码和地址，剩下的交给我。',
      price: 5,
      icon: '取',
      color: '#FF7A45',
      badge: '热门',
      sortOrder: 10
    },
    {
      name: '帮我送',
      subtitle: '急件文件、钥匙、礼物，安全送达',
      description: '文件、钥匙、礼物、日用品同城急送，专人直送更安心。',
      price: 6,
      icon: '送',
      color: '#4A90E2',
      badge: '急件',
      sortOrder: 20
    },
    {
      name: '帮我买',
      subtitle: '超市、药店、咖啡，按需代买',
      description: '超市、便利店、药店、咖啡奶茶代买，垫付费用按小票结算。',
      price: 8,
      icon: '买',
      color: '#22B573',
      badge: '',
      sortOrder: 30
    },
    {
      name: '代排队',
      subtitle: '餐厅、办事、网红店，省下等待时间',
      description: '餐厅取号、办事大厅、热门门店排队，把等待的时间还给你。',
      price: 10,
      icon: '排',
      color: '#8B5CF6',
      badge: '省心',
      sortOrder: 40
    },
    {
      name: '打印代办',
      subtitle: '打印、复印、盖章，琐事有人跑',
      description: '打印、复印、扫描、盖章、送件，临时琐事快速处理。',
      price: 4,
      icon: '文',
      color: '#F5A623',
      badge: '',
      sortOrder: 50
    },
    {
      name: '其他跑腿',
      subtitle: '有任何需求，都可以告诉我们',
      description: '没找到合适的服务？直接把需求告诉我们，客服会为你安排。',
      price: 6,
      icon: '定',
      color: '#607D8B',
      badge: '定制',
      sortOrder: 60
    }
  ];

  const insert = db.prepare(`
    INSERT INTO services
      (name, subtitle, description, price, icon, color, badge, active, sort_order, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
  `);
  const stamp = nowIso();

  db.exec('BEGIN');
  try {
    for (const service of services) {
      insert.run(
        service.name,
        service.subtitle,
        service.description,
        service.price,
        service.icon,
        service.color,
        service.badge,
        service.sortOrder,
        stamp,
        stamp
      );
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function listServices(includeInactive = false) {
  const sql = includeInactive
    ? 'SELECT * FROM services ORDER BY sort_order ASC, id ASC'
    : 'SELECT * FROM services WHERE active = 1 ORDER BY sort_order ASC, id ASC';
  return db.prepare(sql).all().map(mapService);
}

function getServiceById(id) {
  return mapService(db.prepare('SELECT * FROM services WHERE id = ?').get(id));
}

function createService(service) {
  const stamp = nowIso();
  const result = db.prepare(`
    INSERT INTO services
      (name, subtitle, description, price, icon, color, badge, active, sort_order, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    service.name,
    service.subtitle,
    service.description,
    service.price,
    service.icon,
    service.color,
    service.badge,
    service.active ? 1 : 0,
    service.sortOrder,
    stamp,
    stamp
  );
  return getServiceById(Number(result.lastInsertRowid));
}

function updateService(id, service) {
  const exists = db.prepare('SELECT id FROM services WHERE id = ?').get(id);
  if (!exists) return null;

  db.prepare(`
    UPDATE services SET
      name = ?, subtitle = ?, description = ?, price = ?, icon = ?, color = ?,
      badge = ?, active = ?, sort_order = ?, updated_at = ?
    WHERE id = ?
  `).run(
    service.name,
    service.subtitle,
    service.description,
    service.price,
    service.icon,
    service.color,
    service.badge,
    service.active ? 1 : 0,
    service.sortOrder,
    nowIso(),
    id
  );
  return getServiceById(id);
}

function updateServicePrice(id, price) {
  const exists = db.prepare('SELECT id FROM services WHERE id = ?').get(id);
  if (!exists) return null;
  db.prepare('UPDATE services SET price = ?, updated_at = ? WHERE id = ?')
    .run(price, nowIso(), id);
  return getServiceById(id);
}

function createOrder(data) {
  let orderNo;
  const exists = db.prepare('SELECT 1 FROM orders WHERE order_no = ?');
  const date = new Date();
  const compactDate = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')
  ].join('');

  for (let attempt = 0; attempt < 30; attempt += 1) {
    const candidate = `QP${compactDate}-${crypto.randomInt(100000, 1000000)}`;
    if (!exists.get(candidate)) {
      orderNo = candidate;
      break;
    }
  }

  if (!orderNo) {
    throw new DbError('订单号生成失败，请稍后重试', 500, 'ORDER_NO_FAILED');
  }

  const stamp = nowIso();
  const result = db.prepare(`
    INSERT INTO orders (
      order_no, user_id, service_id, service_name, pickup_address, delivery_address,
      pickup_lat, pickup_lng, delivery_lat, delivery_lng,
      contact_name, contact_phone, expected_time, description, note, amount, status,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
  `).run(
    orderNo,
    data.userId,
    data.serviceId,
    data.serviceName,
    data.pickupAddress,
    data.deliveryAddress,
    data.pickupLat === undefined ? null : data.pickupLat,
    data.pickupLng === undefined ? null : data.pickupLng,
    data.deliveryLat === undefined ? null : data.deliveryLat,
    data.deliveryLng === undefined ? null : data.deliveryLng,
    data.contactName,
    data.contactPhone,
    data.expectedTime,
    data.description,
    data.note,
    data.amount,
    stamp,
    stamp
  );

  return getOrderById(Number(result.lastInsertRowid));
}

function getOrderById(id) {
  return mapOrder(db.prepare(`${ORDER_SELECT} WHERE o.id = ?`).get(id));
}

function listOrdersByUser(userId) {
  return db
    .prepare(`${ORDER_SELECT} WHERE o.user_id = ? ORDER BY o.created_at DESC LIMIT 100`)
    .all(userId)
    .map(mapOrder);
}

function listAdminOrders({ status = '', search = '', limit = 100 } = {}) {
  const where = [];
  const params = [];

  if (status) {
    if (!ORDER_STATUSES.includes(status)) {
      throw new DbError('未知的订单状态', 400, 'INVALID_STATUS');
    }
    where.push('o.status = ?');
    params.push(status);
  }

  const keyword = String(search || '').trim();
  if (keyword) {
    const pattern = `%${keyword}%`;
    where.push(`(
      o.order_no LIKE ? OR o.contact_name LIKE ? OR o.contact_phone LIKE ? OR
      o.service_name LIKE ? OR o.pickup_address LIKE ? OR o.delivery_address LIKE ?
    )`);
    params.push(pattern, pattern, pattern, pattern, pattern, pattern);
  }

  const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 100, 1), 200);
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const sql = `
    ${ORDER_SELECT}
    ${whereSql}
    ORDER BY
      CASE o.status
        WHEN 'pending' THEN 0
        WHEN 'assigned' THEN 1
        WHEN 'running' THEN 2
        WHEN 'completed' THEN 3
        ELSE 4
      END,
      o.created_at DESC
    LIMIT ?
  `;

  return db.prepare(sql).all(...params, safeLimit).map(mapOrder);
}

function dispatchOrder(id, { runnerName, runnerPhone, adminNote }) {
  const order = getOrderById(id);
  if (!order) return null;

  if (!['pending', 'assigned'].includes(order.status)) {
    throw new DbError('当前订单状态无法派单', 409, 'INVALID_TRANSITION');
  }

  const stamp = nowIso();
  db.prepare(`
    UPDATE orders SET
      status = 'assigned',
      runner_name = ?,
      runner_phone = ?,
      admin_note = ?,
      dispatched_at = COALESCE(dispatched_at, ?),
      updated_at = ?
    WHERE id = ?
  `).run(runnerName, runnerPhone, adminNote, stamp, stamp, id);

  return getOrderById(id);
}

function transitionOrder(id, nextStatus) {
  const order = getOrderById(id);
  if (!order) return null;

  if (!ORDER_STATUSES.includes(nextStatus)) {
    throw new DbError('未知的订单状态', 400, 'INVALID_STATUS');
  }

  if (!ALLOWED_TRANSITIONS[order.status].includes(nextStatus)) {
    throw new DbError(`订单不能从「${order.status}」变更为「${nextStatus}」`, 409, 'INVALID_TRANSITION');
  }

  const stamp = nowIso();
  const updates = ['status = ?', 'updated_at = ?'];
  const params = [nextStatus, stamp];

  if (nextStatus === 'running') {
    updates.push('started_at = COALESCE(started_at, ?)');
    params.push(stamp);
  }
  if (nextStatus === 'completed') {
    // A direct assigned -> completed transition still records a start time,
    // so every completed order has a consistent timeline.
    updates.push('started_at = COALESCE(started_at, ?)');
    params.push(stamp);
    updates.push('completed_at = ?');
    params.push(stamp);
  }
  if (nextStatus === 'canceled') {
    updates.push('canceled_at = ?');
    params.push(stamp);
  }

  params.push(id);
  db.prepare(`UPDATE orders SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  return getOrderById(id);
}

function getStats() {
  const statusRows = db.prepare('SELECT status, COUNT(*) AS count FROM orders GROUP BY status').all();
  const counts = Object.fromEntries(ORDER_STATUSES.map((status) => [status, 0]));
  for (const row of statusRows) {
    if (Object.hasOwn(counts, row.status)) {
      counts[row.status] = Number(row.count);
    }
  }

  const today = db
    .prepare("SELECT COUNT(*) AS count FROM orders WHERE date(created_at, 'localtime') = date('now', 'localtime')")
    .get();
  const todayCompleted = db
    .prepare("SELECT COUNT(*) AS count FROM orders WHERE status = 'completed' AND date(completed_at, 'localtime') = date('now', 'localtime')")
    .get();
  const serviceCounts = db
    .prepare('SELECT COUNT(*) AS total, SUM(active) AS active FROM services')
    .get();

  return {
    orders: {
      ...counts,
      active: counts.assigned + counts.running,
      today: Number(today.count),
      todayCompleted: Number(todayCompleted.count)
    },
    services: {
      total: Number(serviceCounts.total || 0),
      active: Number(serviceCounts.active || 0)
    }
  };
}

function close() {
  try {
    db.close();
  } catch {
    // Already closed.
  }
}

seedServicesIfEmpty();

module.exports = {
  ORDER_STATUSES,
  ACTIVE_STATUSES,
  DbError,
  hashPassword,
  verifyPassword,
  toPublicUser,
  getUserById,
  getUserByPhone,
  createUser,
  listServices,
  getServiceById,
  createService,
  updateService,
  updateServicePrice,
  createOrder,
  getOrderById,
  listOrdersByUser,
  listAdminOrders,
  dispatchOrder,
  transitionOrder,
  getStats,
  close
};
