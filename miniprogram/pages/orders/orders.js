'use strict';

const { request } = require('../../utils/request');
const { enrichOrder } = require('../../utils/format');

const app = getApp();

const ALL_TABS = [
  { key: 'all', label: '全部' },
  { key: 'pending', label: '待派单' },
  { key: 'active', label: '进行中' },
  { key: 'completed', label: '已完成' },
  { key: 'canceled', label: '已取消' }
];

Page({
  data: {
    loading: true,
    error: '',
    orders: [],
    filteredOrders: [],
    activeTab: 'all',
    emptyTitle: '还没有跑腿订单',
    emptyDesc: '挑一个服务，把第一件小事交给我们吧。',
    tabs: ALL_TABS.map((tab) => ({ ...tab, count: 0 })),
    stats: {
      all: 0,
      pending: 0,
      active: 0,
      completed: 0,
      canceled: 0
    }
  },

  onShow() {
    const requestedTab = app.globalData.ordersTab;
    app.globalData.ordersTab = '';
    if (requestedTab && requestedTab !== this.data.activeTab) {
      const copy = this.getEmptyCopy(requestedTab);
      this.setData({
        activeTab: requestedTab,
        filteredOrders: this.filterOrders(this.data.orders, requestedTab),
        emptyTitle: copy.title,
        emptyDesc: copy.desc
      });
    }
    this.loadOrders({ silent: this._loaded });
  },

  onPullDownRefresh() {
    this.loadOrders({ silent: true }).finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  async loadOrders(options = {}) {
    const sequence = (this._loadSequence || 0) + 1;
    this._loadSequence = sequence;
    const silent = Boolean(options.silent);

    if (!silent) {
      this.setData({ loading: true, error: '' });
    }

    try {
      const userId = encodeURIComponent(app.getUserId());
      const payload = await request(`/api/orders?userId=${userId}`);
      if (sequence !== this._loadSequence) return;

      const orders = (payload.orders || []).map(enrichOrder);
      this._loaded = true;
      this.updateOrders(orders);
      this.setData({ loading: false, error: '' });
    } catch (error) {
      if (sequence !== this._loadSequence) return;
      if (!silent || !this._loaded) {
        this.setData({
          loading: false,
          error: error.message
        });
      }
    }
  },

  updateOrders(orders) {
    const stats = {
      all: orders.length,
      pending: orders.filter((order) => order.status === 'pending').length,
      active: orders.filter((order) => order.status === 'assigned' || order.status === 'running').length,
      completed: orders.filter((order) => order.status === 'completed').length,
      canceled: orders.filter((order) => order.status === 'canceled').length
    };
    const tabs = ALL_TABS.map((tab) => ({
      ...tab,
      count: stats[tab.key] || 0
    }));
    const filteredOrders = this.filterOrders(orders, this.data.activeTab);
    const copy = this.getEmptyCopy(this.data.activeTab);

    this.setData({
      orders,
      filteredOrders,
      stats,
      tabs,
      emptyTitle: copy.title,
      emptyDesc: copy.desc
    });
  },

  filterOrders(orders, tabKey) {
    if (tabKey === 'all') return orders;
    if (tabKey === 'active') {
      return orders.filter((order) => order.status === 'assigned' || order.status === 'running');
    }
    return orders.filter((order) => order.status === tabKey);
  },

  switchTab(event) {
    const tabKey = event.currentTarget.dataset.key;
    if (!tabKey || tabKey === this.data.activeTab) return;
    const copy = this.getEmptyCopy(tabKey);
    this.setData({
      activeTab: tabKey,
      filteredOrders: this.filterOrders(this.data.orders, tabKey),
      emptyTitle: copy.title,
      emptyDesc: copy.desc
    });
  },

  retry() {
    this.loadOrders();
  },

  goDetail(event) {
    const id = event.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/order-detail/order-detail?id=${id}` });
  },

  goHome() {
    wx.switchTab({ url: '/pages/index/index' });
  },

  getEmptyCopy(tabKey) {
    const tab = tabKey || this.data.activeTab;
    const copy = {
      all: { title: '还没有跑腿订单', desc: '挑一个服务，把第一件小事交给我们吧。' },
      pending: { title: '没有待派单的订单', desc: '提交需求后，客服会尽快为你安排跑腿员。' },
      active: { title: '没有进行中的订单', desc: '已派单和服务中的订单会出现在这里。' },
      completed: { title: '还没有完成的订单', desc: '完成的服务会留在这里，方便你随时回看。' },
      canceled: { title: '没有已取消的订单', desc: '偶尔改主意也没关系，重新下单即可。' }
    };
    return copy[tab] || copy.all;
  }
});
