'use strict';

const { request, isDemoMode } = require('../../utils/request');
const { enrichService } = require('../../utils/format');

Page({
  data: {
    greeting: '你好',
    services: [],
    loadingServices: true,
    serviceError: ''
  },

  onLoad() {
    this.setData({ greeting: this.getGreeting() });
    this.loadServices();
  },

  onShow() {
    if (this._loaded) {
      this.loadServices({ silent: true });
    }
  },

  onPullDownRefresh() {
    this.loadServices({ silent: true }).finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  getGreeting() {
    const hour = new Date().getHours();
    if (hour < 6) return '夜深了';
    if (hour < 11) return '早上好';
    if (hour < 14) return '中午好';
    if (hour < 18) return '下午好';
    return '晚上好';
  },

  async loadServices(options = {}) {
    const silent = Boolean(options.silent);
    if (!silent) {
      this.setData({ loadingServices: true, serviceError: '' });
    }

    try {
      const payload = await request('/api/services');
      const services = (payload.services || []).map(enrichService);
      this._loaded = true;
      this.setData({
        services,
        loadingServices: false,
        serviceError: '',
        serviceCountText: `${services.length} 项服务${isDemoMode() ? ' · 演示' : ''}`
      });
    } catch (error) {
      if (!silent || this.data.services.length === 0) {
        this.setData({
          loadingServices: false,
          serviceError: error.message
        });
      }
    }
  },

  goCreate() {
    wx.navigateTo({ url: '/pages/order-create/order-create' });
  },

  chooseService(event) {
    const serviceId = event.currentTarget.dataset.id;
    wx.navigateTo({
      url: `/pages/order-create/order-create?serviceId=${serviceId}`
    });
  },

  goOrders() {
    wx.switchTab({ url: '/pages/orders/orders' });
  },

  onShareAppMessage() {
    return {
      title: '轻跑 · 同城跑腿，小事交给我们就好',
      path: '/pages/index/index'
    };
  }
});
