/* 通用 UI 组件:模态框、确认框、Toast、流水行渲染。依赖 AppUtils/AppStore。 */
window.UI = (function () {
  'use strict';
  var U = window.AppUtils;
  var S = window.AppStore;

  /* ---------- Toast ---------- */
  function ensureWrap() {
    var wrap = document.querySelector('.toast-wrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.className = 'toast-wrap';
      document.body.appendChild(wrap);
    }
    return wrap;
  }

  function toast(msg, type) {
    var wrap = ensureWrap();
    var el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(function () {
      el.style.opacity = '0';
      el.style.transition = 'opacity .25s';
      setTimeout(function () { el.remove(); }, 260);
    }, 2200);
  }

  /* ---------- 模态框 ---------- */
  function openModal(opts) {
    var mask = document.createElement('div');
    mask.className = 'modal-mask';
    mask.innerHTML =
      '<div class="modal' + (opts.small ? ' modal-sm' : '') + '" role="dialog">' +
      '  <div class="modal-head">' +
      '    <div class="modal-title">' + U.esc(opts.title || '') + '</div>' +
      '    <button class="modal-close" type="button" title="关闭">✕</button>' +
      '  </div>' +
      '  <div class="modal-body"></div>' +
      '</div>';
    var modal = mask.querySelector('.modal');
    var body = modal.querySelector('.modal-body');
    if (typeof opts.body === 'string') body.innerHTML = opts.body;
    else if (opts.body) body.appendChild(opts.body);

    function close() {
      document.removeEventListener('keydown', onKey);
      mask.remove();
    }
    function onKey(e) {
      if (e.key === 'Escape') close();
    }
    modal.querySelector('.modal-close').addEventListener('click', close);
    if (opts.dismissable !== false) {
      mask.addEventListener('click', function (e) {
        if (e.target === mask) close();
      });
    }
    document.addEventListener('keydown', onKey);
    document.body.appendChild(mask);
    if (opts.onOpen) opts.onOpen(modal);
    return { el: modal, body: body, close: close };
  }

  /* ---------- 确认框 ---------- */
  function confirm(opts) {
    var body = document.createElement('div');
    body.innerHTML =
      '<div style="color:var(--text-2);line-height:1.7">' + (opts.html || U.esc(opts.message || '')) + '</div>' +
      '<div class="modal-foot">' +
      '  <button class="btn btn-ghost" data-act="cancel">取消</button>' +
      '  <button class="btn ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" data-act="ok">' +
        U.esc(opts.okText || '确定') + '</button>' +
      '</div>';
    var m = openModal({ title: opts.title || '请确认', body: body, small: true, dismissable: false });
    body.querySelector('[data-act="cancel"]').addEventListener('click', m.close);
    body.querySelector('[data-act="ok"]').addEventListener('click', function () {
      m.close();
      if (opts.onOk) opts.onOk();
    });
    return m;
  }

  /* ---------- 流水行(总览/明细共用) ---------- */
  function txRow(t, opts) {
    opts = opts || {};
    var icon, title, sub, amountCls, amountText;
    var accName = S.accountName(t.accountId);
    if (t.type === 'transfer') {
      icon = '🔁';
      title = '转账';
      sub = U.esc(accName) + ' → ' + U.esc(S.accountName(t.toAccountId));
      amountCls = 'amount-transfer';
      amountText = U.money(t.amount);
    } else {
      var kindLabel = t.type === 'income' ? 'income' : 'expense';
      icon = S.categoryIcon(t.categoryId);
      title = U.esc(S.categoryName(t.categoryId));
      if (t.debtId) title += ' <span class="tag">还债</span>';
      sub = U.esc(accName);
      amountCls = t.type === 'income' ? 'amount-income' : 'amount-expense';
      amountText = (t.type === 'income' ? '+' : '-') + U.money(t.amount);
    }
    if (t.note) {
      if (t.type === 'transfer') sub += ' · ' + U.esc(t.note);
      else title += '<span class="li-note">' + U.esc(t.note) + '</span>';
    }
    if (opts.showDate) sub = U.esc(U.dateLabelCN(t.date)) + ' · ' + sub;
    var actions = '';
    if (opts.editable) {
      actions =
        '<div class="li-actions">' +
        '  <button class="icon-btn" data-act="edit" data-id="' + t.id + '" title="编辑">✏️</button>' +
        '  <button class="icon-btn" data-act="del" data-id="' + t.id + '" title="删除">🗑️</button>' +
        '</div>';
    }
    return (
      '<div class="list-item" data-tx="' + t.id + '">' +
      '  <div class="li-icon">' + icon + '</div>' +
      '  <div class="li-main">' +
      '    <div class="li-title">' + title + '</div>' +
      '    <div class="li-sub">' + sub + '</div>' +
      '  </div>' +
      '  <div class="li-right"><div class="li-amount ' + amountCls + '">' + amountText + '</div></div>' +
      actions +
      '</div>'
    );
  }

  function emptyState(icon, text, btnHtml) {
    return (
      '<div class="empty">' +
      '  <div class="big">' + icon + '</div>' +
      '  <div>' + text + '</div>' +
      (btnHtml || '') +
      '</div>'
    );
  }

  return {
    toast: toast,
    openModal: openModal,
    confirm: confirm,
    txRow: txRow,
    emptyState: emptyState
  };
})();
