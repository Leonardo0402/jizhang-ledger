/* 债务页:花呗账单列表、单期还款、提前结清、生活费/追偿款一键到账。
 * 一切以实际记录为准:到账按钮记录收入,还款按钮记录支出并冲抵对应账单。 */
window.Views = window.Views || {};
Views.debts = (function () {
  'use strict';
  var U = window.AppUtils;
  var S = window.AppStore;
  var UIx = window.UI;
  var historyOpen = null; // 当前展开还款明细的账单 id

  /* ---------- 公共 ---------- */
  function defaultAccount() {
    var meta = S.getAll().meta;
    if (meta.quickAccount) {
      var a = S.getAccount(meta.quickAccount);
      if (a && !a.archived) return a.id;
    }
    var alipay = S.activeAccounts().find(function (x) { return x.type === 'alipay'; });
    if (alipay) return alipay.id;
    var first = S.activeAccounts()[0];
    return first ? first.id : '';
  }

  function accountOptionsHtml(selectedId) {
    return S.activeAccounts().map(function (a) {
      return '<option value="' + a.id + '"' + (a.id === selectedId ? ' selected' : '') + '>' +
        U.ACCOUNT_TYPES[a.type].icon + ' ' + U.esc(a.name) + '</option>';
    }).join('');
  }

  function errOf(body, id, msg) { body.querySelector('#' + id).textContent = msg || ''; }

  /* ---------- 一键到账(生活费 / 追偿款) ---------- */
  function quickIncome(kind) {
    var cfg = kind === 'refund'
      ? { catName: '追偿款', title: '追偿款到账', note: '追偿款到账' }
      : { catName: '生活费', title: '生活费到账', note: '生活费到账' };
    var cat = S.getAll().categories.find(function (c) {
      return c.kind === 'income' && c.name === cfg.catName;
    });
    if (!cat) { UIx.toast('缺少「' + cfg.catName + '」分类', 'err'); return; }

    var month = U.currentMonth();
    var recs = S.getAll().transactions.filter(function (t) {
      return t.type === 'income' && t.categoryId === cat.id && U.monthOf(t.date) === month;
    });
    var recSum = recs.reduce(function (s, t) { return s + t.amount; }, 0);
    var hint = recs.length
      ? '<p class="hint" style="color:var(--orange)">⚠ 本月已记录' + cfg.catName + '到账 ' + recs.length +
        ' 笔,共 ' + U.money(recSum) + ',确认前请核对,避免重复记录。</p>'
      : '';

    var body = document.createElement('div');
    body.innerHTML =
      '<div class="form-item"><div class="amount-wrap"><span class="yen">¥</span>' +
      '  <input class="amount-input" id="qi-amount" inputmode="decimal" value="2000.00"></div></div>' +
      '<div class="form-item"><label class="form-label">到账账户</label>' +
      '  <select class="select" id="qi-acc" style="width:100%">' + accountOptionsHtml(defaultAccount()) + '</select></div>' +
      '<div class="form-item"><label class="form-label">日期</label>' +
      '  <input type="date" class="input" id="qi-date" style="width:100%" value="' + U.todayStr() + '"></div>' +
      hint +
      '<div class="form-error" id="qi-err"></div>' +
      '<div class="modal-foot">' +
      '  <button class="btn btn-ghost" id="qi-cancel">取消</button>' +
      '  <button class="btn btn-primary" id="qi-ok">确认到账</button>' +
      '</div>';
    var m = UIx.openModal({ title: cfg.title, body: body, dismissable: false });

    body.querySelector('#qi-cancel').addEventListener('click', m.close);
    body.querySelector('#qi-ok').addEventListener('click', function () {
      errOf(body, 'qi-err');
      var cents = U.toCents(body.querySelector('#qi-amount').value);
      if (cents === null || cents <= 0) { errOf(body, 'qi-err', '请输入大于 0 的金额'); return; }
      var acc = body.querySelector('#qi-acc').value;
      if (!acc) { errOf(body, 'qi-err', '请选择到账账户'); return; }
      try {
        S.addTransaction({
          type: 'income', amount: cents, categoryId: cat.id, accountId: acc,
          date: body.querySelector('#qi-date').value, note: cfg.note
        });
        S.setQuickAccount(acc);
        m.close();
        UIx.toast('已记录 ' + U.money(cents) + ' 到账', 'ok');
      } catch (e) { errOf(body, 'qi-err', e.message); }
    });
    setTimeout(function () { body.querySelector('#qi-amount').select(); }, 60);
  }

  /* ---------- 单期账单还款 ---------- */
  function payDialog(bill) {
    var remaining = S.debtRemaining(bill.id);
    var body = document.createElement('div');
    body.innerHTML =
      '<p class="hint" style="margin-top:0">' + U.monthLabelCN(bill.month) + '账单 ' + U.money(bill.amount) +
      ' · 已还 ' + U.money(bill.amount - remaining) + ' · 待还 <b>' + U.money(remaining) + '</b></p>' +
      '<div class="form-item"><div class="amount-wrap"><span class="yen">¥</span>' +
      '  <input class="amount-input" id="dp-amount" inputmode="decimal" value="' + U.centsToYuan(remaining) + '"></div></div>' +
      '<div class="form-item"><label class="form-label">扣款账户</label>' +
      '  <select class="select" id="dp-acc" style="width:100%">' + accountOptionsHtml(defaultAccount()) + '</select></div>' +
      '<div class="form-item"><label class="form-label">日期</label>' +
      '  <input type="date" class="input" id="dp-date" style="width:100%" value="' + U.todayStr() + '"></div>' +
      '<p class="hint">支持部分还款;金额不能超过该账单待还。</p>' +
      '<div class="form-error" id="dp-err"></div>' +
      '<div class="modal-foot">' +
      '  <button class="btn btn-ghost" id="dp-cancel">取消</button>' +
      '  <button class="btn btn-primary" id="dp-ok">记录还款</button>' +
      '</div>';
    var m = UIx.openModal({ title: '花呗还款 · ' + U.monthLabelCN(bill.month), body: body, dismissable: false });

    body.querySelector('#dp-cancel').addEventListener('click', m.close);
    body.querySelector('#dp-ok').addEventListener('click', function () {
      errOf(body, 'dp-err');
      var cents = U.toCents(body.querySelector('#dp-amount').value);
      if (cents === null || cents <= 0) { errOf(body, 'dp-err', '请输入大于 0 的金额'); return; }
      try {
        S.recordDebtPayment(bill.id, {
          amount: cents,
          accountId: body.querySelector('#dp-acc').value,
          date: body.querySelector('#dp-date').value
        });
        S.setQuickAccount(body.querySelector('#dp-acc').value);
        m.close();
        var left = S.debtRemaining(bill.id);
        UIx.toast('已还款 ' + U.money(cents) + (left > 0 ? ',该账单待还 ' + U.money(left) : ',该账单已清零 🎉'), 'ok');
      } catch (e) { errOf(body, 'dp-err', e.message); }
    });
  }

  /* ---------- 提前结清 ---------- */
  function settleDialog() {
    var sum = S.debtSummary();
    var unpaid = sum.bills.filter(function (b) { return b.remaining > 0; });
    if (!unpaid.length) { UIx.toast('所有账单已清零 🎉', 'ok'); return; }
    var body = document.createElement('div');
    body.innerHTML =
      '<p class="hint" style="margin-top:0">将一次性还清全部 <b>' + unpaid.length + '</b> 期待还账单,合计 <b>' +
      U.money(sum.remaining) + '</b>:</p>' +
      '<p class="hint">' + unpaid.map(function (b) {
        return U.monthLabelCN(b.debt.month) + ' ' + U.money(b.remaining);
      }).join(' + ') + '</p>' +
      '<div class="form-item"><label class="form-label">手续费(元,选填)</label>' +
      '  <input class="input" id="st-fee" inputmode="decimal" style="width:100%" placeholder="0.00"></div>' +
      '<div class="form-item"><label class="form-label">扣款账户</label>' +
      '  <select class="select" id="st-acc" style="width:100%">' + accountOptionsHtml(defaultAccount()) + '</select></div>' +
      '<div class="form-item"><label class="form-label">日期</label>' +
      '  <input type="date" class="input" id="st-date" style="width:100%" value="' + U.todayStr() + '"></div>' +
      '<p class="hint">实际结清金额请以支付宝「提前结清」页面显示为准;如有差额,可在账单明细中编辑账单金额。</p>' +
      '<div class="form-error" id="st-err"></div>' +
      '<div class="modal-foot">' +
      '  <button class="btn btn-ghost" id="st-cancel">取消</button>' +
      '  <button class="btn btn-danger" id="st-ok">确认结清 ' + U.money(sum.remaining) + '</button>' +
      '</div>';
    var m = UIx.openModal({ title: '提前结清剩余账单', body: body, dismissable: false });

    body.querySelector('#st-cancel').addEventListener('click', m.close);
    body.querySelector('#st-ok').addEventListener('click', function () {
      errOf(body, 'st-err');
      var rawFee = body.querySelector('#st-fee').value.trim();
      var fee = rawFee ? U.toCents(rawFee) : 0;
      if (fee === null) { errOf(body, 'st-err', '手续费格式不正确'); return; }
      try {
        var r = S.settleAllDebts({
          accountId: body.querySelector('#st-acc').value,
          date: body.querySelector('#st-date').value,
          feeCents: fee
        });
        S.setQuickAccount(body.querySelector('#st-acc').value);
        m.close();
        UIx.toast('已结清 ' + r.bills + ' 期共 ' + U.money(r.total) +
          (r.fee > 0 ? ',手续费 ' + U.money(r.fee) : '') + ',债务清零 🎉', 'ok');
      } catch (e) { errOf(body, 'st-err', e.message); }
    });
  }

  /* ---------- 添加/编辑账单 ---------- */
  function billDialog(bill) {
    var editing = !!bill;
    var body = document.createElement('div');
    body.innerHTML =
      '<div class="form-item"><label class="form-label">账单月份</label>' +
      '  <input type="month" class="input" id="bd-month" style="width:100%" value="' + (editing ? bill.month : U.currentMonth()) + '"></div>' +
      '<div class="form-item"><label class="form-label">应还金额(元)</label>' +
      '  <input class="input" id="bd-amount" inputmode="decimal" style="width:100%" placeholder="0.00" value="' + (editing ? U.centsToYuan(bill.amount) : '') + '"></div>' +
      '<div class="form-item"><label class="form-label">备注(选填)</label>' +
      '  <input class="input" id="bd-note" style="width:100%" maxlength="30" placeholder="选填" value="' + U.esc(editing ? bill.note : '') + '"></div>' +
      '<div class="form-error" id="bd-err"></div>' +
      '<div class="modal-foot">' +
      '  <button class="btn btn-ghost" id="bd-cancel">取消</button>' +
      '  <button class="btn btn-primary" id="bd-ok">保存</button>' +
      '</div>';
    var m = UIx.openModal({ title: editing ? '编辑账单' : '添加账单', body: body, dismissable: false });

    body.querySelector('#bd-cancel').addEventListener('click', m.close);
    body.querySelector('#bd-ok').addEventListener('click', function () {
      errOf(body, 'bd-err');
      var month = body.querySelector('#bd-month').value;
      var cents = U.toCents(body.querySelector('#bd-amount').value);
      if (!U.isValidMonth(month)) { errOf(body, 'bd-err', '请选择账单月份'); return; }
      if (cents === null || cents <= 0) { errOf(body, 'bd-err', '请输入大于 0 的金额'); return; }
      try {
        if (editing) S.updateDebt(bill.id, { month: month, amount: cents, note: body.querySelector('#bd-note').value });
        else S.addDebt({ month: month, amount: cents, note: body.querySelector('#bd-note').value });
        m.close();
        UIx.toast('已保存', 'ok');
      } catch (e) { errOf(body, 'bd-err', e.message); }
    });
  }

  /* ---------- 页面渲染 ---------- */
  function historyHtml(b) {
    var pays = S.debtPayments(b.debt.id);
    return (
      '<div class="debt-history">' +
      (pays.length
        ? pays.map(function (t) {
          return '<div class="pay-row">' +
            '<span>' + U.esc(t.date) + '</span>' +
            '<span class="grow">' + U.esc(t.note || '还款') + '</span>' +
            '<b>-' + U.money(t.amount) + '</b>' +
            '<button class="icon-btn" data-act="del-pay" data-tx="' + t.id + '" title="删除该笔还款记录">🗑️</button>' +
            '</div>';
        }).join('')
        : '<div class="hint" style="margin:0">还没有还款记录</div>') +
      '<div class="hist-ops">' +
      '  <button class="btn btn-sm btn-ghost" data-act="edit-bill" data-id="' + b.debt.id + '">编辑账单</button>' +
      '  <button class="btn btn-sm btn-danger-soft" data-act="del-bill" data-id="' + b.debt.id + '">删除账单</button>' +
      '</div>' +
      '</div>'
    );
  }

  function render(el) {
    var root = el;
    var sum = S.debtSummary();
    var unpaidCount = sum.bills.filter(function (b) { return b.remaining > 0; }).length;
    var pct = sum.total > 0 ? Math.round(sum.paid / sum.total * 100) : 0;

    var cm = U.currentMonth(), nm = U.shiftMonth(cm, 1);
    var soon = sum.bills.filter(function (b) {
      return b.remaining > 0 && (b.debt.month === cm || b.debt.month === nm);
    });
    var soonTotal = soon.reduce(function (s, b) { return s + b.remaining; }, 0);
    var soonText = soon.length
      ? soon.map(function (b) { return U.monthLabelCN(b.debt.month) + ' <b>' + U.money(b.remaining) + '</b>'; }).join(' + ') +
        ',合计 <b>' + U.money(soonTotal) + '</b>'
      : '未来两期没有待还账单';

    var billsHtml = sum.bills.map(function (b) {
      var d = b.debt;
      var billPct = d.amount > 0 ? Math.min(100, Math.round(b.paid / d.amount * 100)) : 0;
      var status = b.remaining <= 0
        ? '<span class="tag ok">已清</span>'
        : b.paid > 0 ? '<span class="tag part">部分还款</span>' : '<span class="tag">待还</span>';
      var open = d.id === historyOpen;
      return (
        '<div class="debt-row" data-id="' + d.id + '">' +
        '  <div class="debt-main">' +
        '    <div class="debt-month">' + U.monthLabelCN(d.month) + status +
        (d.note ? ' <span class="li-note">' + U.esc(d.note) + '</span>' : '') + '</div>' +
        '    <div class="debt-info">账单 ' + U.money(d.amount) + ' · 已还 ' + U.money(b.paid) +
        ' · 待还 <b>' + U.money(b.remaining) + '</b></div>' +
        '    <div class="progress"><div class="progress-bar" style="width:' + billPct + '%"></div></div>' +
        '  </div>' +
        '  <div class="debt-ops">' +
        (b.remaining > 0 ? '<button class="btn btn-sm btn-primary" data-act="pay" data-id="' + d.id + '">还款</button>' : '') +
        '    <button class="btn btn-sm btn-ghost" data-act="toggle" data-id="' + d.id + '">' + (open ? '收起' : '明细') + '</button>' +
        '  </div>' +
        '</div>' +
        (open ? historyHtml(b) : '')
      );
    }).join('');

    root.innerHTML =
      '<div class="debts-wrap">' +
      '<div class="quick-grid">' +
      '  <button class="quick-btn allow" id="btn-allowance" type="button">' +
      '    <span class="qi">🏠</span><span class="qt">生活费到账</span><span class="qs">记录 +¥2,000.00</span></button>' +
      '  <button class="quick-btn refund" id="btn-refund" type="button">' +
      '    <span class="qi">🤝</span><span class="qt">追偿款到账</span><span class="qs">记录 +¥2,000.00</span></button>' +
      '</div>' +
      '<div class="card">' +
      '  <div class="card-title">花呗债务总览' +
      '    <span class="head-ops">' +
      '      <button class="btn btn-sm btn-ghost" id="btn-add-bill">＋ 添加账单</button>' +
      '      <button class="btn btn-sm btn-primary" id="btn-settle">提前结清' + (sum.remaining > 0 ? ' ' + U.money(sum.remaining) : '') + '</button>' +
      '    </span></div>' +
      '  <div class="debt-total-nums">' +
      '    <div><div class="stat-label">总欠款</div><div class="stat-value dt-value">' + U.money(sum.total) + '</div></div>' +
      '    <div><div class="stat-label">已还</div><div class="stat-value income dt-value">' + U.money(sum.paid) + '</div></div>' +
      '    <div><div class="stat-label">剩余待还</div><div class="stat-value expense dt-value">' + U.money(sum.remaining) + '</div></div>' +
      '  </div>' +
      '  <div class="progress" style="margin:12px 0 4px"><div class="progress-bar" style="width:' + pct + '%"></div></div>' +
      '  <p class="hint">还款进度 ' + pct + '% · 未来两期必须支付:' + soonText + '</p>' +
      '</div>' +
      '<div class="card">' +
      '  <div class="card-title">分期账单(按月)' +
      '    <span class="tag' + (unpaidCount ? '' : ' ok') + '">' + (unpaidCount ? unpaidCount + ' 期待还' : '全部结清') + '</span></div>' +
      (sum.bills.length
        ? billsHtml
        : UIx.emptyState('💳', '没有账单,点「＋ 添加账单」录入')) +
      '</div>' +
      '<p class="hint">一切以实际记录为准:到账按钮只记录你确认收到的钱,账单只在你点「还款」后减少;删除某笔还款记录会自动恢复账单待还金额。正常还款与提前结清分别留痕,可在「明细」页查看全部记录。</p>' +
      '</div>';

    root.querySelector('#btn-allowance').addEventListener('click', function () { quickIncome('allowance'); });
    root.querySelector('#btn-refund').addEventListener('click', function () { quickIncome('refund'); });
    root.querySelector('#btn-add-bill').addEventListener('click', function () { billDialog(); });
    root.querySelector('#btn-settle').addEventListener('click', settleDialog);

    root.querySelector('.debts-wrap').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var act = btn.dataset.act;
      var id = btn.getAttribute('data-id');

      if (act === 'toggle') {
        historyOpen = historyOpen === id ? null : id;
        render(root);
        return;
      }
      if (act === 'pay') {
        var bill = S.debtSummary().bills.find(function (b) { return b.debt.id === id; });
        if (bill) payDialog(bill.debt);
        return;
      }
      if (act === 'edit-bill') {
        var d = S.debtSummary().bills.find(function (b) { return b.debt.id === id; });
        if (d) billDialog(d.debt);
        return;
      }
      if (act === 'del-bill') {
        var target = S.getDebt(id);
        if (!target) return;
        UIx.confirm({
          title: '删除账单',
          message: '确定删除 ' + U.monthLabelCN(target.month) + ' 账单(' + U.money(target.amount) + ')吗?已有还款记录的账单无法删除。',
          danger: true, okText: '删除',
          onOk: function () {
            try {
              S.deleteDebt(id);
              UIx.toast('已删除', 'ok');
            } catch (err) { UIx.toast(err.message, 'err'); }
          }
        });
        return;
      }
      if (act === 'del-pay') {
        var txId = btn.getAttribute('data-tx');
        UIx.confirm({
          title: '删除还款记录',
          message: '删除后该笔还款会从明细中移除,对应账单待还金额将自动恢复。确定删除吗?',
          danger: true, okText: '删除',
          onOk: function () { S.deleteTransaction(txId); UIx.toast('已删除,账单待还已恢复', 'ok'); }
        });
      }
    });
  }

  return { render: render };
})();
