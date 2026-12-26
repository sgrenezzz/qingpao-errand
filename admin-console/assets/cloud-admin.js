'use strict';

// 后台数据适配层：把原来 /api/admin/* 的调用映射到云数据库。
// 对上层（app.js）暴露的 request(path, options) 与原后端返回结构完全一致，
// 所以页面渲染逻辑不需要改。
(() => {
  const cfg = window.QP_ADMIN_CONFIG;
  if (!window.WorkBuddyCloud) {
    throw new Error('云服务 SDK 未加载');
  }

  const cloud = window.WorkBuddyCloud.createWorkBuddyCloud({
    endpoint: cfg.endpoint,
    oauthRelayBaseUrl: cfg.oauthRelayBaseUrl,
    publishableKey: cfg.publishableKey
  });

  const STATUSES = ['pending', 'assigned', 'running', 'completed', 'canceled'];
  const TRANSITIONS = {
    pending: ['canceled'],
    assigned: ['running', 'completed', 'canceled'],
    running: ['completed', 'canceled'],
    completed: [],
    canceled: []
  };

  /* ---------- 工具 ---------- */

  function toNumber(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }

  function fail(message) {
    throw new Error(message);
  }

  function describe(error) {
    if (!error) return '操作失败，请稍后重试';
    if (error.code === '42501') return '当前账号没有这个操作的权限';
    if (error.code === '42P01') return '云端数据表尚未创建';
    if (error.code === '23505') return '数据已存在，请勿重复提交';
    return error.message || '操作失败，请稍后重试';
  }

  function unwrap(result) {
    if (result && result.error) {
      const error = new Error(describe(result.error));
      error.cloud = result.error;
      throw error;
    }
    return result ? result.data : null;
  }

  function mapOrder(row) {
    if (!row) return null;
    return {
      id: Number(row.id),
      orderNo: row.order_no,
      userId: row.owner_id,
      serviceId: row.service_id === null || row.service_id === undefined ? null : Number(row.service_id),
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
      runnerName: row.runner_name || '',
      runnerPhone: row.runner_phone || '',
      adminNote: row.admin_note || '',
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      dispatchedAt: row.dispatched_at,
      startedAt: row.started_at,
      completedAt: row.completed_at,
      canceledAt: row.canceled_at
    };
  }

  function mapService(row) {
    if (!row) return null;
    return {
      id: Number(row.id),
      name: row.name,
      subtitle: row.subtitle || '',
      description: row.description || '',
      price: toNumber(row.price),
      icon: row.icon || '跑',
      color: row.color || '#FF6B35',
      badge: row.badge || '',
      active: Boolean(row.active),
      sortOrder: Number(row.sort_order) || 0,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  /* ---------- 会话与登录 ---------- */

  async function getSession() {
    const { data, error } = await cloud.auth.getSession();
    if (error) return null;
    return data && data.user ? data : null;
  }

  async function signInWithWorkBuddy() {
    const back = new URL(window.location.href);
    back.pathname = '/';
    ['code', 'state', 'provider', 'error', 'expired'].forEach((key) => back.searchParams.delete(key));

    const { data, error } = await cloud.auth.signInWithOAuth({
      provider: 'workbuddy',
      redirectTo: back.toString()
    });
    if (error) throw new Error(error.message || '无法发起 WorkBuddy 登录');
    if (!data || !data.url) throw new Error('无法发起 WorkBuddy 登录');
    window.location.assign(data.url);
  }

  async function sendEmailCode(email) {
    const { data, error } = await cloud.auth.sendOtp({ email });
    if (error) throw new Error(error.message || '验证码发送失败');
    return data;
  }

  async function verifyEmailCode({ email, verificationId, isExistingUser, token, password }) {
    const payload = { email, verificationId, isExistingUser, token };
    if (password) payload.password = password;
    const { data, error } = await cloud.auth.verifyOtp(payload);
    if (error) throw new Error(error.message || '验证码不正确或已失效');
    return data;
  }

  // 登录回调：必须在页面脚本最先执行，且只调用一个 provider 的处理器。
  async function handleAuthCallback() {
    const url = new URL(window.location.href);
    const hasCode = url.searchParams.has('code');
    const hasError = url.searchParams.has('error');
    if (!hasCode && !hasError) return null;

    const provider = url.searchParams.get('provider');
    if (provider !== 'workbuddy' && provider !== 'wechat') return null;

    const handlerName = provider === 'workbuddy' ? 'handleWorkBuddyCallback' : 'handleWechatWebCallback';
    const handler = cloud.auth[handlerName];
    if (typeof handler !== 'function') {
      return { data: null, error: { message: '当前 SDK 不支持该登录方式，请刷新页面重试' } };
    }

    const result = await handler.call(cloud.auth);
    ['code', 'state', 'provider'].forEach((key) => url.searchParams.delete(key));
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    return result;
  }

  async function signOut() {
    try {
      await cloud.auth.signOut();
    } catch {
      // 即使远端已失效，也要让本地回到登录页。
    }
  }

  async function isAdmin() {
    const data = unwrap(await cloud.database.rpc('is_admin'));
    return data === true;
  }

  async function claimAdmin(code) {
    return unwrap(await cloud.database.rpc('claim_admin', { p_code: String(code || '') }));
  }

  /* ---------- 数据读取 ---------- */

  async function fetchStats() {
    const orderRows = unwrap(
      await cloud.database.from('orders').select('status,created_at,completed_at').limit(1000)
    );
    const counts = { pending: 0, assigned: 0, running: 0, completed: 0, canceled: 0 };
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    let today = 0;
    let todayCompleted = 0;
    (orderRows || []).forEach((row) => {
      if (counts[row.status] !== undefined) counts[row.status] += 1;
      if (row.created_at && new Date(row.created_at) >= startOfDay) today += 1;
      if (row.status === 'completed' && row.completed_at && new Date(row.completed_at) >= startOfDay) {
        todayCompleted += 1;
      }
    });

    const serviceRows = unwrap(await cloud.database.from('services').select('active').limit(500));
    const total = (serviceRows || []).length;
    const active = (serviceRows || []).filter((row) => row.active).length;

    return {
      orders: {
        ...counts,
        active: counts.assigned + counts.running,
        today,
        todayCompleted
      },
      services: { total, active }
    };
  }

  async function fetchOrders(params) {
    const status = params.get('status') || '';
    const keyword = (params.get('search') || '').trim();
    const limit = Math.min(Math.max(Number.parseInt(params.get('limit') || '100', 10) || 100, 1), 200);

    let query = cloud.database
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (status && status !== 'all') {
      if (!STATUSES.includes(status)) fail('未知的订单状态');
      query = query.eq('status', status);
    }

    if (keyword) {
      // PostgREST 的 or 语法里逗号/括号/星号是分隔符，搜索词先剥离这些字符。
      const safe = keyword.replace(/[,()*"\\]/g, '').trim();
      if (safe) {
        const columns = ['order_no', 'contact_name', 'contact_phone', 'service_name', 'pickup_address', 'delivery_address'];
        query = query.or(columns.map((column) => `${column}.ilike.*${safe}*`).join(','));
      }
    }

    const rows = unwrap(await query);
    return (rows || []).map(mapOrder);
  }

  async function fetchOrdersPending(limit) {
    const rows = unwrap(
      await cloud.database
        .from('orders')
        .select('*')
        .eq('status', 'pending')
        .order('created_at', { ascending: true })
        .limit(limit)
    );
    return (rows || []).map(mapOrder);
  }

  async function fetchOrder(id) {
    const rows = unwrap(await cloud.database.from('orders').select('*').eq('id', id).limit(1));
    if (!rows || rows.length === 0) return null;
    return mapOrder(rows[0]);
  }

  async function fetchServices() {
    const rows = unwrap(
      await cloud.database.from('services').select('*').order('sort_order', { ascending: true })
    );
    return (rows || []).map(mapService);
  }

  /* ---------- 数据写入 ---------- */

  async function dispatchOrder(id, body) {
    const runnerName = String(body.runnerName || '').trim();
    const runnerPhone = String(body.runnerPhone || '').trim();
    const adminNote = String(body.adminNote || '').trim();

    if (!runnerName) fail('请填写跑腿员姓名');
    if (!/^1\d{10}$/.test(runnerPhone)) fail('请填写正确的 11 位手机号');

    const now = new Date().toISOString();
    const rows = unwrap(
      await cloud.database
        .from('orders')
        .update({
          status: 'assigned',
          runner_name: runnerName.slice(0, 20),
          runner_phone: runnerPhone,
          admin_note: adminNote.slice(0, 200),
          dispatched_at: now,
          updated_at: now
        })
        .eq('id', id)
        .select()
    );

    if (!rows || rows.length === 0) fail('订单不存在，或当前账号无权修改');
    return mapOrder(rows[0]);
  }

  async function transitionOrder(id, nextStatus) {
    if (!STATUSES.includes(nextStatus)) fail('未知的订单状态');

    const current = await fetchOrder(id);
    if (!current) fail('订单不存在');

    const allowed = TRANSITIONS[current.status] || [];
    if (!allowed.includes(nextStatus)) {
      fail(`订单不能从「${current.status}」变更为「${nextStatus}」`);
    }

    const now = new Date().toISOString();
    const patch = { status: nextStatus, updated_at: now };
    if (nextStatus === 'running') patch.started_at = current.startedAt || now;
    if (nextStatus === 'completed') {
      patch.started_at = current.startedAt || now;
      patch.completed_at = now;
    }
    if (nextStatus === 'canceled') patch.canceled_at = now;

    const rows = unwrap(
      await cloud.database.from('orders').update(patch).eq('id', id).select()
    );
    if (!rows || rows.length === 0) fail('订单不存在，或当前账号无权修改');
    return mapOrder(rows[0]);
  }

  function servicePatch(body) {
    const patch = {};
    const text = (value) => typeof value === 'string' && value.trim() ? value.trim() : '';

    if (body.name !== undefined) {
      const name = text(body.name);
      if (!name) fail('请填写服务名称');
      if (name.length > 20) fail('服务名称最多 20 个字');
      patch.name = name;
    }
    if (body.subtitle !== undefined) patch.subtitle = text(body.subtitle).slice(0, 40);
    if (body.description !== undefined) patch.description = text(body.description).slice(0, 200);
    if (body.price !== undefined) {
      const price = Number(body.price);
      if (!Number.isFinite(price) || price < 0) fail('请填写正确的服务价格');
      patch.price = Math.round(price * 100) / 100;
    }
    if (body.icon !== undefined) patch.icon = text(body.icon).slice(0, 2) || '跑';
    if (body.color !== undefined) {
      const color = text(body.color);
      if (color && !/^#[0-9a-fA-F]{3,8}$/.test(color)) fail('请填写正确的颜色值');
      patch.color = color || '#FF6B35';
    }
    if (body.badge !== undefined) patch.badge = text(body.badge).slice(0, 12);
    if (body.active !== undefined) patch.active = Boolean(body.active);
    if (body.sortOrder !== undefined) {
      const order = Number(body.sortOrder);
      patch.sort_order = Number.isFinite(order) ? Math.trunc(order) : 0;
    }
    patch.updated_at = new Date().toISOString();
    return patch;
  }

  async function updateService(id, body) {
    const rows = unwrap(
      await cloud.database.from('services').update(servicePatch(body)).eq('id', id).select()
    );
    if (!rows || rows.length === 0) fail('服务不存在，或当前账号无权修改');
    return mapService(rows[0]);
  }

  async function createService(body) {
    const patch = servicePatch(body);
    if (!patch.name) fail('请填写服务名称');
    const created = {
      name: patch.name,
      subtitle: patch.subtitle || '',
      description: patch.description || '',
      price: patch.price === undefined ? 0 : patch.price,
      icon: patch.icon || '跑',
      color: patch.color || '#FF6B35',
      badge: patch.badge || '',
      active: patch.active === undefined ? true : patch.active,
      sort_order: patch.sort_order === undefined ? 0 : patch.sort_order
    };
    const rows = unwrap(await cloud.database.from('services').insert(created).select());
    if (!rows || rows.length === 0) fail('服务创建失败，请稍后重试');
    return mapService(rows[0]);
  }

  /* ---------- 路由 ---------- */

  async function request(path, options = {}) {
    const method = String(options.method || 'GET').toUpperCase();
    const body = options.body || {};
    const [pathname, search = ''] = String(path).split('?');
    const params = new URLSearchParams(search);

    if (pathname === '/admin/stats' && method === 'GET') {
      return { stats: await fetchStats() };
    }

    if (pathname === '/admin/orders' && method === 'GET') {
      if (params.get('status') === 'pending' && params.get('limit')) {
        return { orders: await fetchOrdersPending(Number(params.get('limit')) || 6) };
      }
      return { orders: await fetchOrders(params) };
    }

    const orderMatch = pathname.match(/^\/admin\/orders\/(\d+)(?:\/(dispatch|status))?$/);
    if (orderMatch) {
      const id = Number(orderMatch[1]);
      const action = orderMatch[2];
      if (!action && method === 'GET') {
        const order = await fetchOrder(id);
        if (!order) fail('订单不存在');
        return { order };
      }
      if (action === 'dispatch' && method === 'POST') {
        return { order: await dispatchOrder(id, body) };
      }
      if (action === 'status' && method === 'POST') {
        return { order: await transitionOrder(id, String(body.status || '')) };
      }
    }

    if (pathname === '/admin/services' && method === 'GET') {
      return { services: await fetchServices() };
    }

    if (pathname === '/admin/services' && method === 'POST') {
      return { service: await createService(body) };
    }

    const serviceMatch = pathname.match(/^\/admin\/services\/(\d+)$/);
    if (serviceMatch && (method === 'PUT' || method === 'PATCH')) {
      return { service: await updateService(Number(serviceMatch[1]), body) };
    }

    fail('接口不存在');
  }

  window.CloudAdmin = {
    cloud,
    getSession,
    signInWithWorkBuddy,
    sendEmailCode,
    verifyEmailCode,
    handleAuthCallback,
    signOut,
    isAdmin,
    claimAdmin,
    request
  };
})();
