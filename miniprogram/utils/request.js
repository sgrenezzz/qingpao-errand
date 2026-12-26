'use strict';

const { API_BASE_URL, SHARE_CODE, REQUEST_TIMEOUT, DATA_SOURCE } = require('../config');

const PROBE_TIMEOUT = 1200;
let resolvedMode = null;
let modePromise = null;
let modeReason = '';

// 公网发布实例用 sharecode 区分分享链接，必须拼在查询串上，否则网关返回「链接不完整」。
function buildUrl(path) {
  const url = `${API_BASE_URL}${path}`;
  if (!SHARE_CODE) return url;
  const glue = url.includes('?') ? '&' : '?';
  return `${url}${glue}sharecode=${encodeURIComponent(SHARE_CODE)}`;
}

function isDemoMode() {
  if (resolvedMode) return resolvedMode === 'demo';
  return DATA_SOURCE === 'demo';
}

function getDataSource() {
  return resolvedMode || DATA_SOURCE;
}

function getModeReason() {
  return modeReason;
}

// 云服务 SDK 只在真正需要时加载：演示模式下不触碰它，避免无谓的初始化开销。
function cloudBackend() {
  return require('./cloud-backend');
}

function cloudRequest(path, options) {
  return Promise.resolve().then(() => cloudBackend().handle(path, options));
}

function probeCloud() {
  try {
    return Promise.resolve(cloudBackend().probe()).catch(() => false);
  } catch (error) {
    return Promise.resolve(false);
  }
}

function probeRemote() {
  return new Promise((resolve) => {
    let settled = false;
    const done = (reachable) => {
      if (settled) return;
      settled = true;
      resolve(reachable);
    };
    try {
      wx.request({
        url: buildUrl('/api/health'),
        method: 'GET',
        timeout: PROBE_TIMEOUT,
        success(response) {
          done(response.statusCode >= 200 && response.statusCode < 300);
        },
        fail() {
          done(false);
        }
      });
    } catch (error) {
      done(false);
    }
  });
}

function demoRequest(path, options) {
  const demoBackend = require('./demo-backend');
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      try {
        resolve(demoBackend.handle(path, options));
      } catch (error) {
        reject(error instanceof Error ? error : new Error('演示数据不可用'));
      }
    }, 80);
  });
}

function authHeaders() {
  try {
    const application = typeof getApp === 'function' ? getApp() : null;
    const token = application && typeof application.getToken === 'function'
      ? application.getToken()
      : '';
    // 公网网关会丢 Authorization，所以再带一份 X-Auth-Token 兜底。
    return token ? { Authorization: `Bearer ${token}`, 'X-Auth-Token': token } : {};
  } catch (error) {
    return {};
  }
}

function clearExpiredSession() {
  try {
    const application = typeof getApp === 'function' ? getApp() : null;
    if (application && typeof application.logout === 'function') {
      application.logout();
    }
  } catch (error) {
    // 非小程序运行环境，忽略。
  }
}

function remoteRequest(path, options) {
  const method = options.method || 'GET';
  const data = options.data || {};

  return new Promise((resolve, reject) => {
    wx.request({
      url: buildUrl(path),
      method,
      data,
      timeout: REQUEST_TIMEOUT,
      header: Object.assign({
        'content-type': 'application/json',
        Accept: 'application/json'
      }, authHeaders()),
      success(response) {
        if (response.statusCode >= 200 && response.statusCode < 300) {
          resolve(response.data || {});
          return;
        }

        if (response.statusCode === 401) {
          clearExpiredSession();
        }

        const payload = response.data;
        const message = payload && payload.error && payload.error.message
          ? payload.error.message
          : '请求失败，请稍后重试';
        const error = new Error(message);
        error.statusCode = response.statusCode;
        reject(error);
      },
      fail(error) {
        const message = error && error.errMsg && error.errMsg.includes('timeout')
          ? '请求超时，请检查网络后重试'
          : '网络连接失败，请确认服务已启动';
        reject(new Error(message));
      }
    });
  });
}

// 启动时只解析一次数据来源：
//   cloud → 云服务可用就走云数据库；不可用则回落演示数据，并在界面标注。
//   auto  → 云服务 → 自建后端 → 演示数据。
function ensureMode() {
  if (resolvedMode) return Promise.resolve(resolvedMode);

  if (DATA_SOURCE === 'demo') {
    resolvedMode = 'demo';
    modeReason = '已设置为演示数据';
    return Promise.resolve(resolvedMode);
  }

  if (DATA_SOURCE === 'remote') {
    resolvedMode = 'remote';
    modeReason = '已设置为自建后端';
    return Promise.resolve(resolvedMode);
  }

  if (!modePromise) {
    modePromise = probeCloud().then((cloudReady) => {
      if (cloudReady) {
        resolvedMode = 'cloud';
        modeReason = '云服务已连接';
        return resolvedMode;
      }
      modeReason = '云服务暂时不可达';
      if (DATA_SOURCE !== 'auto') {
        resolvedMode = 'demo';
        return resolvedMode;
      }
      return probeRemote().then((remoteReady) => {
        resolvedMode = remoteReady ? 'remote' : 'demo';
        modeReason = remoteReady ? '已连接自建后端' : '云服务与自建后端均不可达';
        return resolvedMode;
      });
    });
  }
  return modePromise;
}

function request(path, options = {}) {
  return ensureMode().then((mode) => {
    if (mode === 'cloud') return cloudRequest(path, options);
    if (mode === 'demo') return demoRequest(path, options);
    return remoteRequest(path, options);
  });
}

module.exports = {
  request,
  ensureMode,
  isDemoMode,
  getDataSource,
  getModeReason,
  API_BASE_URL
};
