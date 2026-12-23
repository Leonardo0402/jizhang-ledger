/* 明细页:月份切换 + 筛选 + 按日分组流水列表 + 记账表单(新增/编辑共用) */
window.Views = window.Views || {};
Views.records = (function () {
  'use strict';
  var U = window.AppUtils;
  var S = window.AppStore;
  var UIx = window.UI;

  var state = { month: U.currentMonth(), type: '', categoryId: '', accountId: '', keyword: '' };

  function monthNavHtml() {
    return (
      '<span class="month-nav">' +
      '  <button id="m-prev" title="上个月">‹</button>' +
      '  <span class="month-text" id="m-text">' + U.monthLabelCN(state.month) + '</span>' +
      '  <button id="m-next" title="下个月">›</button>' +
      '</span>' +
      '<button class="btn btn-sm btn-ghost" id="m-now">本月</button>'
    );
  }

  function render(el) {
    var root = el;
    var typeOpts =
      '<option value="">全部类型</option>' +
      '<option value="expense">支出</option>' +
      '<option value="income">收入</option>' +
      '<option value="transfer">转账</option>';

    var catOpts = '<option value="">全部分类</option>';
    if (state.type === 'expense' || state.type === 'income') {
      catOpts += S.categoriesByKind(state.type).map(function (c) {
        return '<option value="' + c.id + '">' + c.icon + ' ' + U.esc(c.name) + '</option>';
      }).join('');
    } else if (!state.type) {
      catOpts +=
        '<optgroup label="支出">' + S.categoriesByKind('expense').map(function (c) {
          return '<option value="' + c.id + '">' + c.icon + ' ' + U.esc(c.name) + '</option>';
        }).join('') + '</optgroup>' +
        '<optgroup label="收入">' + S.categoriesByKind('income').map(function (c) {
          return '<option value="' + c.id + '">' + c.icon + ' ' + U.esc(c.name) + '</option>';
        }).join('') + '</optgroup>';
    }

    var accOpts = '<option value="">全部账户</option>' + S.getAll().accounts.map(function (a) {
      return '<option value="' + a.id + '">' + U.ACCOUNT_TYPES[a.type].icon + ' ' + U.esc(a.name) + (a.archived ? '(停用)' : '') + '</option>';
    }).join('');

    root.innerHTML =
      '<div class="filter-bar">' +
        monthNavHtml() +
        '<select class="select" id="f-type">' + typeOpts + '</select>' +
        '<select class="select" id="f-cat">' + catOpts + '</select>' +
        '<select class="select" id="f-acc">' + accOpts + '</select>' +
        '<input class="input kw" id="f-kw" placeholder="搜索备注/分类/账户" value="' + U.esc(state.keyword) + '">' +
      '</div>' +
      '<div class="summary-line" id="f-summary"></div>' +
      '<div class="card"><div id="tx-list"></div></div>';

    root.querySelector('#f-type').value = state.type;
    root.querySelector('#f-acc').value = state.accountId;
    if (state.categoryId) root.querySelector('#f-cat').value = state.categoryId;

    root.querySelector('#m-prev').addEventListener('click', function () {
      state.month = U.shiftMonth(state.month, -1); render(root);
    });
    root.querySelector('#m-next').addEventListener('click', function () {
      state.month = U.shiftMonth(state.month, 1); render(root);
    });
    root.querySelector('#m-now').addEventListener('click', function () {
      state.month = U.currentMonth(); render(root);
    });
    root.querySelector('#f-type').addEventListener('change', function (e) {
      state.type = e.target.value;
      state.categoryId = '';
      render(root);
    });
    root.querySelector('#f-cat').addEventListener('change', function (e) {
      state.categoryId = e.target.value; renderList();
    });
    root.querySelector('#f-acc').addEventListener('change', function (e) {
      state.accountId = e.target.value; renderList();
    });
    root.querySelector('#f-kw').addEventListener('input', function (e) {
      state.keyword = e.target.value; renderList();
    });

    root.querySelector('#tx-list').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var id = btn.getAttribute('data-id');
      if (btn.dataset.act === 'edit') {
        openForm(id);
      } else if (btn.dataset.act === 'del') {
        UIx.confirm({
          title: '删除记录',
          message: '删除后无法恢复,确定删除这条记录吗?',
          danger: true, okText: '删除',
          onOk: function () { S.deleteTransaction(id); UIx.toast('已删除', 'ok'); }
        });
      }
    });

    renderList();

    function renderList() {
      var txs = S.filterTransactions(state);
      var income = 0, expense = 0;
      txs.forEach(function (t) {
        if (t.type === 'income') income += t.amount;
        else if (t.type === 'expense') expense += t.amount;
      });
      var summary = '共 ' + txs.length + ' 笔';
      if (income) summary += ' · 收入 <span class="in">+' + U.money(income) + '</span>';
      if (expense) summary += ' · 支出 <span class="sp">-' + U.money(expense) + '</span>';
      root.querySelector('#f-summary').innerHTML = summary;

      var listEl = root.querySelector('#tx-list');
      if (!txs.length) {
        var noData = S.getAll().transactions.length === 0;
        listEl.innerHTML = UIx.emptyState(noData ? '🧾' : '🔍',
          noData ? '还没有记录,点右上角「记一笔」开始' : '没有符合条件的记录');
        return;
      }
      var byDate = {};
      txs.forEach(function (t) { (byDate[t.date] = byDate[t.date] || []).push(t); });
      var dates = Object.keys(byDate).sort().reverse();
      listEl.innerHTML = dates.map(function (d) {
        var dayTx = byDate[d];
        var inc = 0, exp = 0;
        dayTx.forEach(function (t) {
          if (t.type === 'income') inc += t.amount;
          else if (t.type === 'expense') exp += t.amount;
        });
        var sums = [];
        if (exp) sums.push('<span class="sp">支出 ' + U.money(exp) + '</span>');
        if (inc) sums.push('<span class="in">收入 ' + U.money(inc) + '</span>');
        return (
          '<div class="day-head"><span>' + U.dateLabelCN(d) + '</span>' +
          '<span class="day-sum">' + sums.join(' · ') + '</span></div>' +
          dayTx.map(function (t) { return UIx.txRow(t, { editable: true }); }).join('')
        );
      }).join('');
    }
  }

  /* ---------- 记账表单(新增/编辑共用,供全局「记一笔」按钮调用) ---------- */

  /* 最近重复出现的「类型+分类+账户+金额+备注」组合,做成常记快捷填入(至少出现 2 次) */
  function recentTemplates() {
    var txs = S.filterTransactions({});
    var map = {}, list = [];
    for (var i = 0; i < txs.length && i < 150; i++) {
      var t = txs[i];
      if (t.type !== 'expense' && t.type !== 'income') continue;
      if (!t.categoryId || !t.accountId) continue;
      var key = [t.type, t.categoryId, t.accountId, t.amount, t.note || ''].join('|');
      if (!map[key]) {
        map[key] = {
          type: t.type, categoryId: t.categoryId, accountId: t.accountId,
          amount: t.amount, note: t.note || '', count: 0, idx: i
        };
        list.push(map[key]);
      }
      map[key].count++;
    }
    return list.filter(function (x) { return x.count >= 2; })
      .sort(function (a, b) { return b.count - a.count || a.idx - b.idx; })
      .slice(0, 4);
  }

  /* 新记账默认账户:取最近一笔非转账流水用过的(仍启用的)账户,没有就取第一个启用账户 */
  function defaultAccountId() {
    var active = S.activeAccounts();
    var txs = S.recentTransactions(20);
    for (var i = 0; i < txs.length; i++) {
      var id = txs[i].accountId;
      if (id && active.some(function (a) { return a.id === id; })) return id;
    }
    return active.length ? active[0].id : '';
  }

  function openForm(txId, presetType) {
    var editing = txId
      ? S.getAll().transactions.find(function (t) { return t.id === txId; })
      : null;
    if (txId && !editing) { UIx.toast('记录不存在', 'err'); return; }
    var type = editing ? editing.type : (presetType || 'expense');
    var selectedCat = editing ? editing.categoryId : null;
    var pickedAcc = '';
    var tpls = editing ? [] : recentTemplates();

    var tplHtml = tpls.length
      ? '<div class="form-item"><label class="form-label">常记 · 点一下自动填入</label>' +
        '<div class="quick-chips" id="txf-quick">' +
        tpls.map(function (tp, i) {
          var catName = S.categoryName(tp.categoryId);
          return '<button type="button" class="quick-chip" data-i="' + i + '">' +
            S.categoryIcon(tp.categoryId) + ' ' + U.esc(catName) +
            (tp.note && tp.note !== catName ? ' · ' + U.esc(tp.note) : '') +
            ' <span class="qc-amt">' + U.money(tp.amount) + '</span></button>';
        }).join('') +
        '</div></div>'
      : '';

    var body = document.createElement('div');
    body.innerHTML =
      tplHtml +
      '<div class="seg" id="txf-seg">' +
      '  <button type="button" class="seg-btn" data-t="expense">支出</button>' +
      '  <button type="button" class="seg-btn" data-t="income">收入</button>' +
      '  <button type="button" class="seg-btn" data-t="transfer">转账</button>' +
      '</div>' +
      '<div class="form-item"><div class="amount-wrap"><span class="yen">¥</span>' +
      '  <input class="amount-input" id="txf-amount" inputmode="decimal" placeholder="0.00" value="' +
      (editing ? U.centsToYuan(editing.amount) : '') + '"></div></div>' +
      '<div class="form-item" id="txf-cat-wrap"><label class="form-label">分类</label>' +
      '  <div class="chip-grid" id="txf-cats"></div></div>' +
      '<div class="form-item" id="txf-acc1-wrap"><label class="form-label" id="txf-acc1-label">支出账户</label>' +
      '  <select class="select" id="txf-acc1" style="width:100%"></select></div>' +
      '<div class="form-item" id="txf-acc2-wrap" style="display:none"><label class="form-label">转入账户</label>' +
      '  <select class="select" id="txf-acc2" style="width:100%"></select></div>' +
      '<div class="form-item"><label class="form-label">日期</label>' +
      '  <input type="date" class="input" id="txf-date" style="width:100%" value="' + (editing ? editing.date : U.todayStr()) + '"></div>' +
      '<div class="form-item"><label class="form-label">备注</label>' +
      '  <input class="input" id="txf-note" style="width:100%" maxlength="50" placeholder="选填" value="' + U.esc(editing ? editing.note : '') + '"></div>' +
      '<div class="form-error" id="txf-err"></div>' +
      '<div class="modal-foot">' +
      (editing ? '<button type="button" class="btn btn-danger-soft foot-left" id="txf-del">删除</button>' : '') +
      '  <button type="button" class="btn btn-ghost" id="txf-cancel">取消</button>' +
      '  <button type="button" class="btn btn-primary" id="txf-save">保存</button>' +
      '</div>';
    var m = UIx.openModal({ title: editing ? '编辑记录' : '记一笔', body: body, dismissable: false });

    var segBtns = body.querySelectorAll('#txf-seg .seg-btn');
    var amountEl = body.querySelector('#txf-amount');
    var catsEl = body.querySelector('#txf-cats');
    var catWrap = body.querySelector('#txf-cat-wrap');
    var acc1El = body.querySelector('#txf-acc1');
    var acc2El = body.querySelector('#txf-acc2');
    var acc2Wrap = body.querySelector('#txf-acc2-wrap');
    var acc1Label = body.querySelector('#txf-acc1-label');
    var dateEl = body.querySelector('#txf-date');
    var noteEl = body.querySelector('#txf-note');
    var errEl = body.querySelector('#txf-err');

    function accountOptions() {
      var list = S.activeAccounts().slice();
      if (editing) {
        [editing.accountId, editing.toAccountId].forEach(function (id) {
          if (id && !list.some(function (a) { return a.id === id; })) {
            var a = S.getAccount(id);
            if (a) list.push(a);
          }
        });
      }
      return list;
    }

    function fillAccounts() {
      var opts = '<option value="">请选择</option>' + accountOptions().map(function (a) {
        return '<option value="' + a.id + '">' + U.ACCOUNT_TYPES[a.type].icon + ' ' + U.esc(a.name) + '</option>';
      }).join('');
      acc1El.innerHTML = opts;
      acc2El.innerHTML = opts;
    }

    function renderCats() {
      var kind = type === 'income' ? 'income' : 'expense';
      var cats = S.categoriesByKind(kind);
      if (!selectedCat && cats.length && !editing) selectedCat = cats[0].id;
      catsEl.innerHTML = cats.length
        ? cats.map(function (c) {
          return '<button type="button" class="chip' + (c.id === selectedCat ? ' active' : '') + '" data-id="' + c.id + '">' +
            '<span class="ci">' + c.icon + '</span>' + U.esc(c.name) + '</button>';
        }).join('')
        : '<div style="color:var(--text-3);font-size:13px">暂无该类型分类,请到「设置 → 分类管理」添加</div>';
    }

    function refresh() {
      segBtns.forEach(function (b) { b.classList.toggle('active', b.dataset.t === type); });
      if (type === 'transfer') {
        catWrap.style.display = 'none';
        acc2Wrap.style.display = '';
        acc1Label.textContent = '转出账户';
      } else {
        catWrap.style.display = '';
        acc2Wrap.style.display = 'none';
        acc1Label.textContent = type === 'income' ? '收入账户' : '支出账户';
        renderCats();
      }
      fillAccounts();
      acc1El.value = editing ? (editing.accountId || '') : (pickedAcc || defaultAccountId());
      acc2El.value = editing ? (editing.toAccountId || '') : '';
    }
    refresh();

    acc1El.addEventListener('change', function () { pickedAcc = acc1El.value; });

    var quickEl = body.querySelector('#txf-quick');
    if (quickEl) {
      quickEl.addEventListener('click', function (e) {
        var chip = e.target.closest('.quick-chip');
        if (!chip) return;
        var tp = tpls[parseInt(chip.getAttribute('data-i'), 10)];
        if (!tp) return;
        type = tp.type;
        selectedCat = tp.categoryId;
        pickedAcc = tp.accountId;
        amountEl.value = U.centsToYuan(tp.amount);
        noteEl.value = tp.note || '';
        refresh();
        acc1El.value = tp.accountId;
        amountEl.focus();
      });
    }

    segBtns.forEach(function (b) {
      b.addEventListener('click', function () {
        type = b.dataset.t;
        selectedCat = null;
        refresh();
      });
    });
    catsEl.addEventListener('click', function (e) {
      var chip = e.target.closest('.chip');
      if (!chip) return;
      selectedCat = chip.dataset.id;
      catsEl.querySelectorAll('.chip').forEach(function (c) {
        c.classList.toggle('active', c.dataset.id === selectedCat);
      });
    });
    body.querySelector('#txf-cancel').addEventListener('click', m.close);
    body.querySelector('#txf-save').addEventListener('click', function () {
      errEl.textContent = '';
      var cents = U.toCents(amountEl.value);
      if (cents === null || cents <= 0) { errEl.textContent = '请输入大于 0 的金额'; return; }
      if (!U.isValidDate(dateEl.value)) { errEl.textContent = '请选择日期'; return; }
      var payload = { type: type, amount: cents, date: dateEl.value, note: noteEl.value };
      if (type === 'transfer') {
        payload.accountId = acc1El.value;
        payload.toAccountId = acc2El.value;
        payload.categoryId = null;
      } else {
        payload.accountId = acc1El.value;
        payload.categoryId = selectedCat;
        payload.toAccountId = null;
      }
      try {
        if (editing) S.updateTransaction(editing.id, payload);
        else S.addTransaction(payload);
        m.close();
        UIx.toast(editing ? '已更新' : '已记账', 'ok');
      } catch (e) {
        errEl.textContent = e.message;
      }
    });
    var delBtn = body.querySelector('#txf-del');
    if (delBtn) {
      delBtn.addEventListener('click', function () {
        UIx.confirm({
          title: '删除记录',
          message: '删除后无法恢复,确定删除这条记录吗?',
          danger: true, okText: '删除',
          onOk: function () { S.deleteTransaction(editing.id); m.close(); UIx.toast('已删除', 'ok'); }
        });
      });
    }

    setTimeout(function () { amountEl.focus(); }, 60);
  }

  return { render: render, openForm: openForm };
})();
