'use strict';

(() => {
  const TOKEN_KEY = 'qp_admin_token';
  const EXPIRES_KEY = 'qp_admin_expiresAt';
  const USER_KEY = 'qp_admin_username';

  const storedToken = localStorage.getItem(TOKEN_KEY);
  const storedExpiry = localStorage.getItem(EXPIRES_KEY);
  if (!storedToken || (storedExpiry && Date.parse(storedExpiry) <= Date.now())) {
    clearSession();
    window.location.replace('/admin/?expired=1');
    return;
  }

  const STATUS = {
    pending: {
      label: '待派单',
      tone: 'warning',
      icon: '待',
      color: '#d98314',
      soft: '#fff5e5',
      drawerTitle: '等待派单',
      drawerDesc: '请尽快为客户分配跑腿员'
    },
    assigned: {
      label: '已派单',
      tone: 'info',
      icon: '派',
      color: '#3678d3',
      soft: '#edf4ff',
      drawerTitle: '已安排跑腿员',
      drawerDesc: '跑腿员准备前往服务地点'
    },
    running: {
      label: '服务中',
      tone: 'primary',
      icon: '跑',
      color: '#ff6b35',
      soft: '#fff1ea',
      drawerTitle: '正在服务',
      drawerDesc: '跑腿员正在处理本次需求'
    },
    completed: {
      label: '已完成',
      tone: 'success',
      icon: '成',
      color: '#1f9d68',
      soft: '#e9f8f1',
      drawerTitle: '订单已完成',
      drawerDesc: '本次服务已顺利结束'
    },
    canceled: {
      label: '已取消',
      tone: 'muted',
      icon: '止',
      color: '#8d96a4',
      soft: '#f1f3f6',
      drawerTitle: '订单已取消',
      drawerDesc: '本次需求已结束'
    }
  };

  const VIEW_META = {
    dashboard: { title: '工作台', subtitle: '掌握今天的跑腿需求' },
    orders: { title: '订单管理', subtitle: '查看、派单并跟进每一笔需求' },
    services: { title: '服务管理', subtitle: '维护小程序中展示的服务项目' }
  };

  const FILTERS = [
    { key: 'all', label: '全部' },
    { key: 'pending', label: '待派单' },
    { key: 'assigned', label: '已派单' },
    { key: 'running', label: '服务中' },
    { key: 'completed', label: '已完成' },
    { key: 'canceled', label: '已取消' }
  ];

  const ICONS = {
    inbox: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z"/><path d="M3 8h18M8 13h8"/></svg>',
    bike: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M9 17.5h5.5L11 7H8M14.5 17.5 17 8h3M12 7h5"/></svg>',
    calendar: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4.5 4.5L19 6.5"/></svg>',
    clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    user: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
    search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 3h3l1.5 4-2 1.4a15 15 0 0 0 6.5 6.5l1.4-2 4 1.5v3A2.6 2.6 0 0 1 18.4 20 15.4 15.4 0 0 1 4 5.6 2.6 2.6 0 0 1 6.6 3Z"/></svg>',
    alert: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2.8 20h18.4L12 3Z"/><path d="M12 9v5M12 17.5v.1"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    route: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h3a3 3 0 0 0 3-3V9a3 3 0 0 1 3-3"/></svg>'
  };

  const viewRoot = document.getElementById('viewRoot');
  const modalRoot = document.getElementById('modalRoot');
  const confirmRoot = document.getElementById('confirmRoot');
  const toastRoot = document.getElementById('toastRoot');
  const pageTitle = document.getElementById('pageTitle');
  const pageSubtitle = document.getElementById('pageSubtitle');

  const state = {
    token: storedToken,
    username: localStorage.getItem(USER_KEY) || '管理员',
    view: 'dashboard',
    stats: null,
    orders: [],
    pendingPreview: [],
    services: [],
    filter: 'all',
    search: '',
    loadSequence: 0
  };

  let lastFocusedElement = null;
  let activeConfirm = null;

  const EMPTY_STATS = {
    orders: {
      pending: 0,
      assigned: 0,
      running: 0,
      completed: 0,
      canceled: 0,
      active: 0,
      today: 0,
      todayCompleted: 0
    },
    services: { total: 0, active: 0 }
  };

  init();

  function init() {
    updateClockDate();
    updateAdminIdentity();
    bindEvents();
    setView('dashboard');
  }

  function bindEvents() {
    document.addEventListener('click', handleDocumentClick);
    document.addEventListener('submit', handleDocumentSubmit);
    document.addEventListener('input', handleDocumentInput);
    document.addEventListener('keydown', handleDocumentKeydown);

    confirmRoot.addEventListener('click', (event) => {
      const button = event.target.closest('[data-confirm]');
      if (button) {
        settleConfirm(button.dataset.confirm === 'yes');
        return;
      }
      if (event.target.classList.contains('confirm-overlay')) {
        settleConfirm(false);
      }
    });
  }

  /* ---------- API & auth ---------- */
  async function api(path, options = {}) {
    const headers = { Accept: 'application/json' };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (state.token) {
      headers.Authorization = `Bearer ${state.token}`;
      // 反向代理可能丢弃 Authorization，再带一份自定义头兜底。
      headers['X-Auth-Token'] = state.token;
    }

    let response;
    try {
      response = await fetch(`/api${path}`, {
        method: options.method || 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined
      });
    } catch {
      throw new Error('无法连接服务器，请检查网络后重试');
    }

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (response.status === 401) {
      clearSession();
      window.location.replace('/admin/?expired=1');
      throw new Error('登录已过期，请重新登录');
    }

    if (!response.ok) {
      const message = payload && payload.error && payload.error.message
        ? payload.error.message
        : '操作失败，请稍后再试';
      throw new Error(message);
    }

    return payload || {};
  }

  function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(EXPIRES_KEY);
    localStorage.removeItem(USER_KEY);
  }

  function logout() {
    clearSession();
    window.location.replace('/admin/');
  }

  /* ---------- Navigation ---------- */
  async function setView(view, options = {}) {
    if (!VIEW_META[view]) return;

    state.view = view;
    if (view === 'orders') {
      state.filter = options.filter || 'all';
      state.search = options.search || '';
    }

    updateChrome();
    closeSidebar();
    window.scrollTo({ top: 0, behavior: 'auto' });
    await loadView();
  }

  function updateChrome() {
    const meta = VIEW_META[state.view] || VIEW_META.dashboard;
    pageTitle.textContent = meta.title;
    pageSubtitle.textContent = meta.subtitle;
    document.title = `${meta.title} · 轻跑派单后台`;

    document.querySelectorAll('.nav-item[data-view]').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.view === state.view);
    });
  }

  function updateAdminIdentity() {
    const name = state.username || '管理员';
    const initial = Array.from(name)[0] || '管';
    document.getElementById('topAdminName').textContent = name;
    document.getElementById('sidebarAdminName').textContent = name;
    document.querySelectorAll('.sidebar-account .avatar, .user-chip .avatar').forEach((avatar) => {
      avatar.textContent = initial;
    });
  }

  function updateClockDate() {
    const now = new Date();
    const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    document.getElementById('currentDate').textContent =
      `${now.getMonth() + 1}月${now.getDate()}日 · ${weekdays[now.getDay()]}`;
  }

  function openSidebar() {
    document.body.classList.add('sidebar-open');
  }

  function closeSidebar() {
    document.body.classList.remove('sidebar-open');
  }

  /* ---------- Data loading ---------- */
  async function loadView() {
    const sequence = ++state.loadSequence;
    const view = state.view;
    showSkeleton(view);

    try {
      if (view === 'dashboard') {
        const [statsPayload, ordersPayload] = await Promise.all([
          api('/admin/stats'),
          api('/admin/orders?status=pending&limit=6')
        ]);
        if (sequence !== state.loadSequence) return;
        state.stats = statsPayload.stats;
        state.pendingPreview = ordersPayload.orders;
        updatePendingBadge();
        renderDashboard();
        return;
      }

      if (view === 'orders') {
        const params = new URLSearchParams({ limit: '200' });
        if (state.filter !== 'all') params.set('status', state.filter);
        if (state.search) params.set('search', state.search);

        const [statsPayload, ordersPayload] = await Promise.all([
          api('/admin/stats'),
          api(`/admin/orders?${params.toString()}`)
        ]);
        if (sequence !== state.loadSequence) return;
        state.stats = statsPayload.stats;
        state.orders = ordersPayload.orders;
        updatePendingBadge();
        renderOrders();
        return;
      }

      if (view === 'services') {
        const [statsPayload, servicesPayload] = await Promise.all([
          api('/admin/stats'),
          api('/admin/services')
        ]);
        if (sequence !== state.loadSequence) return;
        state.stats = statsPayload.stats;
        state.services = servicesPayload.services;
        updatePendingBadge();
        renderServices();
      }
    } catch (error) {
      if (sequence !== state.loadSequence) return;
      if (error.message.includes('登录已过期')) return;
      renderError(error.message);
      toast(error.message, 'error');
    }
  }

  function updatePendingBadge() {
    const badge = document.getElementById('navPendingCount');
    const pending = state.stats ? state.stats.orders.pending : 0;
    badge.textContent = String(pending);
    badge.hidden = pending <= 0;
  }

  function showSkeleton(view) {
    if (view === 'services') {
      viewRoot.innerHTML = `
        <div class="view-loading">
          <div class="skeleton" style="height: 52px"></div>
          <div class="service-admin-grid">
            ${Array.from({ length: 4 }).map(() => '<div class="skeleton" style="height: 210px"></div>').join('')}
          </div>
        </div>`;
      return;
    }

    if (view === 'orders') {
      viewRoot.innerHTML = `
        <div class="view-loading">
          <div class="skeleton" style="height: 64px"></div>
          ${Array.from({ length: 4 }).map(() => '<div class="skeleton skeleton-row"></div>').join('')}
        </div>`;
      return;
    }

    viewRoot.innerHTML = `
      <div class="view-loading">
        <div class="skeleton skeleton-hero"></div>
        <div class="skeleton-grid">
          ${Array.from({ length: 4 }).map(() => '<div class="skeleton skeleton-stat"></div>').join('')}
        </div>
        <div class="skeleton skeleton-row"></div>
        <div class="skeleton skeleton-row"></div>
      </div>`;
  }

  function renderError(message) {
    viewRoot.innerHTML = `
      <section class="error-panel">
        <div class="error-icon">${ICONS.alert}</div>
        <h2>数据暂时加载失败</h2>
        <p>${esc(message || '请稍后重试')}</p>
        <button class="btn btn-primary" type="button" data-action="refresh">重新加载</button>
      </section>`;
  }

  /* ---------- Dashboard ---------- */
  function renderDashboard() {
    const stats = state.stats || EMPTY_STATS;
    const counts = stats.orders;
    const pendingOrders = state.pendingPreview;
    const totalOrders = sumStatusCounts(counts);
    const greeting = getGreeting();
    const hasPending = counts.pending > 0;

    const queueHtml = pendingOrders.length
      ? `<div class="queue-list">${pendingOrders.map(renderQueueItem).join('')}</div>`
      : `<div class="empty-state">
          <div class="empty-icon">${ICONS.check}</div>
          <h3>待派单队列已清空</h3>
          <p>所有客户需求都已有跑腿员跟进，继续保持。</p>
        </div>`;

    const serviceCard = `
      <div class="service-mini-card">
        <div class="service-mini-icon">服</div>
        <div class="service-mini-copy">
          <strong>服务展示项目</strong>
          <span>${stats.services.active} 项上线 · 共 ${stats.services.total} 项</span>
        </div>
        <button class="btn btn-subtle" type="button" data-action="go-services">管理</button>
      </div>`;

    viewRoot.innerHTML = `
      <section class="hero-card">
        <div class="hero-content">
          <span class="hero-kicker"><span class="hero-live"></span> 今日运营概览</span>
          <h2>${greeting}，${esc(state.username)}。<br>${hasPending ? `有 <em>${counts.pending}</em> 个需求等待安排。` : '今天的需求都已安排妥当。'}</h2>
          <p>${hasPending ? '及时分配跑腿员，让每一位客户的等待都有回应。' : '每一次托付都值得被认真对待，辛苦保持这份节奏。'}</p>
          <div class="hero-actions">
            <button class="btn btn-light" type="button" data-action="${hasPending ? 'go-pending' : 'go-orders'}">
              ${hasPending ? `处理待派单 <span class="btn-count">${counts.pending}</span>` : '查看全部订单'}
            </button>
            <button class="btn btn-ghost-light" type="button" data-action="go-services">管理服务</button>
          </div>
        </div>
        <div class="hero-visual" aria-hidden="true">
          <span class="hero-orbit orbit-one"></span>
          <span class="hero-orbit orbit-two"></span>
          <div class="hero-ticket">
            <div class="hero-ticket-top">
              <span><i class="live-dot"></i> 今日待办</span>
              <span>人工跟进</span>
            </div>
            <div class="hero-ticket-body">
              <div class="hero-ticket-icon">跑</div>
              <div class="hero-ticket-copy">
                <strong>同城跑腿 · 人工派单</strong>
                <small>平均 30 分钟响应</small>
              </div>
              <span class="hero-ticket-price">${counts.active} 单</span>
            </div>
            <div class="hero-ticket-route">
              <span></span><i></i> 服务进行中
            </div>
          </div>
        </div>
      </section>

      <div class="stats-grid">
        ${statCard({
          label: '待派单',
          value: counts.pending,
          foot: hasPending ? '需要立即处理' : '暂无待处理需求',
          tone: 'warning',
          iconName: 'inbox'
        })}
        ${statCard({
          label: '服务中',
          value: counts.active,
          foot: `${counts.assigned} 已派单 · ${counts.running} 服务中`,
          tone: 'info',
          iconName: 'bike'
        })}
        ${statCard({
          label: '今日订单',
          value: counts.today,
          foot: '今日新增客户需求',
          tone: 'orange',
          iconName: 'calendar'
        })}
        ${statCard({
          label: '今日完成',
          value: counts.todayCompleted,
          foot: counts.today > 0 ? `${Math.round((counts.todayCompleted / counts.today) * 100)}% 当日完成率` : '今日暂无完成订单',
          tone: 'success',
          iconName: 'check'
        })}
      </div>

      <div class="dashboard-grid">
        <section class="panel">
          <div class="panel-head">
            <div>
              <h2>待派单队列</h2>
              <p>按下单时间排序，优先处理等待最久的需求</p>
            </div>
            <button class="btn btn-link panel-link" type="button" data-action="go-pending">查看全部</button>
          </div>
          <div class="panel-body">${queueHtml}</div>
          ${pendingOrders.length ? `<div class="panel-footer">
            <button class="btn btn-primary" type="button" data-action="go-pending">处理全部待派单</button>
          </div>` : ''}
        </section>

        <section class="panel status-panel">
          <div class="panel-head">
            <div>
              <h2>订单状态分布</h2>
              <p>累计 ${totalOrders} 笔订单</p>
            </div>
          </div>
          <div class="panel-body">
            <div class="distribution">
              ${distributionRows(counts, totalOrders)}
            </div>
            ${serviceCard}
          </div>
        </section>
      </div>`;
  }

  function statCard({ label, value, foot, tone, iconName }) {
    return `
      <article class="stat-card tone-${tone}">
        <div class="stat-top">
          <span class="stat-label">${label}</span>
          <span class="stat-icon">${ICONS[iconName] || ICONS.inbox}</span>
        </div>
        <div class="stat-value">${value}<small>单</small></div>
        <p class="stat-foot">${esc(foot)}</p>
      </article>`;
  }

  function renderQueueItem(order) {
    return `
      <div class="queue-item">
        <div class="queue-icon" style="background:${safeColor(order.serviceColor)}">${esc(order.serviceIcon)}</div>
        <div class="queue-main">
          <div class="queue-head">
            <strong>${esc(order.serviceName)} · ${esc(order.contactName)}</strong>
            <span>${esc(order.expectedTime)}</span>
          </div>
          <div class="queue-route">
            <i></i><em>${esc(order.pickupAddress)}</em>
            <span>→</span>
            <i></i><em>${esc(order.deliveryAddress)}</em>
          </div>
        </div>
        <div class="queue-side">
          <span class="queue-time">${formatRelative(order.createdAt)}</span>
          <button class="btn btn-sm btn-primary" type="button" data-action="open-dispatch" data-id="${order.id}">派单</button>
        </div>
      </div>`;
  }

  function distributionRows(counts, total) {
    const rows = [
      { key: 'pending', label: '待派单', color: '#d98314' },
      { key: 'assigned', label: '已派单', color: '#3678d3' },
      { key: 'running', label: '服务中', color: '#ff6b35' },
      { key: 'completed', label: '已完成', color: '#1f9d68' },
      { key: 'canceled', label: '已取消', color: '#aeb5bf' }
    ];

    return rows.map((row) => {
      const count = counts[row.key] || 0;
      const percentage = total > 0 ? Math.round((count / total) * 100) : 0;
      return `
        <div class="dist-row">
          <div class="dist-row-head">
            <span><i style="background:${row.color}"></i>${row.label}</span>
            <b>${count}</b>
          </div>
          <div class="dist-track">
            <div class="dist-fill" style="width:${percentage}%;background:${row.color}"></div>
          </div>
        </div>`;
    }).join('');
  }

  function sumStatusCounts(counts) {
    return ['pending', 'assigned', 'running', 'completed', 'canceled']
      .reduce((total, status) => total + (Number(counts[status]) || 0), 0);
  }

  function getGreeting() {
    const hour = new Date().getHours();
    if (hour < 6) return '夜深了';
    if (hour < 11) return '早上好';
    if (hour < 14) return '中午好';
    if (hour < 18) return '下午好';
    return '晚上好';
  }

  /* ---------- Orders ---------- */
  function renderOrders() {
    const stats = state.stats || EMPTY_STATS;
    const counts = stats.orders;
    const allCount = sumStatusCounts(counts);
    const filterMeta = FILTERS.find((item) => item.key === state.filter) || FILTERS[0];
    const orders = state.orders;

    const tabs = FILTERS.map((filter) => {
      const count = filter.key === 'all' ? allCount : counts[filter.key] || 0;
      return `
        <button class="filter-tab ${state.filter === filter.key ? 'is-active' : ''}" type="button"
          data-filter="${filter.key}">
          ${filter.label}<span>${count}</span>
        </button>`;
    }).join('');

    const listHtml = orders.length
      ? `<div class="order-list">${orders.map(renderOrderCard).join('')}</div>`
      : renderOrdersEmpty();

    const summaryLeft = state.search
      ? `搜索 “<strong>${esc(state.search)}</strong>” 找到 <strong>${orders.length}</strong> 条订单`
      : `<strong>${orders.length}</strong> 条${filterMeta.label}订单`;

    viewRoot.innerHTML = `
      <div class="toolbar">
        <div class="filter-tabs" role="tablist" aria-label="按订单状态筛选">${tabs}</div>
        <form class="search-form" data-form="orders-search" role="search">
          ${ICONS.search}
          <input name="search" value="${esc(state.search)}" placeholder="搜索订单号 / 姓名 / 手机号" aria-label="搜索订单">
          <button class="search-submit" type="submit" aria-label="提交搜索">${ICONS.arrow}</button>
        </form>
      </div>

      <div class="list-summary">
        <span>${summaryLeft}</span>
        ${state.search ? '<button type="button" data-action="clear-search">清除搜索</button>' : '<span>点击刷新获取最新数据</span>'}
      </div>

      ${listHtml}`;
  }

  function renderOrdersEmpty() {
    const filtering = state.search || state.filter !== 'all';
    return `
      <section class="panel">
        <div class="empty-state">
          <div class="empty-icon">${filtering ? ICONS.search : ICONS.inbox}</div>
          <h3>${filtering ? '没有找到匹配的订单' : '还没有客户下单'}</h3>
          <p>${filtering ? '试试调整筛选条件，或搜索其他关键词。' : '客户在小程序提交需求后，订单会出现在这里，点击刷新获取最新。'}</p>
          ${filtering ? '<button class="btn btn-subtle" type="button" data-action="reset-orders" style="margin-top: 16px">清空筛选</button>' : ''}
        </div>
      </section>`;
  }

  function renderOrderCard(order) {
    const meta = STATUS[order.status] || STATUS.pending;
    const quickAction = getQuickAction(order);
    return `
      <article class="order-card ${order.status === 'canceled' ? 'order-card-canceled' : ''}">
        <div class="order-service-icon" style="background:${safeColor(order.serviceColor)}">${esc(order.serviceIcon)}</div>
        <div class="order-body">
          <div class="order-heading">
            <div class="order-title-row">
              <h3>${esc(order.serviceName)}</h3>
              <span class="order-no">${esc(order.orderNo)}</span>
            </div>
            <span class="status-pill status-${meta.tone}">${meta.label}</span>
          </div>
          <div class="order-route">
            <span class="route-point"><i class="route-mark pick"></i><span>${esc(order.pickupAddress)}</span></span>
            <span class="route-separator">→</span>
            <span class="route-point"><i class="route-mark deliver"></i><span>${esc(order.deliveryAddress)}</span></span>
          </div>
          <div class="order-meta">
            <span>${ICONS.user}${esc(order.contactName)} · ${esc(order.contactPhone)}</span>
            <span>${ICONS.clock}${formatDateTime(order.createdAt)}</span>
            <span>${esc(order.expectedTime)}</span>
          </div>
        </div>
        <div class="order-side">
          <div class="order-price">¥${formatMoney(order.amount)}<small>预估</small></div>
          <div class="order-actions">
            <button class="btn btn-sm btn-subtle" type="button" data-action="open-order" data-id="${order.id}">详情</button>
            ${quickAction ? `<button class="btn btn-sm btn-primary" type="button" data-action="${quickAction.action}" data-id="${order.id}">${quickAction.label}</button>` : ''}
          </div>
        </div>
      </article>`;
  }

  function getQuickAction(order) {
    if (order.status === 'pending') return { action: 'open-dispatch', label: '派单' };
    if (order.status === 'assigned') return { action: 'start-order', label: '开始服务' };
    if (order.status === 'running') return { action: 'complete-order', label: '完成订单' };
    return null;
  }

  /* ---------- Services ---------- */
  function renderServices() {
    const stats = state.stats || EMPTY_STATS;
    const services = state.services;

    const cards = services.length
      ? services.map(renderServiceCard).join('')
      : `<section class="panel" style="grid-column:1/-1">
          <div class="empty-state">
            <div class="empty-icon">${ICONS.plus}</div>
            <h3>还没有服务项目</h3>
            <p>新增服务后，客户就能在小程序首页看到它。</p>
            <button class="btn btn-primary" type="button" data-action="add-service" style="margin-top:16px">新增第一个服务</button>
          </div>
        </section>`;

    viewRoot.innerHTML = `
      <div class="service-overview">
        <div>
          <h2>服务项目</h2>
          <p>共 ${services.length} 项服务，其中 ${stats.services.active} 项正在小程序中展示</p>
        </div>
        <button class="btn btn-primary" type="button" data-action="add-service">${ICONS.plus}新增服务</button>
      </div>
      <div class="service-admin-grid">${cards}</div>`;
  }

  function renderServiceCard(service) {
    const color = safeColor(service.color);
    return `
      <article class="service-admin-card ${service.active ? '' : 'is-inactive'}" style="--service-color:${color}">
        <div class="service-admin-head">
          <div class="service-admin-icon" style="background:${color}">${esc(service.icon)}</div>
          <div class="service-admin-title">
            <h3>${esc(service.name)}${service.badge ? `<span class="service-badge">${esc(service.badge)}</span>` : ''}</h3>
            <p>${esc(service.subtitle)}</p>
          </div>
        </div>
        <p class="service-admin-desc">${esc(service.description || '暂无详细说明')}</p>
        <div class="service-admin-foot">
          <div>
            <div class="service-price">¥${formatMoney(service.price)}<small>起</small></div>
            <div class="service-visibility" style="margin-top:6px">排序 ${service.sortOrder} · ${service.active ? '展示中' : '已下线'}</div>
          </div>
          <div class="service-admin-actions">
            <div class="service-visibility">
              <button class="switch ${service.active ? 'is-on' : ''}" type="button" data-action="toggle-service"
                data-id="${service.id}" aria-pressed="${service.active}"
                aria-label="${service.active ? '下线' : '上线'}${esc(service.name)}"></button>
            </div>
            <button class="btn btn-sm btn-edit" type="button" data-action="edit-service" data-id="${service.id}">编辑</button>
          </div>
        </div>
      </article>`;
  }

  /* ---------- Order detail drawer ---------- */
  async function openOrderDetail(id) {
    try {
      const payload = await api(`/admin/orders/${id}`);
      mountModal(renderOrderDrawer(payload.order), { drawer: true });
    } catch (error) {
      toast(error.message, 'error');
    }
  }

  function renderOrderDrawer(order) {
    const meta = STATUS[order.status] || STATUS.pending;
    const customerPhone = safePhone(order.contactPhone);
    const runnerPhone = safePhone(order.runnerPhone);
    const actions = [];

    if (order.status === 'pending') {
      actions.push('<button class="btn btn-danger" type="button" data-action="cancel-order" data-id="' + order.id + '">取消订单</button>');
      actions.push('<button class="btn btn-primary" type="button" data-action="open-dispatch" data-id="' + order.id + '">派单给跑腿员</button>');
    } else if (order.status === 'assigned') {
      actions.push('<button class="btn btn-danger" type="button" data-action="cancel-order" data-id="' + order.id + '">取消订单</button>');
      actions.push('<button class="btn btn-subtle" type="button" data-action="open-dispatch" data-id="' + order.id + '">改派</button>');
      actions.push('<button class="btn btn-primary" type="button" data-action="start-order" data-id="' + order.id + '">开始服务</button>');
    } else if (order.status === 'running') {
      actions.push('<button class="btn btn-danger" type="button" data-action="cancel-order" data-id="' + order.id + '">取消订单</button>');
      actions.push('<button class="btn btn-primary" type="button" data-action="complete-order" data-id="' + order.id + '">完成订单</button>');
    } else {
      actions.push('<button class="btn btn-subtle" type="button" data-action="close-modal">关闭</button>');
    }

    const runnerSection = order.runnerName
      ? `<div class="detail-section">
          <div class="detail-section-head"><h3>跑腿员</h3><span>人工分配</span></div>
          <div class="runner-box">
            <div class="runner-avatar">${esc(firstChar(order.runnerName))}</div>
            <div class="runner-copy">
              <strong>${esc(order.runnerName)}</strong>
              <span>${esc(order.runnerPhone)}</span>
            </div>
            <div class="runner-actions">
              <a class="tel-link" href="tel:${runnerPhone}">${ICONS.phone}拨打电话</a>
            </div>
          </div>
          ${order.adminNote ? `<div class="note-box">内部备注：${esc(order.adminNote)}</div>` : ''}
        </div>`
      : '';

    return `
      <div class="drawer" role="dialog" aria-modal="true" aria-labelledby="drawerTitle">
        <div class="drawer-head">
          <div>
            <h2 id="drawerTitle">订单详情</h2>
            <p>${esc(order.orderNo)}</p>
          </div>
          <button class="modal-close" type="button" data-action="close-modal" aria-label="关闭详情">${ICONS.close}</button>
        </div>

        <div class="drawer-body">
          <div class="drawer-status" style="border-color:${hexToRgba(meta.color, 0.2)}">
            <div class="drawer-status-icon" style="color:${meta.color};background:${meta.soft}">${meta.icon}</div>
            <div class="drawer-status-copy">
              <h3>${meta.drawerTitle}</h3>
              <p>${meta.drawerDesc}</p>
            </div>
            <span class="status-pill status-${meta.tone}">${meta.label}</span>
          </div>

          <div class="detail-section">
            <div class="detail-section-head">
              <h3>客户信息</h3>
              <a class="tel-link" href="tel:${customerPhone}">${ICONS.phone}拨打电话</a>
            </div>
            <div class="detail-grid">
              <div class="detail-item">
                <div class="detail-label">联系人</div>
                <div class="detail-value strong">${esc(order.contactName)}</div>
              </div>
              <div class="detail-item">
                <div class="detail-label">联系电话</div>
                <div class="detail-value mono">${esc(order.contactPhone)}</div>
              </div>
              <div class="detail-item">
                <div class="detail-label">期望时间</div>
                <div class="detail-value">${esc(order.expectedTime)}</div>
              </div>
              <div class="detail-item">
                <div class="detail-label">提交时间</div>
                <div class="detail-value">${formatFull(order.createdAt)}</div>
              </div>
            </div>
          </div>

          <div class="detail-section">
            <div class="detail-section-head">
              <h3>跑腿路线</h3>
              <span>${esc(order.serviceName)}</span>
            </div>
            <div class="route-panel">
              <div class="route-panel-row">
                <div class="route-panel-mark"><span class="route-panel-dot pick"></span><span class="route-panel-line"></span></div>
                <div class="route-panel-copy"><small>起点 / 取件地址</small><strong>${esc(order.pickupAddress)}</strong></div>
              </div>
              <div class="route-panel-row">
                <div class="route-panel-mark"><span class="route-panel-dot deliver"></span></div>
                <div class="route-panel-copy"><small>终点 / 送达地址</small><strong>${esc(order.deliveryAddress)}</strong></div>
              </div>
            </div>
          </div>

          <div class="detail-section">
            <div class="detail-section-head">
              <h3>需求说明</h3>
              <span>预估费用 ¥${formatMoney(order.amount)}</span>
            </div>
            <p class="description-box">${esc(order.description)}</p>
            ${order.note ? `<div class="note-box">客户备注：${esc(order.note)}</div>` : ''}
          </div>

          ${runnerSection}

          <div class="detail-section">
            <div class="detail-section-head"><h3>订单进度</h3><span>自动记录</span></div>
            ${renderTimeline(order)}
          </div>
        </div>

        <div class="drawer-footer">${actions.join('')}</div>
      </div>`;
  }

  function renderTimeline(order) {
    const items = [{ label: '需求已提交', time: order.createdAt, done: true }];

    if (order.status === 'canceled') {
      if (order.dispatchedAt) {
        items.push({ label: '已分配跑腿员', time: order.dispatchedAt, done: true });
      }
      if (order.startedAt) {
        items.push({ label: '跑腿员开始服务', time: order.startedAt, done: true });
      }
      items.push({ label: '订单已取消', time: order.canceledAt || order.updatedAt, canceled: true });
    } else {
      items.push({
        label: '已分配跑腿员',
        time: order.dispatchedAt,
        done: Boolean(order.dispatchedAt),
        current: order.status === 'assigned'
      });
      items.push({
        label: '跑腿员开始服务',
        time: order.startedAt,
        done: Boolean(order.startedAt),
        current: order.status === 'running'
      });
      items.push({
        label: '订单完成',
        time: order.completedAt,
        done: order.status === 'completed'
      });
    }

    return `<ol class="timeline">
      ${items.map((item) => {
        const classes = [
          'timeline-item',
          item.done ? 'is-done' : '',
          item.current ? 'is-current' : '',
          item.canceled ? 'is-canceled' : ''
        ].filter(Boolean).join(' ');
        return `
          <li class="${classes}">
            <div class="timeline-marker">
              <span class="timeline-dot"></span>
              <span class="timeline-line"></span>
            </div>
            <div class="timeline-copy">
              <strong>${item.label}</strong>
              <span>${item.time ? formatFull(item.time) : '等待处理'}</span>
            </div>
          </li>`;
      }).join('')}
    </ol>`;
  }

  /* ---------- Dispatch ---------- */
  async function openDispatchModal(id) {
    try {
      const payload = await api(`/admin/orders/${id}`);
      const order = payload.order;
      if (!['pending', 'assigned'].includes(order.status)) {
        toast('当前订单状态无法派单', 'error');
        return;
      }
      mountModal(renderDispatchModal(order));
    } catch (error) {
      toast(error.message, 'error');
    }
  }

  function renderDispatchModal(order) {
    const meta = STATUS[order.status] || STATUS.pending;
    const isReassign = order.status === 'assigned';
    return `
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="dispatchTitle">
        <div class="modal-head">
          <div class="modal-heading">
            <span class="kicker">人工派单</span>
            <h2 id="dispatchTitle">${isReassign ? '改派跑腿员' : '派单给跑腿员'}</h2>
            <p>确认跑腿员信息后，客户订单将标记为「已派单」。</p>
          </div>
          <button class="modal-close" type="button" data-action="close-modal" aria-label="关闭">${ICONS.close}</button>
        </div>

        <div class="modal-body">
          <div class="dispatch-summary">
            <div class="dispatch-summary-head">
              <strong>${esc(order.serviceName)} · ${esc(order.contactName)}</strong>
              <span class="status-pill status-${meta.tone}">${meta.label}</span>
            </div>
            <div class="route-panel">
              <div class="route-panel-row">
                <div class="route-panel-mark"><span class="route-panel-dot pick"></span><span class="route-panel-line"></span></div>
                <div class="route-panel-copy"><small>取件</small><strong>${esc(order.pickupAddress)}</strong></div>
              </div>
              <div class="route-panel-row">
                <div class="route-panel-mark"><span class="route-panel-dot deliver"></span></div>
                <div class="route-panel-copy"><small>送达</small><strong>${esc(order.deliveryAddress)}</strong></div>
              </div>
            </div>
            <div class="dispatch-summary-contact">
              <span>期望：${esc(order.expectedTime)}</span>
              <span>客户：${esc(order.contactName)} ${esc(order.contactPhone)}</span>
              <span>订单：${esc(order.orderNo)}</span>
            </div>
          </div>

          <form data-form="dispatch" data-order-id="${order.id}" novalidate>
            <div class="form-grid">
              <div class="form-field">
                <label for="runnerName">跑腿员姓名<span class="required-mark">*</span></label>
                <input id="runnerName" name="runnerName" maxlength="20" value="${esc(order.runnerName || '')}"
                  placeholder="例如：林师傅" data-autofocus required>
              </div>
              <div class="form-field">
                <label for="runnerPhone">手机号<span class="required-mark">*</span></label>
                <input id="runnerPhone" name="runnerPhone" type="tel" inputmode="numeric" maxlength="11"
                  value="${esc(order.runnerPhone || '')}" placeholder="11 位手机号" required>
              </div>
              <div class="form-field form-field-full">
                <label for="adminNote">内部备注</label>
                <textarea id="adminNote" name="adminNote" maxlength="200"
                  placeholder="可选，例如：客户要求先电话联系 / 优先配送">${esc(order.adminNote || '')}</textarea>
                <span class="form-hint">仅后台可见，不会展示给客户。</span>
              </div>
            </div>
            <div class="form-error" data-form-error hidden></div>
            <div class="modal-actions">
              <button class="btn btn-subtle" type="button" data-action="close-modal">取消</button>
              <button class="btn btn-primary" type="submit">${isReassign ? '确认改派' : '确认派单'}</button>
            </div>
          </form>
        </div>
      </div>`;
  }

  async function handleDispatchSubmit(form) {
    const formData = new FormData(form);
    const runnerName = String(formData.get('runnerName') || '').trim();
    const runnerPhone = String(formData.get('runnerPhone') || '').trim();
    const adminNote = String(formData.get('adminNote') || '').trim();

    if (!runnerName) {
      showFormError(form, '请填写跑腿员姓名');
      return;
    }
    if (!/^1[3-9]\d{9}$/.test(runnerPhone)) {
      showFormError(form, '请填写正确的 11 位手机号');
      return;
    }

    const submitButton = form.querySelector('[type="submit"]');
    setButtonBusy(submitButton, true, '正在派单…');
    clearFormError(form);

    try {
      const payload = await api(`/admin/orders/${form.dataset.orderId}/dispatch`, {
        method: 'POST',
        body: { runnerName, runnerPhone, adminNote }
      });
      closeModal();
      toast(`已派单给 ${payload.order.runnerName}`, 'success');
      await loadView();
    } catch (error) {
      showFormError(form, error.message);
      if (submitButton.isConnected) setButtonBusy(submitButton, false);
    }
  }

  /* ---------- Status transitions ---------- */
  async function updateOrderStatus(id, status, successMessage, options = {}) {
    if (options.confirm) {
      const confirmed = await showConfirm(options.confirm);
      if (!confirmed) return;
    }

    if (options.button) setButtonBusy(options.button, true);
    try {
      await api(`/admin/orders/${id}/status`, {
        method: 'POST',
        body: { status }
      });
      closeModal();
      toast(successMessage, 'success');
      await loadView();
    } catch (error) {
      toast(error.message, 'error');
      if (options.button && options.button.isConnected) setButtonBusy(options.button, false);
    }
  }

  /* ---------- Service editor ---------- */
  function openServiceEditor(serviceId) {
    const service = serviceId
      ? state.services.find((item) => item.id === Number(serviceId))
      : null;
    if (serviceId && !service) {
      toast('服务不存在，请刷新后重试', 'error');
      return;
    }
    mountModal(renderServiceModal(service));
  }

  function renderServiceModal(service) {
    const isEdit = Boolean(service);
    const nextSort = state.services.reduce((max, item) => Math.max(max, Number(item.sortOrder) || 0), 0) + 10;
    const color = safeColor(service ? service.color : '#FF6B35');
    const active = service ? service.active : true;

    return `
      <div class="modal modal-wide" role="dialog" aria-modal="true" aria-labelledby="serviceModalTitle">
        <div class="modal-head">
          <div class="modal-heading">
            <span class="kicker">服务配置</span>
            <h2 id="serviceModalTitle">${isEdit ? '编辑服务项目' : '新增服务项目'}</h2>
            <p>上线后的服务会展示在小程序首页，用户刷新后可见。</p>
          </div>
          <button class="modal-close" type="button" data-action="close-modal" aria-label="关闭">${ICONS.close}</button>
        </div>

        <div class="modal-body">
          <form data-form="service" data-service-id="${service ? service.id : ''}" novalidate>
            <div class="form-grid">
              <div class="form-field">
                <label for="svcName">服务名称<span class="required-mark">*</span></label>
                <input id="svcName" name="name" maxlength="20" value="${esc(service ? service.name : '')}"
                  placeholder="例如：帮我取" data-autofocus required>
              </div>
              <div class="form-field">
                <label for="svcIcon">图标文字<span class="required-mark">*</span></label>
                <input id="svcIcon" name="icon" maxlength="2" value="${esc(service ? service.icon : '跑')}"
                  placeholder="1 个汉字" required>
                <span class="form-hint">建议使用 1 个汉字，最多 2 个字符。</span>
              </div>
              <div class="form-field form-field-full">
                <label for="svcSubtitle">首页简介<span class="required-mark">*</span></label>
                <input id="svcSubtitle" name="subtitle" maxlength="60"
                  value="${esc(service ? service.subtitle : '')}" placeholder="一句话说明服务内容" required>
              </div>
              <div class="form-field form-field-full">
                <label for="svcDescription">详细说明</label>
                <textarea id="svcDescription" name="description" maxlength="300"
                  placeholder="更详细地介绍服务范围、注意事项">${esc(service ? service.description : '')}</textarea>
              </div>
              <div class="form-field">
                <label for="svcPrice">起步价（元）<span class="required-mark">*</span></label>
                <input id="svcPrice" name="price" type="number" min="0" max="9999" step="0.01"
                  value="${service ? formatMoney(service.price) : '5'}" required>
                <div class="price-quick" aria-label="快捷调价">
                  <button type="button" data-price-delta="-10">-10</button>
                  <button type="button" data-price-delta="-1">-1</button>
                  <button type="button" data-price-delta="1">+1</button>
                  <button type="button" data-price-delta="10">+10</button>
                  <span class="form-hint" style="align-self:center;margin-left:4px">快捷调价</span>
                </div>
              </div>
              <div class="form-field">
                <label for="svcBadge">角标文字</label>
                <input id="svcBadge" name="badge" maxlength="8" value="${esc(service ? service.badge : '')}"
                  placeholder="例如：热门（可留空）">
              </div>
              <div class="form-field">
                <label for="svcColor">主题色<span class="required-mark">*</span></label>
                <input id="svcColor" name="color" type="color" value="${color}" required>
              </div>
              <div class="form-field">
                <label for="svcSort">排序值</label>
                <input id="svcSort" name="sortOrder" type="number" step="10"
                  value="${service ? service.sortOrder : nextSort}">
                <span class="form-hint">数字越小越靠前。</span>
              </div>
              <div class="form-field form-field-full">
                <label class="checkbox-row">
                  <input name="active" type="checkbox" ${active ? 'checked' : ''}>
                  <span>在客户小程序中展示此服务</span>
                </label>
              </div>
              <div class="form-field form-field-full">
                <span class="form-label">卡片预览</span>
                <div class="service-preview">
                  <div class="preview-icon" id="previewIcon" style="background:${color}">${esc(service ? service.icon : '跑')}</div>
                  <div class="preview-copy">
                    <strong id="previewName">${esc(service ? service.name : '服务名称')}</strong>
                    <span id="previewSubtitle">${esc(service ? service.subtitle : '一句话说明服务内容')}</span>
                  </div>
                </div>
              </div>
            </div>

            <div class="form-error" data-form-error hidden></div>
            <div class="modal-actions">
              <button class="btn btn-subtle" type="button" data-action="close-modal">取消</button>
              <button class="btn btn-primary" type="submit">${isEdit ? '保存修改' : '创建服务'}</button>
            </div>
          </form>
        </div>
      </div>`;
  }

  async function handleServiceSubmit(form) {
    const formData = new FormData(form);
    const id = form.dataset.serviceId ? Number(form.dataset.serviceId) : null;
    const name = String(formData.get('name') || '').trim();
    const icon = String(formData.get('icon') || '').trim();
    const subtitle = String(formData.get('subtitle') || '').trim();
    const description = String(formData.get('description') || '').trim();
    const badge = String(formData.get('badge') || '').trim();
    const price = Number(formData.get('price'));
    const sortOrder = Number(formData.get('sortOrder'));
    const color = String(formData.get('color') || '#FF6B35');
    const active = Boolean(form.querySelector('[name="active"]')?.checked);

    if (!name) {
      showFormError(form, '请填写服务名称');
      return;
    }
    if (!icon) {
      showFormError(form, '请填写图标文字');
      return;
    }
    if (!subtitle) {
      showFormError(form, '请填写首页简介');
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      showFormError(form, '请填写正确的服务价格');
      return;
    }
    if (!Number.isFinite(sortOrder)) {
      showFormError(form, '排序值必须是数字');
      return;
    }

    const body = {
      name,
      icon,
      subtitle,
      description,
      badge,
      price,
      sortOrder,
      color,
      active
    };

    const submitButton = form.querySelector('[type="submit"]');
    setButtonBusy(submitButton, true, '正在保存…');
    clearFormError(form);

    try {
      if (id) {
        await api(`/admin/services/${id}`, { method: 'PUT', body });
        toast('服务信息已更新', 'success');
      } else {
        await api('/admin/services', { method: 'POST', body });
        toast('新服务已创建', 'success');
      }
      closeModal();
      await loadView();
    } catch (error) {
      showFormError(form, error.message);
      if (submitButton.isConnected) setButtonBusy(submitButton, false);
    }
  }

  async function toggleService(id, button) {
    const service = state.services.find((item) => item.id === id);
    if (!service) return;

    setButtonBusy(button, true);
    try {
      const body = {
        name: service.name,
        subtitle: service.subtitle,
        description: service.description,
        price: service.price,
        icon: service.icon,
        color: service.color,
        badge: service.badge,
        active: !service.active,
        sortOrder: service.sortOrder
      };
      const payload = await api(`/admin/services/${id}`, { method: 'PUT', body });
      toast(payload.service.active ? '服务已上线展示' : '服务已从小程序下线', 'success');
      await loadView();
    } catch (error) {
      toast(error.message, 'error');
      if (button.isConnected) setButtonBusy(button, false);
    }
  }

  function updateServicePreview(form) {
    const name = form.querySelector('[name="name"]')?.value || '服务名称';
    const icon = form.querySelector('[name="icon"]')?.value || '跑';
    const subtitle = form.querySelector('[name="subtitle"]')?.value || '一句话说明服务内容';
    const color = safeColor(form.querySelector('[name="color"]')?.value || '#FF6B35');
    const previewIcon = document.getElementById('previewIcon');
    const previewName = document.getElementById('previewName');
    const previewSubtitle = document.getElementById('previewSubtitle');
    if (!previewIcon) return;
    previewIcon.textContent = icon;
    previewIcon.style.background = color;
    previewName.textContent = name;
    previewSubtitle.textContent = subtitle;
  }

  /* ---------- Modal helpers ---------- */
  function mountModal(html, options = {}) {
    lastFocusedElement = document.activeElement;
    const overlayClass = options.drawer ? 'modal-overlay drawer-overlay' : 'modal-overlay';
    modalRoot.innerHTML = `<div class="${overlayClass}">${html}</div>`;
    syncBodyLock();

    requestAnimationFrame(() => {
      const focusTarget = modalRoot.querySelector('[data-autofocus]') || modalRoot.querySelector('.modal-close');
      if (focusTarget) focusTarget.focus();
    });
  }

  function closeModal() {
    if (!modalRoot.firstElementChild) return;
    modalRoot.innerHTML = '';
    syncBodyLock();
    if (lastFocusedElement && lastFocusedElement.isConnected) {
      lastFocusedElement.focus();
    }
    lastFocusedElement = null;
  }

  function syncBodyLock() {
    const locked = modalRoot.children.length > 0 || confirmRoot.children.length > 0;
    document.body.style.overflow = locked ? 'hidden' : '';
  }

  function showConfirm({ title, message, confirmText = '确认', cancelText = '取消', tone = 'primary' }) {
    if (activeConfirm) settleConfirm(false);

    return new Promise((resolve) => {
      activeConfirm = { resolve };
      confirmRoot.innerHTML = `
        <div class="confirm-overlay">
          <div class="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirmTitle">
            <div class="confirm-icon ${tone === 'danger' ? 'is-danger' : ''}">
              ${tone === 'danger' ? ICONS.alert : ICONS.check}
            </div>
            <h2 id="confirmTitle">${esc(title)}</h2>
            <p>${esc(message)}</p>
            <div class="confirm-actions">
              <button class="btn btn-subtle" type="button" data-confirm="no">${esc(cancelText)}</button>
              <button class="btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}" type="button" data-confirm="yes">${esc(confirmText)}</button>
            </div>
          </div>
        </div>`;
      syncBodyLock();
      requestAnimationFrame(() => {
        const cancelButton = confirmRoot.querySelector('[data-confirm="no"]');
        if (cancelButton) cancelButton.focus();
      });
    });
  }

  function settleConfirm(value) {
    if (!activeConfirm) return;
    const { resolve } = activeConfirm;
    activeConfirm = null;
    confirmRoot.innerHTML = '';
    syncBodyLock();
    resolve(value);
  }

  function showFormError(form, message) {
    const errorBox = form.querySelector('[data-form-error]');
    if (!errorBox) {
      toast(message, 'error');
      return;
    }
    errorBox.textContent = message;
    errorBox.hidden = false;
  }

  function clearFormError(form) {
    const errorBox = form.querySelector('[data-form-error]');
    if (errorBox) {
      errorBox.hidden = true;
      errorBox.textContent = '';
    }
  }

  function setButtonBusy(button, busy, busyLabel) {
    if (!button) return;
    if (busy) {
      button.dataset.originalLabel = button.textContent;
      button.disabled = true;
      if (busyLabel) button.textContent = busyLabel;
    } else {
      button.disabled = false;
      if (button.dataset.originalLabel) {
        button.textContent = button.dataset.originalLabel;
        delete button.dataset.originalLabel;
      }
    }
  }

  function toast(message, type = 'success') {
    const element = document.createElement('div');
    element.className = `toast toast-${type}`;
    element.textContent = message;
    toastRoot.appendChild(element);

    while (toastRoot.children.length > 3) {
      toastRoot.firstElementChild.remove();
    }

    window.setTimeout(() => {
      element.classList.add('is-leaving');
      window.setTimeout(() => element.remove(), 220);
    }, 3600);
  }

  /* ---------- Event delegation ---------- */
  async function handleDocumentClick(event) {
    if (event.target.classList.contains('modal-overlay')) {
      closeModal();
      return;
    }

    const navButton = event.target.closest('.nav-item[data-view]');
    if (navButton) {
      openSidebarIfNeededClose();
      await setView(navButton.dataset.view);
      return;
    }

    const filterButton = event.target.closest('[data-filter]');
    if (filterButton) {
      state.filter = filterButton.dataset.filter;
      await loadView();
      return;
    }

    const priceButton = event.target.closest('[data-price-delta]');
    if (priceButton) {
      const priceInput = document.getElementById('svcPrice');
      if (priceInput) {
        const current = Number(priceInput.value);
        const base = Number.isFinite(current) ? current : 0;
        const next = Math.min(9999, Math.max(0,
          Math.round((base + Number(priceButton.dataset.priceDelta)) * 100) / 100));
        priceInput.value = String(next);
        priceInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return;
    }

    const actionElement = event.target.closest('[data-action]');
    if (!actionElement) return;

    const action = actionElement.dataset.action;
    const id = Number(actionElement.dataset.id);

    if (action === 'toggle-sidebar') {
      document.body.classList.toggle('sidebar-open');
      return;
    }
    if (action === 'close-sidebar') {
      closeSidebar();
      return;
    }
    if (action === 'logout') {
      logout();
      return;
    }
    if (action === 'close-modal') {
      closeModal();
      return;
    }
    if (action === 'refresh') {
      const refreshButton = document.querySelector('[data-action="refresh"]');
      if (refreshButton) refreshButton.classList.add('is-spinning');
      await loadView();
      if (refreshButton) refreshButton.classList.remove('is-spinning');
      return;
    }
    if (action === 'go-orders') {
      await setView('orders');
      return;
    }
    if (action === 'go-pending') {
      await setView('orders', { filter: 'pending' });
      return;
    }
    if (action === 'go-services') {
      await setView('services');
      return;
    }
    if (action === 'clear-search') {
      state.search = '';
      await loadView();
      return;
    }
    if (action === 'reset-orders') {
      state.filter = 'all';
      state.search = '';
      await loadView();
      return;
    }
    if (action === 'open-order') {
      await openOrderDetail(id);
      return;
    }
    if (action === 'open-dispatch') {
      await openDispatchModal(id);
      return;
    }
    if (action === 'start-order') {
      await updateOrderStatus(id, 'running', '已开始服务', { button: actionElement });
      return;
    }
    if (action === 'complete-order') {
      await updateOrderStatus(id, 'completed', '订单已完成', {
        button: actionElement,
        confirm: {
          title: '确认完成订单？',
          message: '请确认跑腿员已送达，并与客户完成物品交接。确认后订单将标记为已完成。',
          confirmText: '确认完成'
        }
      });
      return;
    }
    if (action === 'cancel-order') {
      await updateOrderStatus(id, 'canceled', '订单已取消', {
        button: actionElement,
        confirm: {
          title: '确认取消订单？',
          message: '取消后订单将立即结束且无法恢复。建议先与客户电话沟通，确认需求是否继续。',
          confirmText: '确认取消',
          tone: 'danger'
        }
      });
      return;
    }
    if (action === 'add-service') {
      openServiceEditor();
      return;
    }
    if (action === 'edit-service') {
      openServiceEditor(id);
      return;
    }
    if (action === 'toggle-service') {
      await toggleService(id, actionElement);
    }
  }

  function openSidebarIfNeededClose() {
    if (window.innerWidth <= 960) {
      document.body.classList.remove('sidebar-open');
    }
  }

  async function handleDocumentSubmit(event) {
    const form = event.target;
    if (!form.matches('form[data-form]')) return;
    event.preventDefault();

    if (form.dataset.form === 'orders-search') {
      const input = form.querySelector('[name="search"]');
      state.search = input ? input.value.trim() : '';
      await loadView();
      return;
    }

    if (form.dataset.form === 'dispatch') {
      await handleDispatchSubmit(form);
      return;
    }

    if (form.dataset.form === 'service') {
      await handleServiceSubmit(form);
    }
  }

  function handleDocumentInput(event) {
    const form = event.target.closest('form[data-form="service"]');
    if (form) {
      clearFormError(form);
      if (['name', 'icon', 'subtitle', 'color'].includes(event.target.name)) {
        updateServicePreview(form);
      }
      return;
    }

    const dispatchForm = event.target.closest('form[data-form="dispatch"]');
    if (dispatchForm) {
      clearFormError(dispatchForm);
    }
  }

  function handleDocumentKeydown(event) {
    if (event.key !== 'Escape') return;
    if (activeConfirm) {
      settleConfirm(false);
      return;
    }
    if (modalRoot.firstElementChild) {
      closeModal();
      return;
    }
    closeSidebar();
  }

  /* ---------- Utilities ---------- */
  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[character]);
  }

  function safeColor(value) {
    return /^#[0-9a-fA-F]{6}$/.test(String(value || '')) ? value : '#FF6B35';
  }

  function hexToRgba(hex, alpha) {
    const color = safeColor(hex);
    const red = Number.parseInt(color.slice(1, 3), 16);
    const green = Number.parseInt(color.slice(3, 5), 16);
    const blue = Number.parseInt(color.slice(5, 7), 16);
    return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
  }

  function safePhone(value) {
    return String(value || '').replace(/[^\d+]/g, '');
  }

  function firstChar(value) {
    return Array.from(String(value || '跑'))[0] || '跑';
  }

  function formatMoney(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return '0';
    return Number.isInteger(number) ? String(number) : number.toFixed(2);
  }

  function formatDateTime(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    const pad = (number) => String(number).padStart(2, '0');
    return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function formatFull(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    const pad = (number) => String(number).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function formatRelative(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    const diff = Math.max(0, Date.now() - date.getTime());
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return '刚刚';
    if (minutes < 60) return `${minutes} 分钟前`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} 小时前`;
    return formatDateTime(value);
  }
})();
