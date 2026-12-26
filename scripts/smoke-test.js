'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const TEST_ADMIN_USERNAME = 'smoke-admin';
const TEST_ADMIN_PASSWORD = 'smoke-test-password';
const TEST_ADMIN_SECRET = 'f'.repeat(64);

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function main() {
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const dbPath = path.join(os.tmpdir(), `qingpao-smoke-${process.pid}-${Date.now()}.db`);
  const serverOutput = { stdout: '', stderr: '' };
  let serverExited = false;

  const server = spawn(process.execPath, [path.join(PROJECT_ROOT, 'server', 'index.js')], {
    cwd: PROJECT_ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      DB_PATH: dbPath,
      ADMIN_USERNAME: TEST_ADMIN_USERNAME,
      ADMIN_PASSWORD: TEST_ADMIN_PASSWORD,
      ADMIN_TOKEN_SECRET: TEST_ADMIN_SECRET
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  });

  server.stdout.on('data', (chunk) => {
    serverOutput.stdout = (serverOutput.stdout + chunk.toString()).slice(-8000);
  });
  server.stderr.on('data', (chunk) => {
    serverOutput.stderr = (serverOutput.stderr + chunk.toString()).slice(-8000);
  });
  server.on('exit', () => {
    serverExited = true;
  });

  async function api(pathname, options = {}) {
    const headers = { Accept: 'application/json' };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (options.token) {
      headers.Authorization = `Bearer ${options.token}`;
    }

    const response = await fetch(`${baseUrl}${pathname}`, {
      method: options.method || 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(5000)
    });
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { raw: text };
    }
    return { status: response.status, data, headers: response.headers, text };
  }

  function expectStatus(response, expected, label) {
    assert.equal(
      response.status,
      expected,
      `${label}: 期望 HTTP ${expected}，实际 ${response.status}，响应：${JSON.stringify(response.data)}`
    );
  }

  let passed = 0;
  async function step(name, run) {
    await run();
    passed += 1;
    console.log(`[PASS] ${name}`);
  }

  try {
    let healthy = false;
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline && !serverExited) {
      try {
        const response = await fetch(`${baseUrl}/api/health`, {
          signal: AbortSignal.timeout(1000)
        });
        if (response.ok) {
          healthy = true;
          break;
        }
      } catch {
        // Server is still starting.
      }
      await delay(120);
    }
    if (!healthy) {
      throw new Error(`测试服务未能启动。\nstdout:\n${serverOutput.stdout}\nstderr:\n${serverOutput.stderr}`);
    }

    let services = [];
    let firstService = null;
    let orderOne = null;
    let orderTwo = null;
    let adminToken = '';
    let userToken = '';
    let registeredUser = null;

    await step('健康检查返回 ok', async () => {
      const response = await api('/api/health');
      expectStatus(response, 200, '健康检查');
      assert.equal(response.data.status, 'ok');
      assert.equal(response.data.service, 'qingpao');
    });

    await step('服务列表返回种子服务', async () => {
      const response = await api('/api/services');
      expectStatus(response, 200, '服务列表');
      services = response.data.services;
      assert.ok(Array.isArray(services), 'services 应为数组');
      assert.ok(services.length >= 6, `种子服务数量不足：${services.length}`);
      firstService = services.find((service) => service.name === '帮我取') || services[0];
      assert.ok(firstService.id > 0);
      assert.equal(typeof firstService.price, 'number');
    });

    const orderPayload = {
      userId: 'qp_smoke_user_alpha',
      serviceId: firstService.id,
      pickupAddress: '幸福路 88 号快递驿站',
      deliveryAddress: '阳光花园 3 栋 1201',
      contactName: '测试用户',
      contactPhone: '13900001111',
      expectedTime: '1 小时内',
      description: '请帮我取一个中号包裹，取件码 1234。',
      note: '到了请电话联系'
    };

    await step('提交需求并生成待派单订单', async () => {
      const response = await api('/api/orders', { method: 'POST', body: orderPayload });
      expectStatus(response, 201, '创建订单');
      orderOne = response.data.order;
      assert.equal(orderOne.status, 'pending');
      assert.match(orderOne.orderNo, /^QP\d{8}-\d{6}$/);
      assert.equal(orderOne.serviceName, firstService.name);
      assert.equal(orderOne.amount, firstService.price);
      assert.equal(orderOne.contactPhone, orderPayload.contactPhone);
      assert.ok(orderOne.createdAt);
      assert.equal(orderOne.runnerName, '');
    });

    await step('拒绝缺少地址的需求', async () => {
      const response = await api('/api/orders', {
        method: 'POST',
        body: { ...orderPayload, deliveryAddress: '' }
      });
      expectStatus(response, 400, '地址校验');
      assert.equal(response.data.error.code, 'VALIDATION_ERROR');
    });

    await step('用户可以查看自己的订单', async () => {
      const response = await api(`/api/orders/${orderOne.id}?userId=${orderPayload.userId}`);
      expectStatus(response, 200, '订单详情');
      assert.equal(response.data.order.id, orderOne.id);

      const listResponse = await api(`/api/orders?userId=${orderPayload.userId}`);
      expectStatus(listResponse, 200, '用户订单列表');
      assert.ok(listResponse.data.orders.some((order) => order.id === orderOne.id));
    });

    await step('其他用户无法查看订单', async () => {
      const response = await api(`/api/orders/${orderOne.id}?userId=qp_smoke_user_beta`);
      expectStatus(response, 404, '越权查看订单');
      assert.equal(response.data.error.code, 'NOT_FOUND');
    });

    await step('用户可以取消待派单订单', async () => {
      const response = await api(`/api/orders/${orderOne.id}/cancel`, {
        method: 'POST',
        body: { userId: orderPayload.userId }
      });
      expectStatus(response, 200, '取消订单');
      assert.equal(response.data.order.status, 'canceled');
      assert.ok(response.data.order.canceledAt);

      const again = await api(`/api/orders/${orderOne.id}/cancel`, {
        method: 'POST',
        body: { userId: orderPayload.userId }
      });
      expectStatus(again, 409, '重复取消');
    });

    await step('用户注册并返回令牌', async () => {
      const response = await api('/api/auth/register', {
        method: 'POST',
        body: { phone: '13800138000', password: 'demo123456', nickname: '冒烟用户' }
      });
      expectStatus(response, 201, '用户注册');
      assert.equal(typeof response.data.token, 'string');
      assert.equal(response.data.user.phone, '13800138000');
      assert.equal(response.data.user.nickname, '冒烟用户');
      assert.match(response.data.user.userId, /^qp_user_\d+$/);
      assert.ok(!Object.hasOwn(response.data.user, 'passwordHash'), '不能返回密码哈希');
      userToken = response.data.token;
      registeredUser = response.data.user;
    });

    await step('重复手机号注册被拒绝', async () => {
      const response = await api('/api/auth/register', {
        method: 'POST',
        body: { phone: '13800138000', password: 'demo123456' }
      });
      expectStatus(response, 409, '重复注册');
      assert.equal(response.data.error.code, 'PHONE_EXISTS');
    });

    await step('错误密码无法登录用户账号', async () => {
      const response = await api('/api/auth/login', {
        method: 'POST',
        body: { phone: '13800138000', password: 'wrong-pass' }
      });
      expectStatus(response, 401, '用户错误密码');
      assert.equal(response.data.error.code, 'INVALID_CREDENTIALS');
    });

    await step('用户可以登录并读取自己的资料', async () => {
      const login = await api('/api/auth/login', {
        method: 'POST',
        body: { phone: '13800138000', password: 'demo123456' }
      });
      expectStatus(login, 200, '用户登录');
      userToken = login.data.token;
      const profile = await api('/api/auth/profile', { token: userToken });
      expectStatus(profile, 200, '用户资料');
      assert.equal(profile.data.user.userId, registeredUser.userId);
      assert.ok(!Object.hasOwn(profile.data.user, 'passwordHash'));
    });

    await step('订单保存地图选点坐标', async () => {
      const response = await api('/api/orders', {
        method: 'POST',
        body: {
          ...orderPayload,
          userId: 'qp_smoke_user_map',
          pickupLat: 30.274085,
          pickupLng: 120.15507,
          deliveryLat: 30.279085,
          deliveryLng: 120.16507
        }
      });
      expectStatus(response, 201, '带坐标创建订单');
      const order = response.data.order;
      assert.equal(order.pickupLat, 30.274085);
      assert.equal(order.pickupLng, 120.15507);
      assert.equal(order.deliveryLat, 30.279085);
      assert.equal(order.deliveryLng, 120.16507);

      const detail = await api(`/api/orders/${order.id}?userId=qp_smoke_user_map`);
      expectStatus(detail, 200, '带坐标订单详情');
      assert.equal(detail.data.order.pickupLat, 30.274085);
    });

    await step('拒绝越界的坐标', async () => {
      const response = await api('/api/orders', {
        method: 'POST',
        body: { ...orderPayload, userId: 'qp_smoke_user_map', pickupLat: 999, pickupLng: 120.1 }
      });
      expectStatus(response, 400, '坐标范围校验');
      assert.equal(response.data.error.code, 'VALIDATION_ERROR');
    });

    await step('未登录不能修改服务价格', async () => {
      const response = await api(`/api/services/${firstService.id}/price`, {
        method: 'PUT',
        body: { price: 9.9 }
      });
      expectStatus(response, 401, '未登录改价');
      assert.equal(response.data.error.code, 'UNAUTHORIZED');
    });

    await step('登录用户可修改服务价格并立即生效', async () => {
      const newPrice = Math.round((firstService.price + 2.5) * 100) / 100;
      const response = await api(`/api/services/${firstService.id}/price`, {
        method: 'PUT',
        token: userToken,
        body: { price: newPrice }
      });
      expectStatus(response, 200, '修改服务价格');
      assert.equal(response.data.service.price, newPrice);

      const list = await api('/api/services');
      const updated = list.data.services.find((service) => service.id === firstService.id);
      assert.equal(updated.price, newPrice);

      const bad = await api(`/api/services/${firstService.id}/price`, {
        method: 'PUT',
        token: userToken,
        body: { price: -1 }
      });
      expectStatus(bad, 400, '非法价格');
    });

    await step('用户令牌不能访问后台接口', async () => {
      const response = await api('/api/admin/stats', { token: userToken });
      expectStatus(response, 401, '用户令牌越权访问后台');
      assert.equal(response.data.error.code, 'UNAUTHORIZED');
    });

    await step('后台令牌不能当作用户登录', async () => {
      const response = await api('/api/auth/profile', { token: 'invalid.token' });
      expectStatus(response, 401, '伪造用户令牌');
    });

    await step('后台未登录访问被拒绝', async () => {
      const response = await api('/api/admin/stats');
      expectStatus(response, 401, '未登录访问后台');
      assert.equal(response.data.error.code, 'UNAUTHORIZED');
    });

    await step('错误密码无法登录后台', async () => {
      const response = await api('/api/admin/login', {
        method: 'POST',
        body: { username: TEST_ADMIN_USERNAME, password: 'wrong-password' }
      });
      expectStatus(response, 401, '错误密码登录');
      assert.equal(response.data.error.code, 'INVALID_CREDENTIALS');
    });

    await step('管理员登录并取得令牌', async () => {
      const response = await api('/api/admin/login', {
        method: 'POST',
        body: { username: TEST_ADMIN_USERNAME, password: TEST_ADMIN_PASSWORD }
      });
      expectStatus(response, 200, '管理员登录');
      assert.equal(typeof response.data.token, 'string');
      assert.ok(response.data.token.split('.').length === 2);
      assert.ok(response.data.expiresAt);
      adminToken = response.data.token;
    });

    await step('后台令牌不能当作用户登录', async () => {
      const response = await api('/api/auth/profile', { token: adminToken });
      expectStatus(response, 401, '后台令牌访问用户接口');
      assert.equal(response.data.error.code, 'UNAUTHORIZED');
    });

    await step('派单前创建第二个订单', async () => {
      const response = await api('/api/orders', {
        method: 'POST',
        body: {
          ...orderPayload,
          userId: 'qp_smoke_user_alpha',
          contactName: '派单测试客户',
          contactPhone: '13900002222',
          description: '需要到药店代买感冒药，费用实报实销。'
        }
      });
      expectStatus(response, 201, '创建第二个订单');
      orderTwo = response.data.order;
      assert.equal(orderTwo.status, 'pending');
    });

    await step('后台统计与搜索订单', async () => {
      const statsResponse = await api('/api/admin/stats', { token: adminToken });
      expectStatus(statsResponse, 200, '后台统计');
      assert.ok(statsResponse.data.stats.orders.pending >= 1);
      assert.ok(statsResponse.data.stats.orders.canceled >= 1);
      assert.ok(statsResponse.data.stats.services.active >= 6);

      const listResponse = await api('/api/admin/orders?status=pending&search=13900002222&limit=20', {
        token: adminToken
      });
      expectStatus(listResponse, 200, '后台搜索订单');
      assert.ok(listResponse.data.orders.some((order) => order.id === orderTwo.id));
    });

    await step('后台人工派单', async () => {
      const response = await api(`/api/admin/orders/${orderTwo.id}/dispatch`, {
        method: 'POST',
        token: adminToken,
        body: {
          runnerName: '王师傅',
          runnerPhone: '13700003333',
          adminNote: '优先处理，客户着急。'
        }
      });
      expectStatus(response, 200, '人工派单');
      orderTwo = response.data.order;
      assert.equal(orderTwo.status, 'assigned');
      assert.equal(orderTwo.runnerName, '王师傅');
      assert.equal(orderTwo.runnerPhone, '13700003333');
      assert.ok(orderTwo.dispatchedAt);
    });

    await step('订单流转：开始服务并完成', async () => {
      const running = await api(`/api/admin/orders/${orderTwo.id}/status`, {
        method: 'POST',
        token: adminToken,
        body: { status: 'running' }
      });
      expectStatus(running, 200, '开始服务');
      assert.equal(running.data.order.status, 'running');
      assert.ok(running.data.order.startedAt);

      const completed = await api(`/api/admin/orders/${orderTwo.id}/status`, {
        method: 'POST',
        token: adminToken,
        body: { status: 'completed' }
      });
      expectStatus(completed, 200, '完成订单');
      orderTwo = completed.data.order;
      assert.equal(orderTwo.status, 'completed');
      assert.ok(orderTwo.completedAt);
    });

    await step('拒绝非法状态流转', async () => {
      const response = await api(`/api/admin/orders/${orderTwo.id}/status`, {
        method: 'POST',
        token: adminToken,
        body: { status: 'running' }
      });
      expectStatus(response, 409, '已完成订单重开');
      assert.equal(response.data.error.code, 'INVALID_TRANSITION');
    });

    await step('服务中或已完成的订单不可由用户取消', async () => {
      const response = await api(`/api/orders/${orderTwo.id}/cancel`, {
        method: 'POST',
        body: { userId: orderPayload.userId }
      });
      expectStatus(response, 409, '取消已完成订单');
    });

    await step('后台创建、编辑与下线服务', async () => {
      const createResponse = await api('/api/admin/services', {
        method: 'POST',
        token: adminToken,
        body: {
          name: '测试代办',
          subtitle: '冒烟测试专用服务',
          description: '自动化测试创建，不应保留。',
          price: 9.9,
          icon: '测',
          color: '#123456',
          badge: '测试',
          active: true,
          sortOrder: 999
        }
      });
      expectStatus(createResponse, 201, '创建服务');
      const created = createResponse.data.service;
      assert.equal(created.name, '测试代办');
      assert.equal(created.price, 9.9);

      const publicAfterCreate = await api('/api/services');
      expectStatus(publicAfterCreate, 200, '创建后的公开服务列表');
      assert.ok(publicAfterCreate.data.services.some((service) => service.id === created.id));

      const updateResponse = await api(`/api/admin/services/${created.id}`, {
        method: 'PUT',
        token: adminToken,
        body: {
          name: created.name,
          subtitle: created.subtitle,
          description: created.description,
          price: 12,
          icon: created.icon,
          color: created.color,
          badge: created.badge,
          active: false,
          sortOrder: created.sortOrder
        }
      });
      expectStatus(updateResponse, 200, '编辑服务');
      assert.equal(updateResponse.data.service.active, false);
      assert.equal(updateResponse.data.service.price, 12);

      const publicAfterUpdate = await api('/api/services');
      expectStatus(publicAfterUpdate, 200, '下线后的公开服务列表');
      assert.ok(!publicAfterUpdate.data.services.some((service) => service.id === created.id));

      const adminServices = await api('/api/admin/services', { token: adminToken });
      expectStatus(adminServices, 200, '后台服务列表');
      assert.ok(adminServices.data.services.some((service) => service.id === created.id));

      const offlineOrder = await api('/api/orders', {
        method: 'POST',
        body: { ...orderPayload, serviceId: created.id }
      });
      expectStatus(offlineOrder, 400, '使用已下线服务下单');
      assert.equal(offlineOrder.data.error.code, 'SERVICE_UNAVAILABLE');
    });

    await step('订单无法跨用户取消', async () => {
      const response = await api(`/api/orders/${orderTwo.id}/cancel`, {
        method: 'POST',
        body: { userId: 'qp_smoke_user_beta' }
      });
      expectStatus(response, 404, '跨用户取消订单');
    });

    await step('管理后台页面可访问且带安全响应头', async () => {
      const response = await fetch(`${baseUrl}/admin/`, { signal: AbortSignal.timeout(5000) });
      expectStatus({ status: response.status, data: null }, 200, '管理后台页面');
      assert.match(response.headers.get('content-security-policy') || '', /default-src 'self'/);
      assert.match(response.headers.get('x-content-type-options') || '', /nosniff/);
      const html = await response.text();
      assert.ok(html.includes('轻跑'), '后台页面应包含品牌名');
    });

    await step('根地址跳转到管理后台', async () => {
      const response = await fetch(`${baseUrl}/`, {
        redirect: 'manual',
        signal: AbortSignal.timeout(5000)
      });
      assert.equal(response.status, 302);
      assert.equal(response.headers.get('location'), '/admin/');
    });

    await step('未知接口返回 404', async () => {
      const response = await api('/api/does-not-exist');
      expectStatus(response, 404, '未知接口');
      assert.equal(response.data.error.code, 'NOT_FOUND');
    });

    console.log('');
    console.log(`全部 ${passed} 项冒烟测试通过。`);
  } catch (error) {
    console.error('');
    console.error('[FAIL]', error && error.message ? error.message : error);
    console.error('');
    console.error('--- 服务端 stdout ---');
    console.error(serverOutput.stdout || '(empty)');
    console.error('--- 服务端 stderr ---');
    console.error(serverOutput.stderr || '(empty)');
    process.exitCode = 1;
  } finally {
    try {
      server.kill('SIGTERM');
    } catch {
      // Server already stopped.
    }
    if (!serverExited) {
      await Promise.race([once(server, 'exit').catch(() => {}), delay(3000)]);
    }
    if (!serverExited) {
      try {
        server.kill('SIGKILL');
      } catch {
        // Ignore cleanup errors.
      }
    }

    const databaseFiles = ['', '-wal', '-shm', '-journal'].map((suffix) => `${dbPath}${suffix}`);
    for (let attempt = 0; attempt < 6; attempt += 1) {
      try {
        for (const file of databaseFiles) {
          fs.rmSync(file, { force: true });
        }
        break;
      } catch {
        await delay(200);
      }
    }
  }
}

main();
