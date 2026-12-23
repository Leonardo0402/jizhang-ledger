/* 数据分析页:KPI、财务洞察、收支趋势、分类排行、每日支出日历、星期分布、账户占比、Top 支出、花呗计划。
 * 依赖 AppAnalytics(并行任务提供);模块缺失时显示占位,不抛异常。金额单位:分。 */
window.Views = window.Views || {};
Views.analysis = (function () {
  'use strict';
  var U = window.AppUtils;
  var month = U.currentMonth();

  var WEEK_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  var TONES = ['good', 'info', 'warn', 'danger'];
  /* AI 解读结果按月份缓存在内存(不落库、不持久化):{ text, error, loading, model } */
  var llmState = {};

  function llmToast(msg, type) {
    if (window.UI && window.UI.toast) window.UI.toast(msg, type);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); resolve(); } catch (e) { reject(e); }
      document.body.removeChild(ta);
    });
  }

  /* AI 财务分析卡内容:未配置时主推「复制提示词」(不需要 Key);已配置时可一键请求 */
  function llmInner() {
    var L = window.AppLLM;
    if (!L) return '<div class="an-empty">AI 模块未加载</div>';
    var cfg = L.getConfig();
    var configured = L.isConfigured(cfg);
    var st = llmState[month] || {};
    var html = '';

    if (!configured) {
      html += '<p class="llm-tip">还没有配置 AI 服务。<b>不配置也能用</b>:点「复制分析提示词」,粘贴到任意 AI 对话框(豆包、DeepSeek、ChatGPT 等)即可得到本月解读。</p>';
      html += '<div class="llm-ops">' +
        '<button type="button" class="btn btn-primary" data-llm="copy">复制分析提示词</button>' +
        '<a class="btn btn-ghost" href="#/settings">去配置 API Key →</a>' +
        '</div>';
      html += '<p class="llm-foot">提示词只含聚合统计(收支、分类合计、预算、花呗计划),不含流水备注和任何密钥。</p>';
      return html;
    }

    html += '<div class="llm-status">已配置:<b>' + U.esc(L.providerLabel(cfg.provider)) + '</b> · ' + U.esc(cfg.model) +
      ' <span class="llm-key">' + U.esc(L.maskKey(cfg.apiKey)) + '</span></div>';
    html += '<div class="llm-ops">' +
      '<button type="button" class="btn btn-primary" data-llm="ask"' + (st.loading ? ' disabled' : '') + '>' +
      (st.loading ? 'AI 正在分析…' : '让 AI 解读本月') + '</button>' +
      '<button type="button" class="btn btn-ghost" data-llm="copy">复制提示词</button>' +
      '<a class="btn btn-ghost" href="#/settings">设置</a>' +
      '</div>';

    if (st.error) {
      html += '<div class="llm-error" role="alert">' + U.esc(st.error) + '</div>';
    }
    if (st.text) {
      html += '<div class="llm-result">' +
        '<div class="llm-result-head">AI 解读 · ' + U.esc(U.monthLabelCN(month)) + '</div>' +
        '<div class="llm-result-body">' + U.esc(st.text) + '</div>' +
        '</div>' +
        '<p class="llm-foot">由 ' + U.esc(st.model || cfg.model) + ' 生成,仅供参考;金额与负债请以账本记录为准。</p>';
    } else if (!st.loading && !st.error) {
      html += '<p class="llm-foot">点击后会把本月聚合统计直接发送到你在「设置」里填写的服务商;不经过本应用的任何服务器。流水备注不会发送。</p>';
    }
    return html;
  }

  /* 只重绘 AI 卡片并重新绑定,不触发整页重渲染(避免打断图表) */
  function refreshLlm(el) {
    var box = el.querySelector('#an-llm');
    if (!box) return;
    box.innerHTML = llmInner();
    bindLlm(el);
  }

  function bindLlm(el) {
    var box = el.querySelector('#an-llm');
    if (!box || !window.AppLLM) return;
    var copyBtn = box.querySelector('[data-llm="copy"]');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var text = '';
        try { text = window.AppLLM.buildPromptText(month); } catch (e) { llmToast('生成提示词失败:' + e.message, 'err'); return; }
        copyText(text).then(function () {
          llmToast('已复制提示词,粘贴到任意 AI 对话框即可', 'ok');
        }, function () {
          llmToast('复制失败,请检查浏览器剪贴板权限', 'err');
        });
      });
    }
    var askBtn = box.querySelector('[data-llm="ask"]');
    if (askBtn) {
      askBtn.addEventListener('click', function () {
        if (llmState[month] && llmState[month].loading) return;
        var cfg = window.AppLLM.getConfig();
        llmState[month] = { loading: true, model: cfg.model };
        refreshLlm(el);
        window.AppLLM.analyze(month).then(function (text) {
          llmState[month] = { text: text, model: cfg.model };
          refreshLlm(el);
        }, function (err) {
          llmState[month] = { error: (err && err.message) ? err.message : String(err), model: cfg.model };
          refreshLlm(el);
        });
      });
    }
  }

  /* 环比副行:pct 为比率(0~1);riseColor 'red'=支出方向(涨红跌绿),'green'=收入方向(涨绿跌红) */
  function deltaSub(pct, riseColor, noPrev) {
    if (pct === null || pct === undefined) return U.esc(noPrev || '上月无数据');
    var pctNum = Number(pct) * 100;
    if (Math.abs(pctNum) < 0.5) return '与上月持平';
    var up = pctNum > 0;
    var cls = riseColor === 'red' ? (up ? 'an-up' : 'an-down') : (up ? 'an-down' : 'an-up');
    var sign = up ? '+' : '';
    return '<span class="' + cls + '">较上月 ' + sign + Math.round(pctNum) + '%</span>';
  }

  /* 日历金额缩写:0 空;≥1000 元 x.xk;≥100 元取整;其余保留 1 位小数(整数不带) */
  function abbrev(cents) {
    if (!cents || cents <= 0) return '';
    var yuan = cents / 100;
    if (cents >= 100000) return '¥' + (yuan / 1000).toFixed(1) + 'k';
    if (cents >= 10000) return '¥' + Math.round(yuan);
    var v = Math.round(yuan * 10) / 10;
    return '¥' + (Number.isInteger(v) ? String(v) : v.toFixed(1));
  }

  function pctText(p) {
    if (p === null || p === undefined) return '—';
    return Math.round(p * 100) + '%';
  }

  function shortDate(dateStr) {
    if (!dateStr) return '';
    return parseInt(dateStr.slice(5, 7), 10) + '月' + parseInt(dateStr.slice(8, 10), 10) + '日';
  }

  function insightRow(it) {
    var tone = TONES.indexOf(it.tone) >= 0 ? it.tone : 'info';
    return '<div class="an-insight tone-' + tone + '">' +
      '<div class="an-i-icon">' + U.esc(it.icon || '💡') + '</div>' +
      '<div class="an-i-main"><div class="an-i-title">' + U.esc(it.title || '') + '</div>' +
      '<div class="an-i-text">' + U.esc(it.text || '') + '</div></div></div>';
  }

  function rankRow(item, idx, maxTotal) {
    var barWidth = maxTotal > 0 ? Math.min(100, item.total / maxTotal * 100) : 0;
    var delta = '';
    if (item.prevTotal > 0 && item.deltaPct !== null && item.deltaPct !== undefined) {
      delta = deltaSub(item.deltaPct, 'red');
    } else if (!item.prevTotal) {
      delta = '<span class="an-tag-new">新增</span>';
    }
    return '<div class="an-rank-row">' +
      '<div class="an-rank-no">' + (idx + 1) + '</div>' +
      '<div class="an-rank-icon">' + U.esc(item.icon || '📦') + '</div>' +
      '<div class="an-rank-main">' +
      '<div class="an-rank-name">' + U.esc(item.name || '') + '<span class="an-rank-count"> ' + item.count + ' 笔</span></div>' +
      '<div class="progress an-rank-bar"><div class="progress-bar" style="width:' + barWidth + '%"></div></div>' +
      '</div>' +
      '<div class="an-rank-right">' +
      '<div class="an-rank-amount">' + U.money(item.total) + '</div>' +
      '<div class="an-rank-pct">' + pctText(item.pct) + (delta ? ' · ' + delta : '') + '</div>' +
      '</div></div>';
  }

  function calCells(cal) {
    var maxExp = 0;
    (cal.weeks || []).forEach(function (w) {
      w.forEach(function (c) { if (c && c.expense > maxExp) maxExp = c.expense; });
    });
    var html = '';
    (cal.weeks || []).forEach(function (w) {
      w.forEach(function (c) {
        if (!c) { html += '<div class="an-cal-cell lv0"></div>'; return; }
        var lv = 0;
        if (maxExp > 0 && c.expense > 0) lv = Math.min(4, Math.max(1, Math.ceil(c.expense / maxExp * 4)));
        var cls = 'an-cal-cell lv' + lv + (c.isToday ? ' is-today' : '') + (c.isFuture ? ' is-future' : '');
        var amt = abbrev(c.expense);
        var kind = c.expense > 0 ? '支出 ' + U.money(c.expense) : (c.income > 0 ? '收入 ' + U.money(c.income) : '无记录');
        var title = shortDate(c.date) + ' ' + kind;
        html += '<div class="' + cls + '" title="' + U.esc(title) + '">' +
          '<span class="an-cal-day">' + c.day + '</span>' +
          (amt ? '<span class="an-cal-amt">' + amt + '</span>' : '') +
          '</div>';
      });
    });
    return html;
  }

  function calStats(cal) {
    var expDays = 0, maxDayExp = 0;
    (cal.weeks || []).forEach(function (w) {
      w.forEach(function (c) {
        if (!c) return;
        if (c.expense > 0) { expDays += 1; if (c.expense > maxDayExp) maxDayExp = c.expense; }
      });
    });
    var s = '本月有支出 ' + expDays + ' 天';
    if (maxDayExp > 0) s += ' · 单日最高 ' + U.money(maxDayExp);
    return s;
  }

  function accRow(item, totalExp) {
    var barWidth = totalExp > 0 ? Math.min(100, item.expense / totalExp * 100) : 0;
    return '<div class="an-acc-row">' +
      '<div class="an-acc-icon">' + U.esc(item.icon || '💳') + '</div>' +
      '<div class="an-acc-main">' +
      '<div class="an-acc-name">' + U.esc(item.name || '') + '</div>' +
      '<div class="progress an-acc-bar"><div class="progress-bar" style="width:' + barWidth + '%"></div></div>' +
      '</div>' +
      '<div class="an-acc-right">' +
      '<div class="an-acc-amount">' + U.money(item.expense) + '</div>' +
      '<div class="an-acc-pct">' + pctText(item.expensePct) + '</div>' +
      '</div></div>';
  }

  function topRow(item, idx) {
    return '<div class="an-top-row">' +
      '<div class="an-top-no">' + (idx + 1) + '</div>' +
      '<div class="an-top-icon">' + U.esc(item.icon || '📦') + '</div>' +
      '<div class="an-top-main">' +
      '<div class="an-top-name">' + U.esc(item.name || '') + '</div>' +
      (item.note ? '<div class="an-top-sub">' + U.esc(item.note) + '</div>' : '') +
      '</div>' +
      '<div class="an-top-date">' + shortDate(item.date) + '</div>' +
      '<div class="an-top-amount">' + U.money(item.amount) + '</div></div>';
  }

  function debtBlock(d) {
    if (!d || d.total === 0) return '<div class="an-empty">还没有花呗账单</div>';
    var progress = d.progress || 0;
    var parts = ['剩余 ' + d.unpaidCount + ' 期'];
    if (d.nextDue) parts.push('最近一期 ' + U.esc(d.nextDue.label) + ' ' + U.money(d.nextDue.remaining));
    else parts.push('最近一期 —');
    parts.push('最后一期 ' + (d.finalMonth ? U.monthLabelCN(d.finalMonth) : '—'));
    var chips = (d.bills || []).map(function (b) {
      var settled = !(b.remaining > 0);
      return '<div class="an-debt-chip' + (settled ? ' settled' : '') + '">' +
        '<span class="chip-label">' + U.esc(b.label) + '</span> ' +
        '<span class="chip-amt">' + (settled ? '已结清' : U.money(b.remaining)) + '</span></div>';
    }).join('');
    return '' +
      '<div class="an-debt-nums">' +
      '<div class="an-debt-num"><div class="an-debt-label">总欠款</div><div class="an-debt-value">' + U.money(d.total) + '</div></div>' +
      '<div class="an-debt-num"><div class="an-debt-label">已还</div><div class="an-debt-value">' + U.money(d.paid) + '</div></div>' +
      '<div class="an-debt-num"><div class="an-debt-label">剩余待还</div><div class="an-debt-value an-up">' + U.money(d.remaining) + '</div></div>' +
      '</div>' +
      '<div class="progress an-debt-bar"><div class="progress-bar" style="width:' + Math.min(100, progress * 100) + '%"></div></div>' +
      '<div class="an-debt-info">' + parts.join(' · ') + '</div>' +
      (chips ? '<div class="an-debt-bills">' + chips + '</div>' : '');
  }

  function render(el) {
    if (!window.AppAnalytics) {
      el.innerHTML = '<div class="an-wrap"><div class="card"><div class="an-empty">分析模块加载失败</div></div></div>';
      return;
    }
    var A = window.AppAnalytics;
    var summary = A.monthSummary(month);
    var trend = A.monthlyTrend(month, 12) || [];
    var cats = A.categoryBreakdown(month, 'expense') || [];
    var cal = A.calendarGrid(month) || { weeks: [] };
    var weekday = A.weekdayProfile(month) || [];
    var accs = (A.accountBreakdown(month) || []).filter(function (x) { return x.expense > 0; });
    var top = A.topExpenses(month, 5) || [];
    var debt = A.debtPlan();
    var insights = A.insights(month) || [];

    if (summary.txCount === 0 && !insights.length) {
      insights = [{ tone: 'info', icon: '📭', title: '本月还没有记录', text: '记下第一笔收支后,这里会生成分类与趋势分析。' }];
    }

    var expenseSub = summary.expenseDeltaPct === null
      ? '上月无支出'
      : deltaSub(summary.expenseDeltaPct, 'red');
    var incomePct = summary.incomeDeltaPct;
    if (incomePct === null || incomePct === undefined) {
      if (summary.prev && summary.prev.income > 0 && summary.income > 0) {
        incomePct = (summary.income - summary.prev.income) / summary.prev.income;
      }
    }
    var incomeSub = incomePct === null || incomePct === undefined
      ? '上月无收入'
      : deltaSub(incomePct, 'green');
    var balanceSub = (summary.savingsRate === null || summary.savingsRate === undefined)
      ? '—'
      : '储蓄率 ' + Math.round(summary.savingsRate * 100) + '%';
    var dailySub = summary.daysElapsed === 0 ? '尚未开始' : '已过 ' + summary.daysElapsed + ' 天';

    var maxCatTotal = cats.reduce(function (s, x) { return s + x.total; }, 0);
    var totalAccExp = accs.reduce(function (s, x) { return s + x.expense; }, 0);
    var legendSwatches = [1, 2, 3, 4].map(function (lv) {
      return '<span class="sw lv' + lv + '"></span>';
    }).join('');

    el.innerHTML =
      '<div class="an-wrap">' +
      '<div class="filter-bar">' +
      '<span class="month-nav">' +
      '<button type="button" id="an-prev" title="上个月">‹</button>' +
      '<span class="month-text" id="an-text">' + U.monthLabelCN(month) + '</span>' +
      '<button type="button" id="an-next" title="下个月">›</button>' +
      '</span>' +
      '<button type="button" class="btn btn-sm btn-ghost" id="an-now">本月</button>' +
      '</div>' +

      '<div class="stat-grid an-kpi">' +
      '<div class="stat-card"><div class="stat-label">本月支出</div><div class="stat-value expense">' + U.money(summary.expense) + '</div><div class="stat-sub">' + expenseSub + '</div></div>' +
      '<div class="stat-card"><div class="stat-label">本月收入</div><div class="stat-value income">' + U.money(summary.income) + '</div><div class="stat-sub">' + incomeSub + '</div></div>' +
      '<div class="stat-card"><div class="stat-label">本月结余</div><div class="stat-value">' + U.money(summary.balance) + '</div><div class="stat-sub">' + balanceSub + '</div></div>' +
      '<div class="stat-card"><div class="stat-label">日均支出</div><div class="stat-value">' + U.money(summary.avgDailyExpense) + '</div><div class="stat-sub">' + dailySub + '</div></div>' +
      '</div>' +

      '<div class="card">' +
      '<div class="card-title">财务洞察 <span class="an-card-note">本地规则生成</span></div>' +
      '<div class="an-insights">' + insights.map(insightRow).join('') + '</div>' +
      '</div>' +

      '<div class="card" id="an-llm-card">' +
      '<div class="card-title">AI 财务分析 <span class="an-card-note">可选 · 自带 API Key</span></div>' +
      '<div id="an-llm">' + llmInner() + '</div>' +
      '</div>' +

      '<div class="card">' +
      '<div class="card-title">近 12 个月收支趋势 <span class="an-card-note">收入 / 支出 / 结余</span></div>' +
      '<div class="chart" id="an-trend-chart"></div>' +
      '</div>' +

      '<div class="card">' +
      '<div class="card-title">支出分类排行</div>' +
      '<div class="an-rank-list">' +
      (cats.length ? cats.map(function (x, i) { return rankRow(x, i, maxCatTotal); }).join('') : '<div class="an-empty">本月还没有支出记录</div>') +
      '</div>' +
      '</div>' +

      '<div class="card">' +
      '<div class="card-title">每日支出日历 <span class="an-card-note">' + U.esc(calStats(cal)) + '</span></div>' +
      '<div class="an-cal-head">' + WEEK_LABELS.map(function (w) { return '<span>' + w + '</span>'; }).join('') + '</div>' +
      '<div class="an-cal-grid">' + calCells(cal) + '</div>' +
      '<div class="an-cal-legend"><span>少</span>' + legendSwatches + '<span>多</span></div>' +
      '</div>' +

      '<div class="grid-2">' +
      '<div class="card">' +
      '<div class="card-title">星期消费分布</div>' +
      '<div class="chart" id="an-weekday-chart"></div>' +
      '<p class="an-card-note an-weekday-note">柱高为平均每个周几的支出</p>' +
      '</div>' +
      '<div class="card">' +
      '<div class="card-title">账户支出占比</div>' +
      '<div class="an-acc-list">' +
      (accs.length ? accs.map(function (x) { return accRow(x, totalAccExp); }).join('') : '<div class="an-empty">本月没有支出账户</div>') +
      '</div>' +
      '</div>' +
      '</div>' +

      '<div class="card">' +
      '<div class="card-title">单笔支出 Top 5</div>' +
      '<div class="an-top-list">' +
      (top.length ? top.map(function (x, i) { return topRow(x, i); }).join('') : '<div class="an-empty">本月还没有支出记录</div>') +
      '</div>' +
      '</div>' +

      '<div class="card">' +
      '<div class="card-title">花呗还款计划</div>' +
      debtBlock(debt) +
      '</div>' +
      '</div>';

    var prevBtn = el.querySelector('#an-prev');
    var nextBtn = el.querySelector('#an-next');
    var nowBtn = el.querySelector('#an-now');
    prevBtn.addEventListener('click', function () { month = U.shiftMonth(month, -1); render(el); });
    nextBtn.addEventListener('click', function () { month = U.shiftMonth(month, 1); render(el); });
    nowBtn.addEventListener('click', function () { month = U.currentMonth(); render(el); });

    if (window.Charts) {
      window.Charts.analysisTrend(el.querySelector('#an-trend-chart'), trend);
      window.Charts.weekdayBar(el.querySelector('#an-weekday-chart'), weekday);
    }
    bindLlm(el);
  }

  return { render: render };
})();
