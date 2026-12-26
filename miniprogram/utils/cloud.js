'use strict';

// WorkBuddy 云服务客户端：全局只初始化一次，Auth / Database 共用同一个实例。
//
// endpoint 与 publishableKey 来自 publicConfig（见 config.js 的 CLOUD_CONFIG），
// 必须同时传入 —— 小程序没有 location.origin，不存在同源兜底。

// SDK 已内置到 libs/ 下（官方 miniprogram_dist 单文件产物），
// 不再依赖 node_modules + 「构建 npm」，避免云端发布校验找不到 npm 包。
const { createMiniProgramWorkBuddyCloud } = require('../libs/workbuddy-cloud-sdk/index.js');
const { createDiagnosticWx } = require('./workbuddy-cloud-diagnostics');
const { CLOUD_CONFIG } = require('../config');

const cloud = createMiniProgramWorkBuddyCloud({
  endpoint: CLOUD_CONFIG.endpoint,
  publishableKey: CLOUD_CONFIG.publishableKey,
  workBuddyOAuthClientId: CLOUD_CONFIG.workBuddyOAuthClientId,
  wx: createDiagnosticWx(wx)
});

module.exports = { cloud };
