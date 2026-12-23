/* 应用入口:布局骨架、hash 路由、全局「记一笔」、手机底部标签栏。依赖此前加载的全部模块。
 * 桌面端:左侧侧栏展示全部模块;手机端(<=860px):隐藏侧栏,底部 5 格 tabbar(总览/明细/记一笔/分析/我的),
 * 「我的」(#/more)聚合 账户/债务/预算/设置 入口。 */
(function () {
  'use strict';
  var VIEWS = [
    { id: 'dashboard', label: '总览', icon: '📊', sub: '本月收支一目了然', side: true },
    { id: 'records', label: '明细', icon: '📋', sub: '每一笔收入与支出', side: true },
    { id: 'analysis', label: '分析', icon: '📈', sub: '看懂你的钱花在了哪里', side: true },
    { id: 'accounts', label: '账户', icon: '🏦', sub: '账户余额与转账', side: true, group: 'more' },
    { id: 'debts', label: '债务', icon: '💳', sub: '花呗账单与还款记录', side: true, group: 'more' },
    { id: 'budgets', label: '预算', icon: '🎯', sub: '控制每月开销', side: true, group: 'more' },
    { id: 'settings', label: '设置', icon: '⚙️', sub: '分类、备份与数据管理', side: true, group: 'more' },
    { id: 'more', label: '我的', icon: '👤', sub: '账户、债务、预算与设置', side: false }
  ];
  /* 手机端底部标签栏:中间是凸起的「记一笔」按钮 */
  var TABS = [
    { id: 'dashboard', label: '总览', icon: '📊' },
    { id: 'records', label: '明细', icon: '📋' },
    { add: true },
    { id: 'analysis', label: '分析', icon: '📈' },
    { id: 'more', label: '我的', icon: '👤' }
  ];

  function findView(id) {
    for (var i = 0; i < VIEWS.length; i++) if (VIEWS[i].id === id) return VIEWS[i];
    return null;
  }

  function route() {
    var h = location.hash.replace(/^#\/?/, '');
    return findView(h) ? h : 'dashboard';
  }

  /* 当前路由应该高亮哪个手机 tab:子页面(账户/债务/预算/设置)归到「我的」 */
  function activeTab(id) {
    var v = findView(id);
    return v && v.group ? v.group : id;
  }

  function buildSkeleton() {
    var navHtml = VIEWS.filter(function (v) { return v.side; }).map(function (v) {
      return '<a class="nav-item" data-v="' + v.id + '" href="#/' + v.id + '">' +
        '<span class="nicon">' + v.icon + '</span>' + v.label + '</a>';
    }).join('');
    var tabsHtml = TABS.map(function (t) {
      if (t.add) {
        return '<button type="button" class="tab-add" id="tab-add-tx" aria-label="记一笔">' +
          '<span class="tab-add-circle">＋</span><span class="tab-add-label">记一笔</span></button>';
      }
      return '<a data-v="' + t.id + '" href="#/' + t.id + '">' +
        '<span class="ticon">' + t.icon + '</span>' + t.label + '</a>';
    }).join('');
    document.getElementById('app').innerHTML =
      '<aside class="sidebar">' +
      '  <div class="brand">📒 家庭记账本</div>' + navHtml +
      '  <div class="sidebar-foot">纯本地存储<br>数据不会上传</div>' +
      '</aside>' +
      '<main class="main"><div class="page">' +
      '  <div class="page-head">' +
      '    <div><h1 class="page-title" id="page-title"></h1><div class="page-sub" id="page-sub"></div></div>' +
      '    <div class="head-ops"><button class="btn btn-primary" id="btn-add-tx">＋ 记一笔</button></div>' +
      '  </div>' +
      '  <div id="view"></div>' +
      '</div></main>' +
      '<nav class="tabbar" aria-label="主导航">' + tabsHtml + '</nav>';
  }

  function render() {
    var id = route();
    var meta = findView(id);
    var tab = activeTab(id);
    document.querySelectorAll('.nav-item').forEach(function (a) {
      a.classList.toggle('active', a.dataset.v === id);
    });
    document.querySelectorAll('.tabbar a[data-v]').forEach(function (a) {
      a.classList.toggle('active', a.dataset.v === tab);
    });
    document.getElementById('page-title').textContent = meta.label;
    document.getElementById('page-sub').textContent = meta.sub;
    var view = window.Views[id];
    var viewEl = document.getElementById('view');
    if (!view) {
      viewEl.innerHTML = '<div class="card"><div class="empty">该页面暂时不可用</div></div>';
      return;
    }
    view.render(viewEl);
  }

  function openAddTx() {
    window.Views.records.openForm();
  }

  function boot() {
    window.AppStore.load();
    buildSkeleton();
    window.AppStore.subscribe(render);
    document.getElementById('btn-add-tx').addEventListener('click', openAddTx);
    document.getElementById('tab-add-tx').addEventListener('click', openAddTx);
    window.addEventListener('hashchange', render);
    if (window.PWA && window.PWA.init) window.PWA.init();
    render();
  }

  /* ECharts 异步加载完成后重绘图表:重建当前视图,让占位符换成真实图表。
     用户正在输入或弹窗打开时跳过,避免打断操作。 */
  function refreshCharts() {
    var ae = document.activeElement;
    if (ae && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName)) return;
    if (document.querySelector('.modal-mask')) return;
    render();
  }

  window.App = {
    openAddTx: openAddTx,
    refreshCharts: refreshCharts
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();