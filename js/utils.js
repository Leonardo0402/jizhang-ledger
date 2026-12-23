/* 工具函数:日期、金额、转义、下载。浏览器(window.AppUtils)与 Node(module.exports)双端可用。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AppUtils = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function currentMonth() { return todayStr().slice(0, 7); }

  function monthOf(dateStr) { return (dateStr || '').slice(0, 7); }

  /* 'YYYY-MM' 加减月份,offset 可为负 */
  function shiftMonth(month, offset) {
    var y = parseInt(month.slice(0, 4), 10);
    var m = parseInt(month.slice(5, 7), 10) - 1 + offset;
    y += Math.floor(m / 12);
    m = ((m % 12) + 12) % 12;
    return y + '-' + pad2(m + 1);
  }

  /* 结束月(含)往前 count 个月的月份列表,升序 */
  function monthRange(endMonth, count) {
    var arr = [];
    for (var i = count - 1; i >= 0; i--) arr.push(shiftMonth(endMonth, -i));
    return arr;
  }

  function isValidDate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false;
    return !isNaN(new Date(s + 'T00:00:00').getTime());
  }

  function isValidMonth(s) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(s || ''); }

  /* 元字符串 -> 分整数;不合法返回 null */
  function toCents(str) {
    if (str === null || str === undefined) return null;
    var s = String(str).trim().replace(/[,\s¥￥]/g, '');
    if (!s || !/^-?\d+(\.\d{1,2})?$/.test(s)) return null;
    var neg = s[0] === '-';
    if (neg) s = s.slice(1);
    var parts = s.split('.');
    var yuan = parseInt(parts[0] || '0', 10);
    var fen = parts[1] ? parseInt((parts[1] + '0').slice(0, 2), 10) : 0;
    var v = yuan * 100 + fen;
    return neg ? -v : v;
  }

  /* 分 -> 元字符串 "123.45"(无千分位,用于输入框/CSV) */
  function centsToYuan(c) { return (c / 100).toFixed(2); }

  /* 分 -> "12,345.67"(用于展示) */
  function formatCents(c) {
    c = Math.round(c);
    var neg = c < 0;
    c = Math.abs(c);
    var yuan = String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    var fen = c % 100;
    return (neg ? '-' : '') + yuan + '.' + (fen < 10 ? '0' + fen : fen);
  }

  /* 分 -> "¥12,345.67" */
  function money(c) { return '¥' + formatCents(c); }

  function esc(html) {
    return String(html === null || html === undefined ? '' : html).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function monthLabelCN(month) {
    return parseInt(month.slice(0, 4), 10) + '年' + parseInt(month.slice(5, 7), 10) + '月';
  }

  function dateLabelCN(dateStr) {
    var d = new Date(dateStr + 'T00:00:00');
    var wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
    return parseInt(dateStr.slice(5, 7), 10) + '月' + parseInt(dateStr.slice(8, 10), 10) + '日 ' + wd;
  }

  /* 浏览器端下载文件(Node 不可用) */
  function download(filename, content, mime) {
    var blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 200);
  }

  var ACCOUNT_TYPES = {
    cash: { label: '现金', icon: '💵' },
    bank: { label: '银行卡', icon: '🏦' },
    wechat: { label: '微信零钱', icon: '💬' },
    alipay: { label: '支付宝', icon: '📲' },
    other: { label: '其他', icon: '💳' }
  };

  var TX_TYPES = {
    expense: { label: '支出' },
    income: { label: '收入' },
    transfer: { label: '转账' }
  };

  return {
    pad2: pad2,
    uid: uid,
    todayStr: todayStr,
    currentMonth: currentMonth,
    monthOf: monthOf,
    shiftMonth: shiftMonth,
    monthRange: monthRange,
    isValidDate: isValidDate,
    isValidMonth: isValidMonth,
    toCents: toCents,
    centsToYuan: centsToYuan,
    formatCents: formatCents,
    money: money,
    esc: esc,
    monthLabelCN: monthLabelCN,
    dateLabelCN: dateLabelCN,
    download: download,
    ACCOUNT_TYPES: ACCOUNT_TYPES,
    TX_TYPES: TX_TYPES
  };
});
