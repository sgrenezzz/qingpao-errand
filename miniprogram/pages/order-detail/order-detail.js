'use strict';

const { request } = require('../../utils/request');
const { enrichOrder } = require('../../utils/format');

const app = getApp();

function buildTimeline(order) {
  const items = [
    {
      key: 'created',
      title: '需求已提交',
      timeText: order.createdAtFullText,
      done: true
    }
  ];

  if (order.status === 'canceled') {
    if (order.dispatchedAt) {
      items.push({
        key: 'dispatched',
        title: '已分配跑腿员',
        timeText: order.dispatchedAtText,
        done: true
      });
    }
    if (order.startedAt) {
      items.push({
        key: 'started',
        title: '跑腿员开始服务',
        timeText: order.startedAtText,
        done: true
      });
    }
    items.push({
      key: 'canceled',
      title: '订单已取消',
      timeText: order.canceledAtText,
      canceled: true,
      last: true
    });
    return items;
  }

  items.push({
    key: 'dispatched',
    title: '已分配跑腿员',
    timeText: order.dispatchedAt ? order.dispatchedAtText : '等待客服派单',
    done: Boolean(order.dispatchedAt),
    current: order.status === 'assigned'
  });

  items.push({
    key: 'started',
    title: '跑腿员开始服务',
    timeText: order.startedAt ? order.startedAtText : '等待开始服务',
    done: Boolean(order.startedAt),
    current: order.status === 'running'
  });

  items.push({
    key: 'completed',
    title: '订单完成',
    timeText: order.completedAt ? order.completedAtText : '等待完成',
    done: order.status === 'completed',
    last: true
  });

  return items;
}

function buildMap(order) {
  const hasPoint = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng);
  const markers = [];

  if (hasPoint(order.pickupLat, order.pickupLng)) {
    markers.push({
      id: 1,
      latitude: order.pickupLat,
      longitude: order.pickupLng,
      title: '取件点',
      callout: {
        content: '取件点',
        color: '#1D2837',
        fontSize: 11,
        borderRadius: 6,
        padding: 6,
        display: 'ALWAYS'
      }
    });
  }

  if (hasPoint(order.deliveryLat, order.deliveryLng)) {
    markers.push({
      id: 2,
      latitude: order.deliveryLat,
      longitude: order.deliveryLng,
      title: '送达点',
      callout: {
        content: '送达点',
        color: '#1D2837',
        fontSize: 11,
        borderRadius: 6,
        padding: 6,
        display: 'ALWAYS'
      }
    });
  }

  const polyline = markers.length === 2
    ? [{
      points: markers.map((marker) => ({
        latitude: marker.latitude,
        longitude: marker.longitude
      })),
      color: '#FF6B35',
      width: 5,
      arrowLine: true
    }]
    : [];

  const center = markers.length
    ? (markers.length === 1
      ? { latitude: markers[0].latitude, longitude: markers[0].longitude }
      : {
        latitude: (markers[0].latitude + markers[1].latitude) / 2,
        longitude: (markers[0].longitude + markers[1].longitude) / 2
      })
    : null;

  return {
    hasRoute: markers.length > 0,
    hasPickupPoint: hasPoint(order.pickupLat, order.pickupLng),
    hasDeliveryPoint: hasPoint(order.deliveryLat, order.deliveryLng),
    mapMarkers: markers,
    mapPolyline: polyline,
    mapPoints: markers.map((marker) => ({
      latitude: marker.latitude,
      longitude: marker.longitude
    })),
    mapCenter: center
  };
}

Page({
  data: {
    orderId: 0,
    loading: true,
    error: '',
    order: null,
    timeline: [],
    cancelable: false,
    hasRoute: false,
    hasPickupPoint: false,
    hasDeliveryPoint: false,
    mapMarkers: [],
    mapPolyline: [],
    mapPoints: [],
    mapCenter: null
  },

  onLoad(options) {
    const orderId = options && options.id ? Number(options.id) : 0;
    if (!orderId) {
      this.setData({ loading: false, error: '订单编号缺失' });
      return;
    }
    this.setData({ orderId });
    this.loadOrder();
  },

  onShow() {
    if (this._loaded) {
      this.loadOrder({ silent: true });
    }
  },

  onPullDownRefresh() {
    this.loadOrder({ silent: true }).finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  async loadOrder(options = {}) {
    const silent = Boolean(options.silent);
    if (!silent) {
      this.setData({ loading: true, error: '' });
    }

    try {
      const userId = encodeURIComponent(app.getUserId());
      const payload = await request(`/api/orders/${this.data.orderId}?userId=${userId}`);
      const order = enrichOrder(payload.order);
      this._loaded = true;
      this.setData(Object.assign({
        order,
        timeline: buildTimeline(order),
        cancelable: order.status === 'pending' || order.status === 'assigned',
        loading: false,
        error: ''
      }, buildMap(order)));
    } catch (error) {
      if (!silent) {
        this.setData({
          loading: false,
          error: error.message
        });
      }
    }
  },

  retry() {
    this.loadOrder();
  },

  copyOrderNo() {
    const order = this.data.order;
    if (!order) return;
    wx.setClipboardData({
      data: order.orderNo,
      success: () => wx.showToast({ title: '订单号已复制', icon: 'none' })
    });
  },

  callRunner() {
    const order = this.data.order;
    if (!order || !order.runnerPhone) return;
    wx.makePhoneCall({
      phoneNumber: order.runnerPhone,
      fail: () => {}
    });
  },

  openLocation(event) {
    const type = event.currentTarget.dataset.type === 'delivery' ? 'delivery' : 'pickup';
    const order = this.data.order;
    if (!order) return;

    const latitude = type === 'pickup' ? order.pickupLat : order.deliveryLat;
    const longitude = type === 'pickup' ? order.pickupLng : order.deliveryLng;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      wx.showToast({ title: '这一单没有地图定位', icon: 'none' });
      return;
    }

    wx.openLocation({
      latitude,
      longitude,
      name: type === 'pickup' ? '取件地址' : '送达地址',
      address: type === 'pickup' ? order.pickupAddress : order.deliveryAddress,
      scale: 18
    });
  },

  contactSupport() {
    wx.showModal({
      title: '联系客服',
      content: '客服微信：qingpao_service\n服务时间：09:00 - 22:00',
      confirmText: '复制微信',
      cancelText: '关闭',
      success: (result) => {
        if (!result.confirm) return;
        wx.setClipboardData({
          data: 'qingpao_service',
          success: () => wx.showToast({ title: '客服微信已复制', icon: 'none' })
        });
      }
    });
  },

  cancelOrder() {
    const order = this.data.order;
    if (!order || !this.data.cancelable) return;

    wx.showModal({
      title: '取消订单？',
      content: '取消后本次需求将结束且无法恢复，确定要取消吗？',
      confirmText: '确认取消',
      confirmColor: '#d9534f',
      cancelText: '再想想',
      success: async (result) => {
        if (!result.confirm) return;
        wx.showLoading({ title: '正在取消', mask: true });
        try {
          await request(`/api/orders/${order.id}/cancel`, {
            method: 'POST',
            data: { userId: app.getUserId() }
          });
          wx.hideLoading();
          wx.showToast({ title: '订单已取消', icon: 'none' });
          await this.loadOrder({ silent: true });
        } catch (error) {
          wx.hideLoading();
          wx.showToast({ title: error.message, icon: 'none', duration: 2200 });
        }
      }
    });
  },

  goCreate() {
    // Replace the current detail page so repeatedly placing orders does not
    // grow the navigation stack toward WeChat's 10-page limit.
    wx.redirectTo({ url: '/pages/order-create/order-create' });
  }
});
