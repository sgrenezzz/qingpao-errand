'use strict';

// 自建 Node 后端地址。
//
// 当前指向已发布到公网的「轻跑跑腿后端」。公网实例要求每个请求带上发布时生成的
// sharecode，否则会返回「链接不完整」，所以下面单独留了一个 SHARE_CODE 字段，
// 由 utils/request.js 统一拼在查询串上。
//
// 本地联调（微信开发者工具模拟器）：
//   把 API_BASE_URL 改为 'http://127.0.0.1:3000'，SHARE_CODE 留空即可。
module.exports = {
  API_BASE_URL: 'https://qingpao-errand.app.workbuddy.host',
  SHARE_CODE: 'SBV6K2C3QM',
  REQUEST_TIMEOUT: 12000,

  // WorkBuddy 云服务（云数据库 + 微信登录）。以下均为可下发的公开配置：
  // endpoint 与 publishableKey 初始化时必须同时传入，缺一不可。
  CLOUD_CONFIG: {
    endpoint: 'https://mp-api.app.workbuddy.host',
    publishableKey: 'wbpk_UVReNJiBkDvjcf9S2H2RU6_MD5eQUWdCJmIuq2rInsyjrC7wshLibjv',
    workBuddyOAuthClientId: 'cb_jq6QyEPkOkJXPcpz0JxS_wbapp_UVReNJiBkDvjcf9S2H2RU6'
  },

  // 数据来源：
  // 'cloud'  —— 走 WorkBuddy 云服务（云数据库 + 微信登录），默认值；
  //             云服务不可达时自动回落到演示数据，首页会标注「· 演示」。
  // 'auto'   —— 先试云服务，再试自建后端，都连不上才用演示数据。
  // 'remote' —— 强制走自建 Node 后端（需 API_BASE_URL 可访问）。
  // 'demo'   —— 强制使用内置演示数据，不发业务网络请求。
  DATA_SOURCE: 'cloud'
};
