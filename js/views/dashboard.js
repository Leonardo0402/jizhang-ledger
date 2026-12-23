/* 总览页:提醒条 + 本月统计卡片 + 趋势图 + 分类占比 + 最近记录 */
window.Views = window.Views || {};
Views.dashboard = (function () {
  'use strict';
  var U = window.AppUtils;
  var S = window.AppStore;
  var pieKind = 'expense'; // 'expense' | 'income'

  function renderPie(month) {
    var totals = S.categoryTotals(month, pieKind);
    var items = totals.slice(0, 8).map(function (x) {
      return { name: x.name, value: x.total };
    });
    if (totals.length > 8) {
      var rest = totals.slice(8).reduce(function (s, x) { return s + x.total; }, 0);
      items.push({ name: '其他', value: rest });
    }
    window.Charts.pie(document.getElementById('pie-chart'), items);
    var titleEl = document.getElementById('pie-title');
    if (titleEl) {
      var sum = totals.reduce(function (s, x) { return s + x.total; }, 0);
      titleEl.textContent = (pieKind === 'expense' ? '本月支出 ' : '本月收入 ') + U.money(sum);
    }
  }

  function alertItem(tone, icon, html, href, linkText) {
    return '<div class="alert-item ' + tone + '">' +
      '<span class="alert-ic">' + icon + '</span>' +
      '<span class="alert-body">' + html + '</span>' +
      (href ? '<a class="alert-link" href="' + href + '">' + U.esc(linkText) + ' →</a>' : '') +
      '</div>';
  }

  /* 只根据已有记录生成提醒:花呗待还、预算超支、备份过旧。不做预测。 */
  function alertsHtml(debt) {
    var items = [];
    var cm = U.currentMonth();
    var nm = U.shiftMonth(cm, 1);

    var soon = debt.bills.filter(function (b) {
      return b.remaining > 0 && (b.debt.month === cm || b.debt.month === nm);
    });
    if (soon.length) {
      var soonSum = soon.reduce(function (s, b) { return s + b.remaining; }, 0);
      var hasCur = soon.some(function (b) { return b.debt.month === cm; });
      var text = hasCur
        ? '花呗本月待还 ' + U.money(soon.reduce(function (s, b) { return s + (b.debt.month === cm ? b.remaining : 0); }, 0)) +
          (soon.length > 1 ? '，加下月共 ' + U.money(soonSum) : '')
        : '花呗下月待还 ' + U.money(soonSum);
      items.push(alertItem(hasCur ? 'warn' : 'info', '💳', text, '#/debts', '去还款'));
    }

    var over = S.budgetStatus(cm).filter(function (x) { return x.budget > 0 && x.spent > x.budget; });
    if (over.length) {
      var overText = over.slice(0, 2).map(function (x) {
        return U.esc(x.name) + ' 超支 ' + U.money(x.spent - x.budget);
      }).join('、') + (over.length > 2 ? ' 等' : '');
      items.push(alertItem('danger', '🎯', '本月有 ' + over.length + ' 个分类超预算：' + overText, '#/budgets', '看预算'));
    }

    var d = S.getAll();
    if (d.transactions.length > 0) {
      var last = d.meta.lastBackupAt;
      var days = -1;
      if (last) {
        var t = Date.parse(last);
        if (!isNaN(t)) days = Math.floor((Date.now() - t) / 86400000);
      }
      if (days < 0 || days >= 7) {
        var msg = days < 0
          ? '还没有导出过备份。数据只保存在这台设备的浏览器里，清理浏览器数据会丢失账目。'
          : '距上次备份已 ' + days + ' 天。数据只保存在这台设备的浏览器里，建议导出 JSON 备份。';
        items.push(alertItem('info', '💾', msg, '#/settings', '去备份'));
      }
    }
    if (!items.length) return '';
    return '<div class="alert-list">' + items.join('') + '</div>';
  }

  function render(el) {
    var month = U.currentMonth();
    var t = S.monthTotals(month);
    var assets = S.totalAssets();
    var activeCount = S.getAll().accounts.filter(function (a) { return !a.archived; }).length;
    var recent = S.recentTransactions(8);
    var hasAny = S.getAll().transactions.length > 0;
    var debt = S.debtSummary();
    var debtUnpaid = debt.bills.filter(function (b) { return b.remaining > 0; }).length;

    var hero = hasAny ? '' :
      '<div class="card"><div class="empty"><div class="big">👋</div>' +
      '<div>欢迎使用家庭记账本,记下第一笔账吧</div>' +
      '<div style="margin-top:12px"><button class="btn btn-primary" id="hero-add">＋ 记一笔</button></div></div></div>';

    var debtCard = debt.total > 0
      ? '<div class="stat-card"><div class="stat-label">花呗待还</div><div class="stat-value expense">' + U.money(debt.remaining) + '</div>' +
        '<div class="stat-sub">' + (debtUnpaid ? debtUnpaid + ' 期未清 · <a href="#/debts">去还款</a>' : '已全部结清 🎉') + '</div></div>'
      : '';

    el.innerHTML =
      hero +
      alertsHtml(debt) +
      '<div class="stat-grid' + (debt.total > 0 ? ' five' : '') + '">' +
      '  <div class="stat-card"><div class="stat-label">本月收入</div><div class="stat-value income">' + U.money(t.income) + '</div></div>' +
      '  <div class="stat-card"><div class="stat-label">本月支出</div><div class="stat-value expense">' + U.money(t.expense) + '</div></div>' +
      '  <div class="stat-card"><div class="stat-label">本月结余</div><div class="stat-value">' + U.money(t.balance) + '</div><div class="stat-sub">' + U.monthLabelCN(month) + '</div></div>' +
      '  <div class="stat-card"><div class="stat-label">总资产</div><div class="stat-value">' + U.money(assets) + '</div><div class="stat-sub">' + activeCount + ' 个账户</div></div>' +
      debtCard +
      '</div>' +
      '<div class="grid-2">' +
      '  <div class="card"><div class="card-title">近 6 个月收支趋势 <a href="#/analysis" class="link">查看分析 →</a></div><div class="chart" id="trend-chart"></div></div>' +
      '  <div class="card"><div class="card-title"><span id="pie-title"></span>' +
      '    <span class="pie-toggle">' +
      '      <button type="button" data-k="expense" class="' + (pieKind === 'expense' ? 'active' : '') + '">支出</button>' +
      '      <button type="button" data-k="income" class="' + (pieKind === 'income' ? 'active' : '') + '">收入</button>' +
      '    </span></div>' +
      '    <div class="chart" id="pie-chart"></div></div>' +
      '</div>' +
      '<div class="card">' +
      '  <div class="card-title">最近记录 <a href="#/records" class="link">查看全部 →</a></div>' +
      '  <div id="recent-list"></div>' +
      '</div>';

    var heroBtn = document.getElementById('hero-add');
    if (heroBtn) heroBtn.addEventListener('click', function () { Views.records.openForm(); });

    el.querySelectorAll('.pie-toggle button').forEach(function (b) {
      b.addEventListener('click', function () {
        pieKind = b.dataset.k;
        el.querySelectorAll('.pie-toggle button').forEach(function (x) {
          x.classList.toggle('active', x.dataset.k === pieKind);
        });
        renderPie(month);
      });
    });

    window.Charts.trend(document.getElementById('trend-chart'), S.monthlySeries(month, 6));
    renderPie(month);

    var listEl = document.getElementById('recent-list');
    listEl.innerHTML = recent.length
      ? recent.map(function (tx) { return window.UI.txRow(tx, { showDate: true }); }).join('')
      : window.UI.emptyState('🧾', '还没有记录');
  }

  return { render: render };
})();