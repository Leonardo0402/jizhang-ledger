/* ECharts 封装:趋势图 + 分类占比图。依赖 window.echarts 与 AppUtils。 */
window.Charts = (function () {
  'use strict';
  var U = window.AppUtils;
  var PALETTE = ['#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899', '#84cc16', '#f97316', '#64748b'];

  /* 图表内部统一使用"元"为单位 */
  function yuanText(v) {
    return Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  /* 容器较窄(手机)时切换紧凑形态 */
  function isCompact(el) {
    var w = el && el.clientWidth ? el.clientWidth : window.innerWidth;
    return w < 480;
  }

  /* "2026年10月" -> "26/10",避免窄屏 X 轴标签重叠 */
  function shortMonth(v) {
    var m = String(v).match(/^(\d{4})年(\d{1,2})月$/);
    return m ? m[1].slice(2) + '/' + m[2] : v;
  }

  function init(el) {
    if (!el) return null;
    if (typeof echarts === 'undefined') {
      /* ECharts 是异步加载的:先显示占位,10 秒后仍未就绪才提示加载失败 */
      el.innerHTML = '<div class="chart-fallback">📊 图表加载中…</div>';
      var fb = el.firstChild;
      setTimeout(function () {
        if (typeof echarts === 'undefined' && fb && fb.parentNode) {
          fb.textContent = '📊 图表库未能加载,统计数字仍可正常使用';
        }
      }, 10000);
      return null;
    }
    if (el._chart) el._chart.dispose();
    el._render = null;
    var chart = echarts.init(el);
    el._chart = chart;
    return chart;
  }

  /* 近 N 个月收支趋势:series = [{month, income, expense}](单位:分,内部转为元展示) */
  function trendOption(el, series) {
    var compact = isCompact(el);
    var axisLabel = { color: '#646a73', fontSize: compact ? 10 : 12, interval: 0, hideOverlap: true };
    if (compact) axisLabel.formatter = shortMonth;
    return {
      color: ['#10b981', '#ef4444'],
      tooltip: {
        trigger: 'axis',
        valueFormatter: function (v) { return '¥' + yuanText(v); }
      },
      legend: { top: 0, textStyle: { color: '#646a73', fontSize: compact ? 12 : 12 }, itemWidth: compact ? 14 : 25, itemHeight: compact ? 8 : 14 },
      grid: { left: 2, right: 6, top: compact ? 30 : 32, bottom: 0, containLabel: true },
      xAxis: {
        type: 'category',
        data: series.map(function (s) { return U.monthLabelCN(s.month); }),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: '#ebedf0' } },
        axisLabel: axisLabel
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: '#f2f4f7' } },
        axisLabel: {
          color: '#8f959e',
          fontSize: compact ? 10 : 12,
          formatter: function (v) {
            if (v >= 100000000) return v / 100000000 + '亿';
            if (v >= 10000) return v / 10000 + '万';
            return v;
          }
        }
      },
      series: [
        { name: '收入', type: 'bar', barMaxWidth: compact ? 14 : 26, data: series.map(function (s) { return s.income / 100; }) },
        { name: '支出', type: 'bar', barMaxWidth: compact ? 14 : 26, data: series.map(function (s) { return s.expense / 100; }) }
      ]
    };
  }

  function trend(el, series) {
    var chart = init(el);
    if (!chart) return;
    el._render = function () { chart.setOption(trendOption(el, series), true); };
    el._render();
  }

  /* 分类占比环形图:items = [{name, value}](单位:分,内部转为元展示) */
  function pieOption(el, items) {
    var compact = isCompact(el);
    return {
      color: PALETTE,
      tooltip: {
        trigger: 'item',
        formatter: function (p) {
          return p.name + ':¥' + yuanText(p.value) + ' (' + p.percent + '%)';
        }
      },
      /* 窄屏:图例移到底部单行滚动,给环形图留出完整宽度 */
      legend: compact ? {
        type: 'scroll', orient: 'horizontal', bottom: 0, left: 'center',
        textStyle: { color: '#646a73', fontSize: 11 },
        itemWidth: 8, itemHeight: 8, itemGap: 10, pageIconSize: 8, pageTextStyle: { fontSize: 10 }
      } : {
        orient: 'vertical', right: 0, top: 'middle',
        textStyle: { color: '#646a73', fontSize: 12 },
        itemWidth: 12, itemHeight: 12
      },
      title: items.length === 0 ? {
        text: '暂无数据', left: 'center', top: compact ? '34%' : 'middle',
        textStyle: { color: '#8f959e', fontSize: 13, fontWeight: 400 }
      } : null,
      series: [{
        type: 'pie',
        radius: compact ? ['36%', '56%'] : ['48%', '72%'],
        center: compact ? ['50%', '40%'] : ['40%', '52%'],
        avoidLabelOverlap: true,
        itemStyle: { borderRadius: 4, borderColor: '#fff', borderWidth: 2 },
        label: { show: false },
        emphasis: {
          label: { show: false },
          itemStyle: { shadowBlur: 8, shadowColor: 'rgba(0,0,0,0.15)' }
        },
        data: items.map(function (it) { return { name: it.name, value: it.value / 100 }; })
      }]
    };
  }

  function pie(el, items) {
    var chart = init(el);
    if (!chart) return;
    el._render = function () { chart.setOption(pieOption(el, items), true); };
    el._render();
  }

  /* 近 N 个月收支趋势(柱:收入/支出;线:结余)。series = [{month,income,expense,balance,savingsRate}],单位:分 */
  function analysisTrendOption(el, series) {
    var compact = isCompact(el);
    var axisLabel = { color: '#646a73', fontSize: compact ? 10 : 12, interval: 'auto', hideOverlap: true };
    if (compact) axisLabel.formatter = shortMonth;
    return {
      color: ['#10b981', '#ef4444', '#3b82f6'],
      tooltip: {
        trigger: 'axis',
        valueFormatter: function (v) { return '¥' + yuanText(v); }
      },
      legend: { top: 0, textStyle: { color: '#646a73', fontSize: 12 }, itemWidth: compact ? 14 : 25, itemHeight: compact ? 8 : 14 },
      grid: { left: 2, right: 6, top: compact ? 30 : 32, bottom: 0, containLabel: true },
      xAxis: {
        type: 'category',
        data: series.map(function (s) { return U.monthLabelCN(s.month); }),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: '#ebedf0' } },
        axisLabel: axisLabel
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: '#f2f4f7' } },
        axisLabel: {
          color: '#8f959e',
          fontSize: compact ? 10 : 12,
          formatter: function (v) {
            if (v >= 100000000) return v / 100000000 + '亿';
            if (v >= 10000) return v / 10000 + '万';
            return v;
          }
        }
      },
      series: [
        { name: '收入', type: 'bar', barMaxWidth: compact ? 14 : 26, data: series.map(function (s) { return s.income / 100; }) },
        { name: '支出', type: 'bar', barMaxWidth: compact ? 14 : 26, data: series.map(function (s) { return s.expense / 100; }) },
        { name: '结余', type: 'line', symbol: 'circle', symbolSize: 5, data: series.map(function (s) { return s.balance / 100; }) }
      ]
    };
  }

  function analysisTrend(el, series) {
    var chart = init(el);
    if (!chart) return;
    series = series || [];
    el._render = function () { chart.setOption(analysisTrendOption(el, series), true); };
    el._render();
  }

  /* 星期消费分布:profile = [{weekday,label,total,count,avgPerDay}],单位:分;柱高为平均每个周几的支出 */
  function weekdayBarOption(el, profile) {
    var compact = isCompact(el);
    return {
      color: ['#059669'],
      tooltip: {
        trigger: 'axis',
        formatter: function (ps) {
          var p = ps[0];
          var item = profile[p.dataIndex] || {};
          var avg = item.avgPerDay != null ? '¥' + yuanText(item.avgPerDay / 100) : '—';
          var total = item.total != null ? '¥' + yuanText(item.total / 100) : '—';
          var count = item.count != null ? item.count + ' 笔' : '—';
          return p.name + '<br/>日均支出 ' + avg + '<br/>合计 ' + total + '<br/>' + count;
        }
      },
      grid: { left: 2, right: 6, top: 16, bottom: 0, containLabel: true },
      xAxis: {
        type: 'category',
        data: profile.map(function (x) { return x.label; }),
        axisTick: { show: false },
        axisLine: { lineStyle: { color: '#ebedf0' } },
        axisLabel: { color: '#646a73', fontSize: compact ? 10 : 11 }
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: '#f2f4f7' } },
        axisLabel: { color: '#8f959e', fontSize: compact ? 10 : 11 }
      },
      series: [{
        name: '日均支出',
        type: 'bar',
        barMaxWidth: compact ? 16 : 28,
        data: profile.map(function (x) { return (x.avgPerDay || 0) / 100; })
      }]
    };
  }

  function weekdayBar(el, profile) {
    var chart = init(el);
    if (!chart) return;
    profile = profile || [];
    el._render = function () { chart.setOption(weekdayBarOption(el, profile), true); };
    el._render();
  }

  /* 窗口尺寸/方向变化:先重算尺寸,再按新宽度重建配置(手机↔桌面形态切换) */
  var rt = null;
  window.addEventListener('resize', function () {
    if (rt) clearTimeout(rt);
    rt = setTimeout(function () {
      document.querySelectorAll('.chart').forEach(function (el) {
        if (el._chart && !el._chart.isDisposed()) {
          el._chart.resize();
          if (el._render) el._render();
        }
      });
    }, 120);
  });

  return { trend: trend, pie: pie, analysisTrend: analysisTrend, weekdayBar: weekdayBar };
})();
