/* 「我的」(#/more):概览数字 + 账户/债务/预算/设置 入口 + 安装到手机 + 本地数据说明。只读,不写 store。 */
window.Views = window.Views || {};
Views.more = (function () {
  'use strict';
  var U = window.AppUtils;
  var S = window.AppStore;
  var UIx = window.UI;

  function menuItem(href, icon, title, sub) {
    return (
      '<a class="more-menu-item" href="' + href + '">' +
      '  <span class="more-menu-icon">' + icon + '</span>' +
      '  <span class="more-menu-main">' +
      '    <span class="more-menu-title">' + U.esc(title) + '</span>' +
      '    <span class="more-menu-sub">' + sub + '</span>' +
      '  </span>' +
      '  <span class="more-menu-arrow">›</span>' +
      '</a>'
    );
  }

  function render(el) {
    var root = el;
    var month = U.currentMonth();
    var totalAssets = S.totalAssets();
    var debt = S.debtSummary();
    var monthTot = S.monthTotals(month);
    var accounts = S.activeAccounts();
    var budgets = S.budgetStatus(month);

    var budgetCount = budgets.filter(function (b) { return b.budget > 0; }).length;
    var unpaidBills = debt.bills.filter(function (b) { return b.remaining > 0; }).length;

    /* 债务副标题:无账单 / 已结清 / 待还 N 期 */
    var debtSub;
    if (!debt.bills.length) {
      debtSub = '暂无账单';
    } else if (debt.remaining <= 0) {
      debtSub = '已全部结清';
    } else {
      debtSub = '待还 ' + U.money(debt.remaining) + ' · ' + unpaidBills + ' 期';
    }

    var accountSub = accounts.length + ' 个账户 · 总资产 ' + U.money(totalAssets);
    var budgetSub = budgetCount > 0 ? '本月已设 ' + budgetCount + ' 个分类预算' : '本月还未设置预算';

    var pwa = window.PWA || null;
    var installHtml;
    if (pwa && pwa.isStandalone && pwa.isStandalone()) {
      installHtml = '<div class="more-install more-install-ok">✓ 正在以应用模式运行</div>';
    } else if (pwa && pwa.canInstall && pwa.canInstall()) {
      installHtml =
        '<div class="more-install">' +
        '  <p class="more-install-desc">可将本应用安装到手机桌面,像原生 App 一样离线使用。</p>' +
        '  <button type="button" class="btn btn-primary" id="more-install">安装到手机桌面</button>' +
        '</div>';
    } else {
      installHtml =
        '<div class="more-install">' +
        '  <p class="more-install-desc">在安卓 Chrome 浏览器菜单中选择「添加到主屏幕」或「安装应用」即可。</p>' +
        '  <p class="hint">注意:需通过 https 地址访问才可安装,直接以 file:// 打开页面不支持安装。</p>' +
        '</div>';
    }

    root.innerHTML =
      '<div class="more-wrap">' +
      '  <div class="card more-summary">' +
      '    <div class="more-stat"><div class="more-stat-label">总资产</div>' +
      '      <div class="more-stat-value">' + U.money(totalAssets) + '</div></div>' +
      '    <div class="more-stat"><div class="more-stat-label">花呗待还</div>' +
      '      <div class="more-stat-value expense">' + U.money(debt.remaining) + '</div></div>' +
      '    <div class="more-stat"><div class="more-stat-label">本月支出</div>' +
      '      <div class="more-stat-value expense">' + U.money(monthTot.expense) + '</div></div>' +
      '  </div>' +
      '  <div class="card">' +
      '    <div class="card-title">常用功能</div>' +
      '    <div class="more-menu">' +
      menuItem('#/accounts', '🏦', '账户管理', accountSub) +
      menuItem('#/debts', '💳', '债务(花呗)', debtSub) +
      menuItem('#/budgets', '🎯', '预算', budgetSub) +
      menuItem('#/settings', '⚙️', '设置', '分类管理、数据备份与安装') +
      '    </div>' +
      '  </div>' +
      '  <div class="card">' +
      '    <div class="card-title">安装到手机</div>' + installHtml +
      '  </div>' +
      '  <div class="card more-data-note">' +
      '    <p class="hint">数据仅保存在本机浏览器(localStorage),不会上传服务器;建议定期到「设置」导出 JSON 备份。</p>' +
      '    <a class="link" href="#/settings">去备份 →</a>' +
      '  </div>' +
      '</div>';

    /* 安装按钮:绑定在本次重建的 more-wrap 上,避免监听器叠加 */
    var installBtn = root.querySelector('#more-install');
    if (installBtn) {
      installBtn.addEventListener('click', function () {
        if (!pwa || !pwa.promptInstall) {
          UIx.toast('当前环境不支持安装', '');
          return;
        }
        var ret;
        try {
          ret = pwa.promptInstall();
        } catch (e) {
          UIx.toast('当前环境不支持安装', '');
          return;
        }
        if (ret && typeof ret.then === 'function') {
          ret.then(function (r) {
            if (r && r.outcome === 'accepted') {
              UIx.toast('安装成功,可从桌面启动', 'ok');
            } else {
              UIx.toast('已取消安装', '');
            }
          }).catch(function () { UIx.toast('已取消安装', ''); });
        }
      });
    }
  }

  return { render: render };
})();
