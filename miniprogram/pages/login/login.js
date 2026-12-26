'use strict';

const { request, isDemoMode, ensureMode, getDataSource } = require('../../utils/request');

const app = getApp();
const TAB_PAGES = [
  '/pages/index/index',
  '/pages/orders/orders',
  '/pages/profile/profile'
];

Page({
  data: {
    mode: 'login',
    phone: '',
    password: '',
    confirmPassword: '',
    nickname: '',
    submitting: false,
    error: '',
    redirect: '',
    demoMode: false,
    cloudMode: false,
    dataSourceLabel: ''
  },

  onLoad(options) {
    let redirect = '';
    if (options && options.redirect) {
      try {
        redirect = decodeURIComponent(options.redirect);
      } catch (error) {
        redirect = String(options.redirect);
      }
      if (!redirect.startsWith('/pages/')) redirect = '';
    }
    this.setData({ redirect });

    // 先确认数据来源再决定展示哪种登录方式：云服务 → 微信一键登录；自建后端 / 演示 → 手机号密码。
    ensureMode().then(() => {
      const source = getDataSource();
      this.setData({
        cloudMode: source === 'cloud',
        demoMode: isDemoMode(),
        dataSourceLabel: source === 'cloud' ? '云服务' : (source === 'remote' ? '自建后端' : '演示数据')
      });
    }).catch(() => {
      this.setData({ demoMode: isDemoMode() });
    });
  },

  switchMode() {
    this.setData({
      mode: this.data.mode === 'login' ? 'register' : 'login',
      error: ''
    });
  },

  onInput(event) {
    const field = event.currentTarget.dataset.field;
    if (!field) return;
    this.setData({
      [field]: event.detail.value,
      error: ''
    });
  },

  validate() {
    const phone = this.data.phone.trim();
    if (!/^1[3-9]\d{9}$/.test(phone)) {
      return '请填写正确的 11 位手机号';
    }
    const password = this.data.password;
    if (password.length < 6 || password.length > 32) {
      return '密码需要 6 - 32 位';
    }
    if (this.data.mode === 'register') {
      if (password !== this.data.confirmPassword) {
        return '两次输入的密码不一致';
      }
    }
    return '';
  },

  // 云服务登录：wx.login 拿 code，交给 SDK 换取云端会话（会自动创建账号）。
  wechatLogin() {
    if (this.data.submitting) return;
    this.setData({ submitting: true, error: '' });

    wx.login({
      success: async ({ code }) => {
        if (!code) {
          this.setData({ submitting: false, error: '微信登录失败，请重试' });
          return;
        }
        try {
          const appid = wx.getAccountInfoSync().miniProgram.appId;
          const { cloud } = require('../../utils/cloud');
          const cloudBackend = require('../../utils/cloud-backend');
          const { data: session, error } = await cloud.auth.signInWithWechat(code, appid);
          if (error) {
            throw new Error(error.message || '微信登录失败，请重试');
          }
          app.setSession({ token: 'cloud-session', user: cloudBackend.mapUser(session.user) });
          this.setData({ submitting: false });
          wx.showToast({ title: '登录成功', icon: 'success', duration: 700 });
          setTimeout(() => this.goBack(), 750);
        } catch (loginError) {
          this.setData({
            submitting: false,
            error: loginError.message || '微信登录失败，请稍后重试'
          });
        }
      },
      fail: (loginError) => {
        this.setData({
          submitting: false,
          error: (loginError && loginError.errMsg) || '微信登录失败，请稍后重试'
        });
      }
    });
  },

  async submit() {
    if (this.data.submitting) return;
    if (this.data.cloudMode) {
      this.wechatLogin();
      return;
    }

    const error = this.validate();
    if (error) {
      this.setData({ error });
      return;
    }

    this.setData({ submitting: true, error: '' });

    const isRegister = this.data.mode === 'register';
    const body = {
      phone: this.data.phone.trim(),
      password: this.data.password
    };
    if (isRegister && this.data.nickname.trim()) {
      body.nickname = this.data.nickname.trim();
    }

    try {
      const payload = await request(isRegister ? '/api/auth/register' : '/api/auth/login', {
        method: 'POST',
        data: body
      });
      app.setSession(payload);
      this.setData({ submitting: false });
      wx.showToast({
        title: isRegister ? '注册成功' : '登录成功',
        icon: 'success',
        duration: 700
      });
      setTimeout(() => this.goBack(), 750);
    } catch (requestError) {
      this.setData({
        submitting: false,
        error: requestError.message || '登录失败，请稍后重试'
      });
    }
  },

  goBack() {
    const redirect = this.data.redirect;
    if (redirect && redirect.startsWith('/pages/')) {
      if (TAB_PAGES.includes(redirect)) {
        wx.switchTab({ url: redirect });
      } else {
        wx.redirectTo({ url: redirect });
      }
      return;
    }
    const pages = getCurrentPages();
    if (pages.length > 1) {
      wx.navigateBack({ delta: 1 });
      return;
    }
    wx.switchTab({ url: '/pages/profile/profile' });
  }
});
