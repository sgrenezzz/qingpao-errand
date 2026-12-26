'use strict';

const { request, getDataSource } = require('../../utils/request');

const app = getApp();
const SUPPORT_WECHAT = 'qingpao_service';
const VERSION = '1.0.0';

Page({
  data: {
    loading: true,
    statsError: '',
    userId: '',
    userIdShort: '',
    loggedIn: false,
    displayName: '轻跑用户',
    avatarText: '轻',
    accountTag: '体验账号',
    phoneMasked: '',
    stats: {
      all: 0,
      pending: 0,
      active: 0,
      completed: 0
    },
    version: VERSION
  },

  onLoad() {
    this.refreshAccount();
  },

  onShow() {
    this.refreshAccount();
    this.loadStats({ silent: this._loaded });
  },

  refreshAccount() {
    const userId = app.getUserId();
    const user = app.getUserInfo();
    const loggedIn = app.isLoggedIn();
    const phone = loggedIn && user && user.phone ? String(user.phone) : '';
    this.setData({
      userId,
      userIdShort: userId.slice(-6).toUpperCase(),
      loggedIn,
      displayName: loggedIn && user && user.nickname ? user.nickname : '轻跑用户',
      avatarText: loggedIn && user && user.nickname ? String(user.nickname).slice(0, 1) : '轻',
      accountTag: loggedIn
        ? (user && user.role === 'admin'
          ? '管理员'
          : (getDataSource() === 'cloud' ? '微信登录' : '已登录'))
        : '体验账号',
      phoneMasked: phone ? `${phone.slice(0, 3)}****${phone.slice(-4)}` : ''
    });
  },

  goLogin() {
    wx.navigateTo({ url: '/pages/login/login' });
  },

  confirmLogout() {
    if (!this.data.loggedIn) {
      this.goLogin();
      return;
    }
    wx.showModal({
      title: '退出登录',
      content: '退出后订单将按本机访客身份查看，重新登录即可恢复账号订单。',
      confirmText: '退出',
      cancelText: '取消',
      success: async (result) => {
        if (!result.confirm) return;
        // 云服务模式要同时清掉云端会话，否则下次进入仍会自动恢复登录。
        if (getDataSource() === 'cloud') {
          try {
            const { cloud } = require('../../utils/cloud');
            await cloud.auth.signOut();
          } catch (error) {
            // 云端会话已失效时忽略，本地登录态照常清理。
          }
        }
        app.logout();
        this.refreshAccount();
        this.loadStats({ silent: true });
        wx.showToast({ title: '已退出登录', icon: 'none' });
      }
    });
  },

  onPullDownRefresh() {
    this.loadStats({ silent: true }).finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  async loadStats(options = {}) {
    const silent = Boolean(options.silent);
    if (!silent) {
      this.setData({ loading: true, statsError: '' });
    }

    try {
      const userId = encodeURIComponent(app.getUserId());
      const payload = await request(`/api/orders?userId=${userId}`);
      const orders = payload.orders || [];
      const stats = {
        all: orders.length,
        pending: orders.filter((order) => order.status === 'pending').length,
        active: orders.filter((order) => order.status === 'assigned' || order.status === 'running').length,
        completed: orders.filter((order) => order.status === 'completed').length
      };
      this._loaded = true;
      this.setData({ stats, loading: false, statsError: '' });
    } catch (error) {
      if (!silent || !this._loaded) {
        this.setData({ loading: false, statsError: error.message });
      }
    }
  },

  goOrders(event) {
    const tab = event.currentTarget.dataset.tab || 'all';
    app.globalData.ordersTab = tab;
    wx.switchTab({ url: '/pages/orders/orders' });
  },

  copyUserId() {
    if (!this.data.userId) return;
    wx.setClipboardData({
      data: this.data.userId,
      success: () => wx.showToast({ title: '账号标识已复制', icon: 'none' })
    });
  },

  contactSupport() {
    wx.showModal({
      title: '联系客服',
      content: `客服微信：${SUPPORT_WECHAT}\n服务时间：09:00 - 22:00\n\n遇到订单问题，把账号标识发给客服，处理更快。`,
      confirmText: '复制微信',
      cancelText: '关闭',
      success: (result) => {
        if (!result.confirm) return;
        wx.setClipboardData({
          data: SUPPORT_WECHAT,
          success: () => wx.showToast({ title: '客服微信已复制', icon: 'none' })
        });
      }
    });
  },

  showServiceInfo() {
    wx.showModal({
      title: '服务说明',
      content: '服务时间：09:00 - 22:00\n服务范围：同城 5 公里内\n计费方式：基础跑腿费 + 实际垫付费用\n\n代买、代付等需求请提前与客服确认。',
      showCancel: false,
      confirmText: '我知道了'
    });
  },

  showAbout() {
    wx.showModal({
      title: '关于轻跑',
      content: `轻跑 QINGPAO · v${VERSION}\n让生活轻一点。\n\n取、送、买、排队，把琐事交给我们。`,
      showCancel: false,
      confirmText: '好的'
    });
  }
});
