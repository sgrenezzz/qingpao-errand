'use strict';

const { request } = require('../../utils/request');
const { enrichService, formatMoney } = require('../../utils/format');

const app = getApp();

const TIME_OPTIONS = [
  '尽快安排（30 分钟内）',
  '1 小时内',
  '2 小时内',
  '今天内送达',
  '时间可协商'
];

const DESCRIPTION_HINTS = {
  帮我取: '例如：取件码 8-2-1234，从菜鸟驿站取一个快递，送到公司前台。',
  帮我送: '例如：一份文件从 2 栋前台送到 8 栋 1203，收件人王先生。',
  帮我买: '例如：在楼下便利店买一瓶水和一包纸巾，垫付费用见小票。',
  代排队: '例如：帮我在餐厅取号排队，2 人桌，到号后电话通知我。',
  打印代办: '例如：打印身份证复印件 2 份，送到 3 栋 501。'
};

const DEFAULT_DESCRIPTION_HINT = '请描述你的具体需求，例如物品信息、取送要求、注意事项等';

Page({
  data: {
    services: [],
    loadingServices: true,
    loadError: '',
    selectedServiceId: 0,
    selectedService: null,
    serviceScrollInto: '',
    timeOptions: TIME_OPTIONS,
    timeIndex: 0,
    descriptionPlaceholder: DEFAULT_DESCRIPTION_HINT,
    submitting: false,
    // 服务价格：可直接在本页修改，保存后该服务所有新订单按新价格计算
    priceInput: '',
    priceDirty: false,
    savingPrice: false,
    canEditPrice: false,
    // 地图选点结果
    pickupLocation: null,
    deliveryLocation: null,
    mapMarkers: [],
    mapPolyline: [],
    mapPoints: [],
    mapCenter: null,
    showRouteMap: false,
    form: {
      pickupAddress: '',
      deliveryAddress: '',
      contactName: '',
      contactPhone: '',
      description: '',
      note: ''
    }
  },

  onLoad(options) {
    this.requestedServiceId = options && options.serviceId
      ? Number(options.serviceId)
      : 0;
    this.syncAccountFields();
    this.loadServices();
  },

  onShow() {
    this.setData({ canEditPrice: app.isLoggedIn() });
    this.syncAccountFields();
    if (this._loaded) {
      this.loadServices({ silent: true });
    }
  },

  // 登录后自动把联系人、手机号补进表单，避免重复输入
  syncAccountFields() {
    const user = app.getUserInfo();
    if (!app.isLoggedIn() || !user) return;
    const patch = {};
    if (!this.data.form.contactName && user.nickname) {
      patch['form.contactName'] = user.nickname;
    }
    if (!this.data.form.contactPhone && user.phone) {
      patch['form.contactPhone'] = user.phone;
    }
    if (Object.keys(patch).length) this.setData(patch);
  },

  async loadServices(options = {}) {
    const silent = Boolean(options.silent);
    if (!silent) {
      this.setData({ loadingServices: true, loadError: '' });
    }
    try {
      const payload = await request('/api/services');
      const services = (payload.services || []).map(enrichService);
      if (!services.length) {
        this.setData({
          services: [],
          loadingServices: false,
          loadError: '暂无可下单的服务，请稍后再试'
        });
        return;
      }

      this._loaded = true;
      this.setData({
        services,
        loadingServices: false,
        loadError: ''
      });

      // 静默刷新时保留当前选择，价格以服务端最新值为准
      const current = services.find((service) => service.id === this.data.selectedServiceId);
      const requested = this.requestedServiceId
        ? services.find((service) => service.id === this.requestedServiceId)
        : null;
      this.applySelectedService(requested || current || services[0]);
      this.requestedServiceId = 0;
    } catch (error) {
      if (!silent) {
        this.setData({
          loadingServices: false,
          loadError: error.message
        });
      }
    }
  },

  selectService(event) {
    const serviceId = Number(event.currentTarget.dataset.id);
    const selected = this.data.services.find((service) => service.id === serviceId);
    if (selected) {
      this.applySelectedService(selected);
    }
  },

  applySelectedService(service) {
    this.setData({
      selectedServiceId: service.id,
      selectedService: service,
      serviceScrollInto: `service-${service.id}`,
      priceInput: formatMoney(service.price),
      priceDirty: false,
      descriptionPlaceholder: DESCRIPTION_HINTS[service.name] || DEFAULT_DESCRIPTION_HINT
    });
  },

  onInput(event) {
    const field = event.currentTarget.dataset.field;
    if (!field) return;
    this.setData({
      [`form.${field}`]: event.detail.value
    });
  },

  onTimeChange(event) {
    this.setData({ timeIndex: Number(event.detail.value) });
  },

  /* ---------- 地图选点 ---------- */

  chooseLocation(event) {
    const type = event.currentTarget.dataset.type === 'delivery' ? 'delivery' : 'pickup';
    if (typeof wx.chooseLocation !== 'function') {
      wx.showToast({ title: '当前环境不支持地图选点，请手动填写地址', icon: 'none' });
      return;
    }

    wx.chooseLocation({
      success: (result) => {
        const latitude = Number(result.latitude);
        const longitude = Number(result.longitude);
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
          wx.showToast({ title: '没有取到坐标，请重新选点', icon: 'none' });
          return;
        }
        const location = {
          name: result.name || '',
          address: result.address || '',
          latitude,
          longitude
        };
        const label = location.name || location.address;
        const patch = {};

        if (type === 'pickup') {
          patch.pickupLocation = location;
          if (label) patch['form.pickupAddress'] = label;
        } else {
          patch.deliveryLocation = location;
          if (label) patch['form.deliveryAddress'] = label;
        }

        this.setData(patch, () => {
          this.refreshMap();
          wx.showToast({ title: type === 'pickup' ? '已选取件点' : '已选送达点', icon: 'none' });
        });
      },
      fail: (error) => {
        const message = String((error && error.errMsg) || '');
        if (message.includes('auth deny') || message.includes('authorize')) {
          wx.showModal({
            title: '需要位置权限',
            content: '开启位置权限后，才能在地图上选择取件和送达位置。',
            confirmText: '去开启',
            cancelText: '手动填写',
            success: (result) => {
              if (result.confirm) wx.openSetting({});
            }
          });
          return;
        }
        if (message.includes('cancel')) return;
        wx.showModal({
          title: '地图选点不可用',
          content: '当前小程序还没有开通地图选点能力。可以先把地址手动填清楚，提交后客服会电话确认。',
          showCancel: false,
          confirmText: '手动填写'
        });
      }
    });
  },

  clearLocation(event) {
    const type = event.currentTarget.dataset.type === 'delivery' ? 'delivery' : 'pickup';
    const patch = type === 'pickup'
      ? { pickupLocation: null }
      : { deliveryLocation: null };
    this.setData(patch, () => this.refreshMap());
  },

  openLocation(event) {
    const type = event.currentTarget.dataset.type === 'delivery' ? 'delivery' : 'pickup';
    const location = type === 'pickup' ? this.data.pickupLocation : this.data.deliveryLocation;
    if (!location) {
      wx.showToast({ title: '还没有在地图上选点', icon: 'none' });
      return;
    }
    wx.openLocation({
      latitude: location.latitude,
      longitude: location.longitude,
      name: location.name || (type === 'pickup' ? '取件地址' : '送达地址'),
      address: location.address || '',
      scale: 18
    });
  },

  openFullRoute() {
    const { pickupLocation, deliveryLocation } = this.data;
    const target = pickupLocation || deliveryLocation;
    if (!target) {
      wx.showToast({ title: '还没有在地图上选点', icon: 'none' });
      return;
    }
    wx.openLocation({
      latitude: target.latitude,
      longitude: target.longitude,
      name: target.name || '跑腿路线',
      address: target.address || '',
      scale: 16
    });
  },

  refreshMap() {
    const { pickupLocation, deliveryLocation } = this.data;
    const markers = [];

    if (pickupLocation) {
      markers.push({
        id: 1,
        latitude: pickupLocation.latitude,
        longitude: pickupLocation.longitude,
        title: '取件点',
        callout: {
          content: `取件 · ${pickupLocation.name || '取件地址'}`,
          color: '#1D2837',
          fontSize: 11,
          borderRadius: 6,
          padding: 6,
          display: 'ALWAYS'
        }
      });
    }

    if (deliveryLocation) {
      markers.push({
        id: 2,
        latitude: deliveryLocation.latitude,
        longitude: deliveryLocation.longitude,
        title: '送达点',
        callout: {
          content: `送达 · ${deliveryLocation.name || '送达地址'}`,
          color: '#1D2837',
          fontSize: 11,
          borderRadius: 6,
          padding: 6,
          display: 'ALWAYS'
        }
      });
    }

    const polyline = pickupLocation && deliveryLocation
      ? [{
        points: [
          { latitude: pickupLocation.latitude, longitude: pickupLocation.longitude },
          { latitude: deliveryLocation.latitude, longitude: deliveryLocation.longitude }
        ],
        color: '#FF6B35',
        width: 5,
        arrowLine: true
      }]
      : [];

    const center = pickupLocation && deliveryLocation
      ? {
        latitude: (pickupLocation.latitude + deliveryLocation.latitude) / 2,
        longitude: (pickupLocation.longitude + deliveryLocation.longitude) / 2
      }
      : (pickupLocation || deliveryLocation
        ? { latitude: (pickupLocation || deliveryLocation).latitude, longitude: (pickupLocation || deliveryLocation).longitude }
        : null);

    this.setData({
      mapMarkers: markers,
      mapPolyline: polyline,
      mapPoints: markers.map((marker) => ({
        latitude: marker.latitude,
        longitude: marker.longitude
      })),
      mapCenter: center,
      showRouteMap: markers.length > 0
    });
  },

  /* ---------- 价格修改 ---------- */

  promptPriceLogin() {
    wx.showModal({
      title: '需要登录',
      content: '登录后才能修改服务价格，价格会保存到账号并立即生效。',
      confirmText: '去登录',
      cancelText: '稍后再说',
      success: (result) => {
        if (!result.confirm) return;
        const pages = getCurrentPages();
        const current = pages.length ? pages[pages.length - 1].route : '';
        const redirect = current ? `?redirect=${encodeURIComponent('/' + current)}` : '';
        wx.navigateTo({ url: `/pages/login/login${redirect}` });
      }
    });
  },

  onPriceInput(event) {
    const value = String(event.detail.value || '');
    const service = this.data.selectedService;
    const parsed = Number(value);
    this.setData({
      priceInput: value,
      priceDirty: !service || !Number.isFinite(parsed) || parsed !== service.price
    });
  },

  stepPrice(event) {
    if (!this.data.canEditPrice) {
      this.promptPriceLogin();
      return;
    }
    const delta = Number(event.currentTarget.dataset.step) || 0;
    const current = Number(this.data.priceInput);
    const base = Number.isFinite(current) ? current : 0;
    const next = Math.min(9999, Math.max(0, Math.round((base + delta) * 100) / 100));
    const service = this.data.selectedService;
    this.setData({
      priceInput: formatMoney(next),
      priceDirty: !service || next !== service.price
    });
  },

  resetPrice() {
    const service = this.data.selectedService;
    if (!service) return;
    this.setData({ priceInput: formatMoney(service.price), priceDirty: false });
  },

  async savePrice() {
    if (this.data.savingPrice) return;
    if (!this.data.canEditPrice) {
      this.promptPriceLogin();
      return;
    }
    const service = this.data.selectedService;
    if (!service) {
      wx.showToast({ title: '请先选择服务', icon: 'none' });
      return;
    }

    const price = Math.round(Number(this.data.priceInput) * 100) / 100;
    if (!Number.isFinite(price) || price < 0 || price > 9999) {
      wx.showToast({ title: '请输入 0 - 9999 之间的价格', icon: 'none' });
      return;
    }
    if (price === service.price) {
      this.setData({ priceDirty: false });
      return;
    }

    this.setData({ savingPrice: true });
    try {
      const payload = await request(`/api/services/${service.id}/price`, {
        method: 'PUT',
        data: { price }
      });
      const saved = enrichService(payload.service || Object.assign({}, service, { price }));
      const services = this.data.services.map((item) => (item.id === saved.id ? saved : item));
      this.setData({
        services,
        selectedService: saved,
        selectedServiceId: saved.id,
        priceInput: formatMoney(saved.price),
        priceDirty: false,
        savingPrice: false
      });
      wx.showToast({ title: `已改为 ¥${formatMoney(saved.price)} 起`, icon: 'none' });
    } catch (error) {
      this.setData({ savingPrice: false });
      wx.showToast({ title: error.message, icon: 'none', duration: 2500 });
    }
  },

  /* ---------- 提交 ---------- */

  async submitOrder() {
    if (this.data.submitting) return;
    if (!app.requireLogin('登录后会自动保存你的下单记录，方便随时查看进度。')) return;

    const service = this.data.selectedService;
    if (!service) {
      wx.showToast({ title: '请先选择服务', icon: 'none' });
      return;
    }
    if (this.data.priceDirty) {
      wx.showToast({ title: '价格还没保存，请先点「保存价格」', icon: 'none' });
      return;
    }

    const pickupAddress = this.data.form.pickupAddress.trim();
    const deliveryAddress = this.data.form.deliveryAddress.trim();
    const contactName = this.data.form.contactName.trim();
    const contactPhone = this.data.form.contactPhone.trim();
    const description = this.data.form.description.trim();
    const note = this.data.form.note.trim();

    if (pickupAddress.length < 2) {
      wx.showToast({ title: '请填写起点地址', icon: 'none' });
      return;
    }
    if (deliveryAddress.length < 2) {
      wx.showToast({ title: '请填写终点地址', icon: 'none' });
      return;
    }
    if (!contactName) {
      wx.showToast({ title: '请填写联系人', icon: 'none' });
      return;
    }
    if (!/^1[3-9]\d{9}$/.test(contactPhone)) {
      wx.showToast({ title: '请填写正确的手机号', icon: 'none' });
      return;
    }
    if (description.length < 2) {
      wx.showToast({ title: '请简单描述一下需求', icon: 'none' });
      return;
    }

    const { pickupLocation, deliveryLocation } = this.data;
    const data = {
      userId: app.getUserId(),
      serviceId: service.id,
      pickupAddress,
      deliveryAddress,
      contactName,
      contactPhone,
      expectedTime: TIME_OPTIONS[this.data.timeIndex],
      description,
      note
    };
    if (pickupLocation) {
      data.pickupLat = pickupLocation.latitude;
      data.pickupLng = pickupLocation.longitude;
    }
    if (deliveryLocation) {
      data.deliveryLat = deliveryLocation.latitude;
      data.deliveryLng = deliveryLocation.longitude;
    }

    this.setData({ submitting: true });

    try {
      const payload = await request('/api/orders', { method: 'POST', data });

      this.setData({ submitting: false });
      const order = payload.order;
      wx.showModal({
        title: '需求已提交',
        content: '客服会尽快联系你确认需求并安排跑腿员，请保持电话畅通。',
        showCancel: false,
        confirmText: '查看订单',
        success: () => {
          wx.redirectTo({
            url: `/pages/order-detail/order-detail?id=${order.id}`
          });
        }
      });
    } catch (error) {
      this.setData({ submitting: false });
      wx.showToast({ title: error.message, icon: 'none', duration: 2500 });
    }
  }
});
