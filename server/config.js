'use strict';

const path = require('node:path');

const serverRoot = __dirname;

module.exports = {
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '0.0.0.0',
  serverRoot,
  adminRoot: path.join(serverRoot, 'public', 'admin'),
  dbPath: process.env.DB_PATH || path.join(serverRoot, 'data', 'qingpao.db'),
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  // 默认密码不再是 admin123：后台一旦发布到公网，弱口令等于把订单和客户手机号公开。
  // 本地开发同样可用，建议用 ADMIN_PASSWORD 环境变量覆盖。
  adminPassword: process.env.ADMIN_PASSWORD || 'Qp-Errand-2026-9k7t',
  // 允许在小程序端调整服务价格的手机号，逗号分隔。
  // 留空表示任何已登录用户都可以调价（适合自用 / 演示）；对外运营时务必填写店主手机号。
  ownerPhones: String(process.env.OWNER_PHONES || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
  // 公网部署时进程可能被重启或跑多实例，令牌密钥必须稳定，否则登录后立刻失效。
  // 正式环境请务必用 ADMIN_TOKEN_SECRET 环境变量覆盖这个默认值。
  tokenSecret: process.env.ADMIN_TOKEN_SECRET || 'qingpao-demo-2026-fixed-token-secret-9f4c1b7e',
  tokenTtlMs: 12 * 60 * 60 * 1000,
  maxBodyBytes: 64 * 1024
};
