'use strict';

// 云服务数据层：把页面里原来请求自建后端的 REST 路径，映射成云数据库 / 云鉴权调用。
//
// 页面代码不需要改：这里返回的 payload 结构与 server/index.js 完全一致
// （{ services } / { service } / { order } / { orders } / { user }）。
// 归属由数据库的 owner_id DEFAULT auth.uid() 与 RLS 决定，前端从不传 owner_id。

const { cloud } = require('./cloud');

function cloudError(message, status, code) {
  const error = new Error(message);
  error.statusCode = status;
  error.code = code;
  return error;
}

function toNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function toNullableNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function friendlyMessage(error, fallback) {
  if (!error) return fallback;
  if (error.code === '42501') return '没有权限执行该操作，请重新登录后再试';
  if (error.code === '42P01') return '云数据表尚未创建，请检查云服务初始化';
  if (error.code === '23505') return '订单号重复，请重新提交';
  if (error.code === 'PGRST116') return '没有找到对应记录';
  return error.message || fallback;
}

function unwrap(result, fallback) {
  if (result && result.error) {
    throw cloudError(friendlyMessage(result.error, fallback), 400, result.error.code || 'CLOUD_ERROR');
  }
  return result ? result.data : null;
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
    sortOrder: Number(row.sort_order) || 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapOrder(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    orderNo: row.order_no,
    userId: row.owner_id,
    serviceId: row.service_id === null ? null : Number(row.service_id),
    serviceName: row.service_name,
    serviceIcon: row.service_icon || '跑',
    serviceColor: row.service_color || '#FF6B35',
    pickupAddress: row.pickup_address,
    deliveryAddress: row.delivery_address,
    pickupLat: toNullableNumber(row.pickup_lat),
    pickupLng: toNullableNumber(row.pickup_lng),
    deliveryLat: toNullableNumber(row.delivery_lat),
    deliveryLng: toNullableNumber(row.delivery_lng),
    contactName: row.contact_name,
    contactPhone: row.contact_phone,
    expectedTime: row.expected_time,
    description: row.description,
    note: row.note || '',
    amount: toNumber(row.amount),
    status: row.status,
    runnerName: row.runner_name || '',
    runnerPhone: row.runner_phone || '',
    adminNote: row.admin_note || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    dispatchedAt: row.dispatched_at || null,
    startedAt: row.started_at || null,
    completedAt: row.completed_at || null,
    canceledAt: row.canceled_at || null
  };
}

function mapUser(user) {
  if (!user) return null;
  return {
    userId: user.id,
    nickname: user.name || '',
    phone: user.phone || '',
    avatarUrl: user.avatarUrl || '',
    role: 'user'
  };
}

async function currentSession() {
  const result = await cloud.auth.getSession();
  if (result && result.error) {
    throw cloudError(friendlyMessage(result.error, '登录状态读取失败'), 401, 'UNAUTHORIZED');
  }
  return result ? result.data : null;
}

async function requireSession() {
  const session = await currentSession();
  if (!session || !session.user) {
    throw cloudError('请先登录后再操作', 401, 'UNAUTHORIZED');
  }
  return session;
}

function requiredText(value, label, min, max) {
  const text = String(value === undefined || value === null ? '' : value).trim();
  if (text.length < min || text.length > max) {
    throw cloudError(`${label}需要 ${min} - ${max} 个字符`, 400, 'VALIDATION_ERROR');
  }
  return text;
}

function optionalText(value, label, max) {
  const text = String(value === undefined || value === null ? '' : value).trim();
  if (text.length > max) {
    throw cloudError(`${label}最多 ${max} 个字符`, 400, 'VALIDATION_ERROR');
  }
  return text;
}

function parsePhone(value) {
  const phone = String(value === undefined || value === null ? '' : value).trim();
  if (!/^1[3-9]\d{9}$/.test(phone)) {
    throw cloudError('请填写正确的 11 位手机号', 400, 'VALIDATION_ERROR');
  }
  return phone;
}

function optionalCoord(value, label, min, max) {
  if (value === undefined || value === null || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    throw cloudError(`${label}超出有效范围`, 400, 'VALIDATION_ERROR');
  }
  return number;
}

function createOrderNo() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  const date = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const random = String(Math.floor(Math.random() * 900000) + 100000);
  return `QP${date}-${random}`;
}

async function listServices() {
  const rows = unwrap(
    await cloud.database
      .from('services')
      .select('*')
      .eq('active', true)
      .order('sort_order', { ascending: true }),
    '服务列表加载失败'
  );
  return { services: (rows || []).map(mapService) };
}

async function updateServicePrice(id, price) {
  await requireSession();
  const value = Number(price);
  if (!Number.isFinite(value) || value < 0 || value > 9999) {
    throw cloudError('服务价格需要在 0 - 9999 元之间', 400, 'VALIDATION_ERROR');
  }
  const rows = unwrap(
    await cloud.database
      .from('services')
      .update({ price: Math.round(value * 100) / 100, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select(),
    '价格保存失败'
  );
  if (!rows || !rows.length) {
    throw cloudError('服务不存在，或当前账号没有改价权限', 403, 'FORBIDDEN');
  }
  return { service: mapService(rows[0]) };
}

async function createOrder(body) {
  const session = await requireSession();
  const serviceId = Number(body.serviceId);
  if (!Number.isInteger(serviceId) || serviceId <= 0) {
    throw cloudError('请选择要使用的服务', 400, 'VALIDATION_ERROR');
  }

  const serviceRow = unwrap(
    await cloud.database.from('services').select('*').eq('id', serviceId).eq('active', true).maybeSingle(),
    '服务信息读取失败'
  );
  if (!serviceRow) {
    throw cloudError('所选服务已下线，请刷新后重试', 400, 'SERVICE_UNAVAILABLE');
  }

  const row = {
    order_no: createOrderNo(),
    service_id: serviceId,
    service_name: serviceRow.name,
    service_icon: serviceRow.icon,
    service_color: serviceRow.color,
    pickup_address: requiredText(body.pickupAddress, '起点地址', 2, 100),
    delivery_address: requiredText(body.deliveryAddress, '终点地址', 2, 100),
    pickup_lat: optionalCoord(body.pickupLat, '取件点纬度', -90, 90),
    pickup_lng: optionalCoord(body.pickupLng, '取件点经度', -180, 180),
    delivery_lat: optionalCoord(body.deliveryLat, '送达点纬度', -90, 90),
    delivery_lng: optionalCoord(body.deliveryLng, '送达点经度', -180, 180),
    contact_name: requiredText(body.contactName, '联系人', 1, 20),
    contact_phone: parsePhone(body.contactPhone),
    expected_time: requiredText(body.expectedTime, '期望时间', 1, 40),
    description: requiredText(body.description, '需求说明', 2, 300),
    note: optionalText(body.note, '备注', 200),
    amount: toNumber(serviceRow.price),
    status: 'pending',
    owner_name: (session.user && session.user.name) || null
  };

  const created = unwrap(
    await cloud.database.from('orders').insert(row).select(),
    '订单提交失败'
  );
  if (!created || !created.length) {
    throw cloudError('订单没有保存成功，请稍后重试', 500, 'INSERT_FAILED');
  }
  return { order: mapOrder(created[0]) };
}

async function listOrders() {
  await requireSession();
  const rows = unwrap(
    await cloud.database.from('orders').select('*').order('created_at', { ascending: false }),
    '订单加载失败'
  );
  return { orders: (rows || []).map(mapOrder) };
}

async function getOrder(id) {
  await requireSession();
  const row = unwrap(
    await cloud.database.from('orders').select('*').eq('id', id).maybeSingle(),
    '订单加载失败'
  );
  if (!row) {
    throw cloudError('订单不存在或无权查看', 404, 'NOT_FOUND');
  }
  return { order: mapOrder(row) };
}

async function cancelOrder(id) {
  await requireSession();
  const stamp = new Date().toISOString();
  const rows = unwrap(
    await cloud.database
      .from('orders')
      .update({ status: 'canceled', canceled_at: stamp, updated_at: stamp })
      .eq('id', id)
      .in('status', ['pending', 'assigned'])
      .select(),
    '取消订单失败'
  );
  if (!rows || !rows.length) {
    throw cloudError('当前状态不可取消，或订单不存在', 400, 'INVALID_STATUS');
  }
  return { order: mapOrder(rows[0]) };
}

async function getProfile() {
  const session = await requireSession();
  return { user: mapUser(session.user) };
}

async function logout() {
  const result = await cloud.auth.signOut();
  if (result && result.error) {
    throw cloudError(friendlyMessage(result.error, '退出登录失败'), 400, 'LOGOUT_FAILED');
  }
  return { ok: true };
}

// 启动探测：服务目录是公开可读的，只要能读到一行就说明云服务可用。
async function probe() {
  const result = await cloud.database.from('services').select('id').limit(1);
  return !result || !result.error;
}

async function handle(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const data = options.data || {};
  const pathname = String(path).split('?')[0];

  if (pathname === '/api/services' && method === 'GET') {
    return listServices();
  }

  const priceMatch = pathname.match(/^\/api\/services\/(\d+)\/price$/);
  if (priceMatch && method === 'PUT') {
    return updateServicePrice(Number(priceMatch[1]), data.price);
  }

  if (pathname === '/api/orders' && method === 'POST') {
    return createOrder(data);
  }

  if (pathname === '/api/orders' && method === 'GET') {
    return listOrders();
  }

  const orderMatch = pathname.match(/^\/api\/orders\/(\d+)(\/cancel)?$/);
  if (orderMatch) {
    const orderId = Number(orderMatch[1]);
    if (orderMatch[2] && method === 'POST') {
      return cancelOrder(orderId);
    }
    if (!orderMatch[2] && method === 'GET') {
      return getOrder(orderId);
    }
  }

  if (pathname === '/api/auth/profile' && method === 'GET') {
    return getProfile();
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    return logout();
  }

  throw cloudError(`云服务暂不支持该接口：${pathname}`, 404, 'NOT_IMPLEMENTED');
}

module.exports = {
  handle,
  probe,
  currentSession,
  mapUser
};
