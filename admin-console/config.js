// 轻跑派单后台 · 前端运行配置
// endpoint / publishableKey 来自云服务 publicConfig，只标识应用、本身不带权限，
// 真正的访问控制在云数据库的 RLS 策略里（见 admins 表 + is_admin()）。
window.QP_ADMIN_CONFIG = {
  endpoint: 'https://mp-api.app.workbuddy.host',
  oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth',
  publishableKey: 'wbpk_UVReNJiBkDvjcf9S2H2RU6_MD5eQUWdCJmIuq2rInsyjrC7wshLibjv',
  // 发布网关共享码；转发登录回调时要带上，否则会落到「链接不完整」页。
  shareCode: 'SBV6K2C3QM',
  siteName: '轻跑派单后台'
};
