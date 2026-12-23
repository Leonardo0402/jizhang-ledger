/* 预算页:按分类设置月度预算,进度条与超支提示 */
window.Views = window.Views || {};
Views.budgets = (function () {
  'use strict';
  var U = window.AppUtils;
  var S = window.AppStore;
  var UIx = window.UI;
  var month = U.currentMonth();

  function render(el) {
    var root = el;
    var st = S.budgetStatus(month);
    var totalBudget = st.reduce(function (s, x) { return s + x.budget; }, 0);
    var totalSpent = st.reduce(function (s, x) { return s + x.spent; }, 0);
    var totalPct = totalBudget > 0 ? totalSpent / totalBudget : null;

    var rows = st.map(function (c) {
      var barCls = '';
      var width = 0;
      if (c.pct !== null) {
        width = Math.min(100, c.pct * 100);
        barCls = c.pct > 1 ? ' over' : c.pct > 0.8 ? ' warn' : '';
      }
      var status;
      if (c.budget <= 0) {
        status = c.spent > 0 ? '<span class="tag over">未设预算</span>' : '<span style="color:var(--text-3)">—</span>';
      } else if (c.spent > c.budget) {
        status = '<span class="over-text">超支 ' + U.money(c.spent - c.budget) + '</span>';
      } else {
        status = '剩余 ' + U.money(c.budget - c.spent);
      }
      return (
        '<div class="budget-row">' +
        '  <div class="budget-name">' + c.icon + ' ' + U.esc(c.name) + '</div>' +
        '  <input class="input budget-input" inputmode="decimal" placeholder="未设置" data-cat="' + c.categoryId + '" value="' + (c.budget ? U.centsToYuan(c.budget) : '') + '">' +
        '  <div class="progress"><div class="progress-bar' + barCls + '" style="width:' + width + '%"></div></div>' +
        '  <div class="budget-spent">已支出 ' + U.money(c.spent) + '</div>' +
        '  <div class="budget-status">' + status + '</div>' +
        '</div>'
      );
    }).join('');

    root.innerHTML =
      '<div class="filter-bar">' +
      '  <span class="month-nav">' +
      '    <button id="b-prev" title="上个月">‹</button>' +
      '    <span class="month-text" id="b-text">' + U.monthLabelCN(month) + '</span>' +
      '    <button id="b-next" title="下个月">›</button>' +
      '  </span>' +
      '  <button class="btn btn-sm btn-ghost" id="b-now">本月</button>' +
      '  <button class="btn btn-sm btn-ghost" id="b-copy">复制上月预算</button>' +
      '</div>' +
      '<div class="card">' +
      '  <div class="budget-total">' +
      '    <div><div class="stat-label">本月总预算</div><div class="stat-value bt-value">' + U.money(totalBudget) + '</div></div>' +
      '    <div><div class="stat-label">已支出</div><div class="stat-value expense bt-value">' + U.money(totalSpent) + '</div></div>' +
      '    <div class="progress bt-bar">' +
      '      <div class="progress-bar' + (totalPct === null ? '' : totalPct > 1 ? ' over' : totalPct > 0.8 ? ' warn' : '') + '" style="width:' + (totalPct === null ? 0 : Math.min(100, totalPct * 100)) + '%"></div>' +
      '    </div>' +
      '    <div class="bt-pct">' + (totalPct === null ? '未设置' : Math.round(totalPct * 100) + '%') + '</div>' +
      '  </div>' +
      '  <div id="budget-rows">' + rows + '</div>' +
      '</div>' +
      '<p class="hint">在输入框中填写当月各分类的预算金额(元),清空即取消该分类预算。支出超过预算会红色高亮。</p>';

    root.querySelector('#b-prev').addEventListener('click', function () { month = U.shiftMonth(month, -1); render(root); });
    root.querySelector('#b-next').addEventListener('click', function () { month = U.shiftMonth(month, 1); render(root); });
    root.querySelector('#b-now').addEventListener('click', function () { month = U.currentMonth(); render(root); });
    root.querySelector('#b-copy').addEventListener('click', function () {
      var n = S.copyBudgets(U.shiftMonth(month, -1), month);
      UIx.toast(n ? '已复制 ' + n + ' 条预算' : '上月没有可复制的预算', n ? 'ok' : '');
    });

    /* 提交单个预算输入;值没变化时跳过,避免无谓重渲染 */
    function commitBudget(input) {
      var raw = input.value.trim();
      var catId = input.getAttribute('data-cat');
      var cents = raw === '' ? 0 : U.toCents(raw);
      if (cents === null || cents < 0) {
        UIx.toast('金额格式不正确', 'err');
        render(root);
        return;
      }
      var current = S.budgetStatus(month).find(function (x) { return x.categoryId === catId; });
      var curBudget = current ? current.budget : 0;
      if (curBudget === cents) return;
      S.setBudget(month, catId, cents);
    }

    /* 回车直接提交 */
    root.querySelector('#budget-rows').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('budget-input')) {
        e.target.blur();
      }
    });
    /* 失焦保存(focusout 可靠冒泡;change 在部分浏览器作为兜底) */
    root.querySelector('#budget-rows').addEventListener('focusout', function (e) {
      if (e.target.classList && e.target.classList.contains('budget-input')) commitBudget(e.target);
    });
    root.querySelector('#budget-rows').addEventListener('change', function (e) {
      if (e.target.classList && e.target.classList.contains('budget-input')) commitBudget(e.target);
    });
  }

  return { render: render };
})();
