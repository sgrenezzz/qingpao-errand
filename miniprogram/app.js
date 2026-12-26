'use strict';

const ANONYMOUS_ID_KEY = 'qingpao_anonymous_id';
const TOKEN_KEY = 'qingpao_user_token';
const USER_KEY = 'qingpao_user_info';

function createUserId() {
  const timePart = Date.now().toString(36);
  const randomPart = Math.random().toString(36).slice(2, 10);
  return `qp_${timePart}_${randomPart}`;
}

App({
  onLaunch() {
    let anonymousId = wx.getStorageSync(ANONYMOUS_ID_KEY);
    if (!anonymousId || typeof anonymousId !== 'string') {
      anonymousId = createUserId();
      wx.setStorageSync(ANONYMOUS_ID_KEY, anonymousId);
    }
    this.globalData.anonymousId = anonymousId;

    const token = wx.getStorageSync(TOKEN_KEY);
    const userInfo = wx.getStorageSync(USER_KEY);
    if (token && userInfo && typeof token === 'string' && typeof userInfo === 'object') {
      this.globalData.token = token;
      this.globalData.userInfo = userInfo;
      this.globalData.userId = userInfo.userId || anonymousId;
    } else {
      this.globalData.userId = anonymousId;
    }

    // 云服务模式下用 SDK 的会话刷新本地登录态：换设备或重装后仍能恢复。
    this.authReady = this.restoreCloudSession();
  },

  // 只读取云端的既有会话，不会发起新的登录；失败时保留本地缓存，不清空登录态。
  async restoreCloudSession() {
    try {
      const { DATA_SOURCE } = require('./config');
      if (DATA_SOURCE === 'demo') return null;
      const cloudBackend = require('./utils/cloud-backend');
      const session = await cloudBackend.currentSession();
      if (!session || !session.user) return null;
      const user = cloudBackend.mapUser(session.user);
      this.setSession({ token: 'cloud-session', user });
      return user;
    } catch (error) {
      return null;
    }
  },

  getToken() {
    if (!this.globalData.token) {
      this.globalData.token = wx.getStorageSync(TOKEN_KEY) || '';
    }
    return this.globalData.token;
  },

  getUserInfo() {
    if (!this.globalData.userInfo) {
      this.globalData.userInfo = wx.getStorageSync(USER_KEY) || null;
    }
    return this.globalData.userInfo;
  },

  isLoggedIn() {
    return Boolean(this.getToken() && this.getUserInfo());
  },

  setSession(session) {
    this.globalData.token = session.token || '';
    this.globalData.userInfo = session.user || null;
    wx.setStorageSync(TOKEN_KEY, this.globalData.token);
    wx.setStorageSync(USER_KEY, this.globalData.userInfo);
    if (this.globalData.userInfo && this.globalData.userInfo.userId) {
      this.globalData.userId = this.globalData.userInfo.userId;
    }
  },

  logout() {
    this.globalData.token = '';
    this.globalData.userInfo = null;
    this.globalData.userId = this.globalData.anonymousId;
    wx.removeStorageSync(TOKEN_KEY);
    wx.removeStorageSync(USER_KEY);
  },

  getUserId() {
    if (this.isLoggedIn()) {
      return this.getUserInfo().userId || this.globalData.anonymousId;
    }
    return this.globalData.anonymousId;
  },

  // 需要登录的操作统一走这里：弹窗确认后跳转登录页，登录后自动返回当前页。
  requireLogin(title = '登录后即可继续') {
    if (this.isLoggedIn()) return true;
    wx.showModal({
      title: '需要登录',
      content: title,
      confirmText: '去登录',
      cancelText: '稍后再说',
      success: (result) => {
        if (result.confirm) {
          const pages = getCurrentPages();
          const current = pages.length ? pages[pages.length - 1].route : '';
          const redirect = current ? `?redirect=${encodeURIComponent('/' + current)}` : '';
          wx.navigateTo({ url: `/pages/login/login${redirect}` });
        }
      }
    });
    return false;
  },

  globalData: {
    token: '',
    userInfo: null,
    userId: '',
    anonymousId: '',
    ordersTab: ''
  }
});
