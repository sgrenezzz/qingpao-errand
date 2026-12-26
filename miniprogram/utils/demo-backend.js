'use strict';

// 预览 / 试用演示数据层。
// config.js 的 DATA_SOURCE 为 'demo' 时，utils/request.js 会把接口调用路由到这里，
// 完全不发起网络请求。服务、账号、订单都保存在小程序本地（wx.setStorageSync），
// 接入正式后端后把 DATA_SOURCE 改为 'remote'，本文件即被完全绕过。

const STORAGE_KEY = 'qingpao_demo_orders';
const SERVICES_KEY = 'qingpao_demo_services';
const USERS_KEY = 'qingpao_demo_users';
const STAMP = '2026-01-01T00:00:00.000Z';

const SERVICES = [
  {
    id: 1,
    name: '帮我取',
    subtitle: '快递、包裹、文件，帮你取到手',
    description: '快递柜、驿站、商家取件，也可代取外卖。告诉我取件码和地址，剩下的交给我。',
    price: 5,
    icon: '取',
    color: '#FF7A45',
    badge: '热门',
    active: true,
    sortOrder: 10,
    createdAt: STAMP,
    updatedAt: STAMP
  },
  {
    id: 2,
    name: '帮我送',
    subtitle: '急件文件、钥匙、礼物，安全送达',
    description: '文件、钥匙、礼物、日用品同城急送，专人直送更安心。',
    price: 6,
    icon: '送',
    color: '#4A90E2',
    badge: '急件',
    active: true,
    sortOrder: 20,
    createdAt: STAMP,
    updatedAt: STAMP
  },
  {
    id: 3,
    name: '帮我买',
    subtitle: '超市、药店、咖啡，按需代买',
    description: '超市、便利店、药店、咖啡奶茶代买，垫付费用按小票结算。',
    price: 8,
    icon: '买',
    color: '#22B573',
    badge: '',
    active: true,
    sortOrder: 30,
    createdAt: STAMP,
    updatedAt: STAMP
  },
  {
    id: 4,
    name: '代排队',
    subtitle: '餐厅、办事、网红店，省下等待时间',
    description: '餐厅取号、办事大厅、热门门店排队，把等待的时间还给你。',
    price: 10,
    icon: '排',
    color: '#8B5CF6',
    badge: '省心',
    active: true,
    sortOrder: 40,
    createdAt: STAMP,
    updatedAt: STAMP
  },
  {
    id: 5,
    name: '打印代办',
    subtitle: '打印、复印、盖章，琐事有人跑',
    description: '打印、复印、扫描、盖章、送件，临时琐事快速处理。',
    price: 4,
    icon: '文',
    color: '#F5A623',
    badge: '',
    active: true,
    sortOrder: 50,
    createdAt: STAMP,
    updatedAt: STAMP
  },
  {
    id: 6,
    name: '其他跑腿',
    subtitle: '有任何需求，都可以告诉我们',
    description: '没找到合适的服务？直接把需求告诉我们，客服会为你安排。',
    price: 6,
    icon: '定',
    color: '#607D8B',
    badge: '定制',
    active: true,
    sortOrder: 60,
    createdAt: STAMP,
    updatedAt: STAMP
  }
];

class DemoError extends Error {}

function nowIso() {
  return new Date().toISOString();
}

function readStored(key, fallback) {
  try {
    const value = wx.getStorageSync(key);
    return value === undefined || value === null || value === '' ? fallback : value;
  } catch (error) {
    return fallback;
  }
}

function writeStored(key, value) {
  try {
    wx.setStorageSync(key, value);
    return true;
  } catch (error) {
    return false;
  }
}

/* ---------- 可调整的服务价格 ---------- */

function getServices() {
  let services = readStored(SERVICES_KEY, null);
  if (!Array.isArray(services) || services.length === 0) {
    services = SERVICES.map((service) => Object.assign({}, service));
    writeStored(SERVICES_KEY, services);
  }
  return services;
}

function publicServices() {
  return getServices()
    .filter((service) => service.active)
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((service) => Object.assign({}, service));
}

/* ---------- 演示账号 ---------- */

function demoHash(value) {
  let hash = 5381;
  const text = String(value);
  for (let index = 0; index < text.length; index += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(index)) >>> 0;
  }
  return `d_${hash.toString(36)}`;
}

function getUsers() {
  const users = readStored(USERS_KEY, []);
  return Array.isArray(users) ? users : [];
}

function publicUser(user) {
  return {
    id: user.id,
    userId: user.userId,
    phone: user.phone,
    nickname: user.nickname,
    role: user.role || 'user',
    createdAt: user.createdAt
  };
}

function makeToken(user) {
  return `demo.${user.userId}.${demoHash(user.phone + user.id)}`;
}

function findUserByToken(token) {
  if (typeof token !== 'string') return null;
  return getUsers().find((user) => makeToken(user) === token) || null;
}

function parsePassword(value) {
  const password = typeof value === 'string' ? value : '';
  if (password.length < 6 || password.length > 32) {
    throw new DemoError('密码需要 6 - 32 位');
  }
  return password;
}

/* ---------- 演示订单 ---------- */

function readOrders() {
  const orders = readStored(STORAGE_KEY, []);
  return Array.isArray(orders) ? orders : [];
}

function writeOrders(orders) {
  return writeStored(STORAGE_KEY, orders);
}

function requiredText(value, label, min, max) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text.length < min) {
    throw new DemoError(min > 1 ? `${label}至少需要 ${min} 个字符` : `请填写${label}`);
  }
  if (text.length > max) {
    throw new DemoError(`${label}不能超过 ${max} 个字符`);
  }
  return text;
}

function optionalText(value, label, max) {
  if (value === undefined || value === null || value === '') return '';
  return requiredText(value, label, 0, max);
}

function parsePhone(value) {
  const phone = requiredText(value, '手机号', 11, 11);
  if (!/^1[3-9]\d{9}$/.test(phone)) {
    throw new DemoError('请填写正确的 11 位手机号');
  }
  return phone;
}

function parseUserId(value) {
  const userId = requiredText(value, '用户标识', 8, 80);
  if (!/^[A-Za-z0-9_-]+$/.test(userId)) {
    throw new DemoError('用户标识格式不正确');
  }
  return userId;
}

// 地图选点坐标是可选项：用户手动填写地址时没有坐标。
function optionalCoord(value, label, min, max) {
  if (value === undefined || value === null || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    throw new DemoError(`${label}格式不正确`);
  }
  return Math.round(number * 1e6) / 1e6;
}

function parseQuery(search) {
  const params = {};
  if (!search) return params;
  for (const pair of search.split('&')) {
    if (!pair) continue;
    const pieces = pair.split('=');
    try {
      params[decodeURIComponent(pieces[0])] = decodeURIComponent(pieces.slice(1).join('='));
    } catch (error) {
      // 忽略无法解码的参数
    }
  }
  return params;
}

function makeOrderNo() {
  const date = new Date();
  const compact = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')
  ].join('');
  const random = String(Math.floor(100000 + Math.random() * 900000));
  return `QP${compact}-${random}`;
}

function buildOrder(payload, service, id) {
  const stamp = nowIso();
  return {
    id,
    orderNo: makeOrderNo(),
    userId: payload.userId,
    serviceId: service.id,
    serviceName: service.name,
    serviceIcon: service.icon,
    serviceColor: service.color,
    pickupAddress: payload.pickupAddress,
    deliveryAddress: payload.deliveryAddress,
    pickupLat: payload.pickupLat === undefined ? null : payload.pickupLat,
    pickupLng: payload.pickupLng === undefined ? null : payload.pickupLng,
    deliveryLat: payload.deliveryLat === undefined ? null : payload.deliveryLat,
    deliveryLng: payload.deliveryLng === undefined ? null : payload.deliveryLng,
    contactName: payload.contactName,
    contactPhone: payload.contactPhone,
    expectedTime: payload.expectedTime,
    description: payload.description,
    note: payload.note,
    amount: service.price,
    status: 'pending',
    runnerName: '',
    runnerPhone: '',
    adminNote: '',
    createdAt: stamp,
    updatedAt: stamp,
    dispatchedAt: null,
    startedAt: null,
    completedAt: null,
    canceledAt: null
  };
}

function findOrder(orders, id, userId) {
  const order = orders.find((item) => Number(item.id) === id);
  if (!order || order.userId !== userId) {
    throw new DemoError('订单不存在');
  }
  return order;
}

function handle(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const data = options.data || {};
  const parts = String(path).split('?');
  const pathname = parts[0];
  const params = parseQuery(parts.slice(1).join('?'));

  if (pathname === '/api/health' && method === 'GET') {
    return { status: 'ok', service: 'qingpao-demo', time: nowIso() };
  }

  if (pathname === '/api/auth/register' && method === 'POST') {
    const phone = parsePhone(data.phone);
    const password = parsePassword(data.password);
    const nickname = optionalText(data.nickname, '昵称', 20) || `用户${phone.slice(-4)}`;
    const users = getUsers();
    if (users.some((user) => user.phone === phone)) {
      throw new DemoError('该手机号已注册，请直接登录');
    }
    const user = {
      id: users.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1,
      userId: '',
      phone,
      passwordHash: demoHash(password),
      nickname,
      role: 'user',
      createdAt: nowIso()
    };
    user.userId = `qp_user_${user.id}`;
    users.push(user);
    if (!writeStored(USERS_KEY, users)) {
      throw new DemoError('本地存储写入失败，请检查存储空间');
    }
    return {
      token: makeToken(user),
      expiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString(),
      user: publicUser(user)
    };
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const phone = parsePhone(data.phone);
    const password = parsePassword(data.password);
    const user = getUsers().find((item) => item.phone === phone);
    if (!user || user.passwordHash !== demoHash(password)) {
      throw new DemoError('手机号或密码不正确');
    }
    return {
      token: makeToken(user),
      expiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString(),
      user: publicUser(user)
    };
  }

  if (pathname === '/api/auth/profile' && method === 'GET') {
    const token = data.token || params.token || '';
    const user = findUserByToken(token);
    if (!user) {
      throw new DemoError('登录已过期，请重新登录');
    }
    return { user: publicUser(user) };
  }

  if (pathname === '/api/services' && method === 'GET') {
    return { services: publicServices() };
  }

  if (pathname === '/api/demo/services' && method === 'GET') {
    const services = getServices()
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((service) => Object.assign({}, service));
    return { services };
  }

  const priceMatch = pathname.match(/^\/api\/(?:demo\/)?services\/(\d+)\/price$/);
  if (priceMatch && method === 'PUT') {
    const id = Number.parseInt(priceMatch[1], 10);
    const price = Number(data.price);
    if (!Number.isFinite(price) || price < 0 || price > 9999) {
      throw new DemoError('价格需要在 0 - 9999 元之间');
    }
    const services = getServices();
    const service = services.find((item) => item.id === id);
    if (!service) {
      throw new DemoError('服务不存在');
    }
    service.price = Math.round(price * 100) / 100;
    service.updatedAt = nowIso();
    if (!writeStored(SERVICES_KEY, services)) {
      throw new DemoError('保存失败，请检查存储空间');
    }
    return { service: Object.assign({}, service) };
  }

  if (pathname === '/api/orders' && method === 'GET') {
    const userId = parseUserId(params.userId);
    const orders = readOrders()
      .filter((order) => order.userId === userId)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .map((order) => Object.assign({}, order));
    return { orders };
  }

  if (pathname === '/api/orders' && method === 'POST') {
    const userId = parseUserId(data.userId);
    const serviceId = Number.parseInt(data.serviceId, 10);
    const service = getServices().find((item) => item.id === serviceId && item.active);
    if (!service) {
      throw new DemoError('所选服务已下线，请刷新后重试');
    }

    const payload = {
      userId,
      pickupAddress: requiredText(data.pickupAddress, '起点地址', 2, 100),
      deliveryAddress: requiredText(data.deliveryAddress, '终点地址', 2, 100),
      pickupLat: optionalCoord(data.pickupLat, '取件点纬度', -90, 90),
      pickupLng: optionalCoord(data.pickupLng, '取件点经度', -180, 180),
      deliveryLat: optionalCoord(data.deliveryLat, '送达点纬度', -90, 90),
      deliveryLng: optionalCoord(data.deliveryLng, '送达点经度', -180, 180),
      contactName: requiredText(data.contactName, '联系人', 1, 20),
      contactPhone: parsePhone(data.contactPhone),
      expectedTime: requiredText(data.expectedTime, '期望时间', 1, 40),
      description: requiredText(data.description, '需求说明', 2, 300),
      note: optionalText(data.note, '备注', 200)
    };

    const orders = readOrders();
    const nextId = orders.reduce((max, order) => Math.max(max, Number(order.id) || 0), 0) + 1;
    const order = buildOrder(payload, service, nextId);
    orders.push(order);
    if (!writeOrders(orders)) {
      throw new DemoError('订单保存失败，请检查存储空间');
    }
    return { order: Object.assign({}, order) };
  }

  const match = pathname.match(/^\/api\/orders\/(\d+)(\/cancel)?$/);
  if (match) {
    const id = Number.parseInt(match[1], 10);
    const userId = parseUserId(match[2] ? data.userId : params.userId);
    const orders = readOrders();
    const order = findOrder(orders, id, userId);

    if (!match[2] && method === 'GET') {
      return { order: Object.assign({}, order) };
    }

    if (match[2] && method === 'POST') {
      if (order.status !== 'pending' && order.status !== 'assigned') {
        throw new DemoError('当前订单状态无法取消');
      }
      order.status = 'canceled';
      order.canceledAt = nowIso();
      order.updatedAt = order.canceledAt;
      writeOrders(orders);
      return { order: Object.assign({}, order) };
    }
  }

  throw new DemoError(`演示模式暂不支持该请求：${method} ${pathname}`);
}

module.exports = {
  handle,
  SERVICES,
  STORAGE_KEY,
  SERVICES_KEY,
  USERS_KEY,
  getServices
};
