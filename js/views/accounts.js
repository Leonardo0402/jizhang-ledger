/* 账户页:账户卡片(实时余额)+ 新增/编辑/停用/删除 + 快捷转账 */
window.Views = window.Views || {};
Views.accounts = (function () {
  'use strict';
  var U = window.AppUtils;
  var S = window.AppStore;
  var UIx = window.UI;
  var showArchived = false;

  function render(el) {
    var root = el;
    var balances = S.allBalances();
    var accounts = S.getAll().accounts.filter(function (a) { return showArchived || !a.archived; });
    var archivedCount = S.getAll().accounts.filter(function (a) { return a.archived; }).length;

    var cards = accounts.map(function (a) {
      var tm = U.ACCOUNT_TYPES[a.type];
      var bal = balances[a.id];
      return (
        '<div class="account-card' + (a.archived ? ' archived' : '') + '" data-id="' + a.id + '">' +
        '  <div class="account-top">' +
        '    <div class="account-icon">' + tm.icon + '</div>' +
        '    <div><div class="account-name">' + U.esc(a.name) + (a.archived ? ' <span class="tag">已停用</span>' : '') + '</div>' +
        '    <div class="account-type">' + tm.label + '</div></div>' +
        '  </div>' +
        '  <div class="account-balance' + (bal < 0 ? ' neg' : '') + '">' + U.money(bal) + '</div>' +
        '  <div class="account-ops">' +
        '    <button class="btn btn-sm btn-ghost" data-act="edit">编辑</button>' +
        '    <button class="btn btn-sm btn-ghost" data-act="archive">' + (a.archived ? '启用' : '停用') + '</button>' +
        '    <button class="btn btn-sm btn-danger-soft" data-act="del">删除</button>' +
        '  </div>' +
        '</div>'
      );
    }).join('');

    root.innerHTML =
      '<div class="filter-bar">' +
      '  <button class="btn btn-primary btn-sm" id="acc-add">＋ 新增账户</button>' +
      '  <button class="btn btn-sm btn-ghost" id="acc-transfer">⇄ 转账</button>' +
      (archivedCount
        ? '<button class="btn btn-sm btn-ghost" id="acc-toggle-archived">' + (showArchived ? '隐藏已停用' : '显示已停用(' + archivedCount + ')') + '</button>'
        : '') +
      '</div>' +
      (accounts.length
        ? '<div class="account-grid">' + cards + '</div>'
        : UIx.emptyState('🏦', '还没有账户,先新增一个吧'));

    root.querySelector('#acc-add').addEventListener('click', function () { openForm(); });
    root.querySelector('#acc-transfer').addEventListener('click', function () {
      Views.records.openForm(null, 'transfer');
    });
    var tog = root.querySelector('#acc-toggle-archived');
    if (tog) tog.addEventListener('click', function () { showArchived = !showArchived; render(root); });

    /* 卡片操作委托(绑在每次重建的网格上,避免监听器叠加) */
    var grid = root.querySelector('.account-grid');
    if (grid) grid.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var card = btn.closest('.account-card');
      if (!card) return;
      var id = card.getAttribute('data-id');
      var acc = S.getAccount(id);
      if (!acc) return;
      if (btn.dataset.act === 'edit') openForm(acc);
      else if (btn.dataset.act === 'archive') {
        S.updateAccount(id, { archived: !acc.archived });
        UIx.toast(acc.archived ? '已启用' : '已停用', 'ok');
      } else if (btn.dataset.act === 'del') {
        UIx.confirm({
          title: '删除账户',
          message: '确定删除账户「' + acc.name + '」吗?有流水的账户无法删除,可改为停用。',
          danger: true, okText: '删除',
          onOk: function () {
            try {
              S.deleteAccount(id);
              UIx.toast('已删除', 'ok');
            } catch (err) {
              UIx.toast(err.message, 'err');
            }
          }
        });
      }
    });
  }

  function openForm(acc) {
    var editing = !!acc;
    var body = document.createElement('div');
    body.innerHTML =
      '<div class="form-item"><label class="form-label">账户名称</label>' +
      '  <input class="input" id="af-name" style="width:100%" maxlength="20" placeholder="如:招商银行卡" value="' + U.esc(editing ? acc.name : '') + '"></div>' +
      '<div class="form-item"><label class="form-label">类型</label>' +
      '  <select class="select" id="af-type" style="width:100%">' +
      Object.keys(U.ACCOUNT_TYPES).map(function (k) {
        return '<option value="' + k + '">' + U.ACCOUNT_TYPES[k].icon + ' ' + U.ACCOUNT_TYPES[k].label + '</option>';
      }).join('') +
      '  </select></div>' +
      '<div class="form-item"><label class="form-label">期初余额(元)</label>' +
      '  <input class="input" id="af-init" inputmode="decimal" style="width:100%" placeholder="0.00" value="' + (editing ? U.centsToYuan(acc.initialBalance) : '0.00') + '"></div>' +
      '<div class="form-error" id="af-err"></div>' +
      '<div class="modal-foot">' +
      '  <button class="btn btn-ghost" id="af-cancel">取消</button>' +
      '  <button class="btn btn-primary" id="af-save">保存</button>' +
      '</div>';
    if (editing) body.querySelector('#af-type').value = acc.type;
    var m = UIx.openModal({ title: editing ? '编辑账户' : '新增账户', body: body, dismissable: false });

    body.querySelector('#af-cancel').addEventListener('click', m.close);
    body.querySelector('#af-save').addEventListener('click', function () {
      var errEl = body.querySelector('#af-err');
      errEl.textContent = '';
      var name = body.querySelector('#af-name').value.trim();
      if (!name) { errEl.textContent = '请输入账户名称'; return; }
      var cents = U.toCents(body.querySelector('#af-init').value || '0');
      if (cents === null) { errEl.textContent = '期初余额格式不正确'; return; }
      var patch = {
        name: name,
        type: body.querySelector('#af-type').value,
        initialBalance: cents
      };
      try {
        if (editing) S.updateAccount(acc.id, patch);
        else S.addAccount(patch);
        m.close();
        UIx.toast('已保存', 'ok');
      } catch (e) {
        errEl.textContent = e.message;
      }
    });
  }

  return { render: render };
})();
