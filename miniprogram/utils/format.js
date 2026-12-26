'use strict';

const STATUS_META = {
  pending: {
    label: '待派单',
    theme: 'pending',
    icon: '待',
    title: '正在为你匹配跑腿员',
    desc: '客服会尽快确认需求并人工派单，请保持电话畅通'
  },
  assigned: {
    label: '已派单',
    theme: 'assigned',
    icon: '派',
    title: '已为你安排跑腿员',
    desc: '跑腿员正在准备出发，请留意来电'
  },
  running: {
    label: '服务中',
    theme: 'running',
    icon: '跑',
    title: '跑腿员正在处理中',
    desc: '你的需求正在被认真执行，请耐心等待'
  },
  completed: {
    label: '已完成',
    theme: 'completed',
    icon: '成',
    title: '订单已完成',
    desc: '感谢你的信任，期待下次继续为你跑腿'
  },
  canceled: {
    label: '已取消',
    theme: 'canceled',
    icon: '止',
    title: '订单已取消',
    desc: '本次需求已结束，如有疑问请联系客服'
  }
};

function getStatusMeta(status) {
  return STATUS_META[status] || STATUS_META.pending;
}

function pad(value) {
  return String(value).padStart(2, '0');
}

function parseDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDateTime(value) {
  const date = parseDate(value);
  if (!date) return '—';
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatFullDateTime(value) {
  const date = parseDate(value);
  if (!date) return '—';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatRelative(value) {
  const date = parseDate(value);
  if (!date) return '';
  const diff = Math.max(0, Date.now() - date.getTime());
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return '刚刚提交';
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  return formatDateTime(value);
}

function formatMoney(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '0';
  return Number.isInteger(number) ? String(number) : number.toFixed(2);
}

function enrichOrder(order) {
  const meta = getStatusMeta(order.status);
  return Object.assign({}, order, {
    statusLabel: meta.label,
    statusTheme: meta.theme,
    statusTitle: meta.title,
    statusDesc: meta.desc,
    statusIcon: meta.icon,
    amountText: formatMoney(order.amount),
    createdAtText: formatDateTime(order.createdAt),
    createdAtFullText: formatFullDateTime(order.createdAt),
    createdAtRelative: formatRelative(order.createdAt),
    dispatchedAtText: formatDateTime(order.dispatchedAt),
    startedAtText: formatDateTime(order.startedAt),
    completedAtText: formatDateTime(order.completedAt),
    canceledAtText: formatDateTime(order.canceledAt)
  });
}

function enrichService(service) {
  return Object.assign({}, service, {
    priceText: formatMoney(service.price)
  });
}

module.exports = {
  STATUS_META,
  getStatusMeta,
  formatDateTime,
  formatFullDateTime,
  formatRelative,
  formatMoney,
  enrichOrder,
  enrichService
};
