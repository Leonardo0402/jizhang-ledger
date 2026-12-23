/* 分析层:基于数据层派生的统计与洞察,只读 store,不写库。
 * 浏览器挂载为 window.AppAnalytics;Node 下 require 即可(用于测试)。
 * 金额一律以"分"为整数;除法结果 Math.round 取整,比率保留小数。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./store.js'), require('./utils.js'));
  } else {
    root.AppAnalytics = factory(root.AppStore, root.AppUtils);
  }
})(typeof self !== 'undefined' ? self : this, function (S, U) {
  'use strict';

  /* ---------- 内部辅助 ---------- */

  /* 某 'YYYY-MM' 的自然天数 */
  function daysInMonthOf(month) {
    var y = parseInt(month.slice(0, 4), 10);
    var m = parseInt(month.slice(5, 7), 10);
    return new Date(y, m, 0).getDate();
  }

  /* 该月已过天数:过去月=整月,当前月=今天几号,未来月=0 */
  function monthElapsed(month) {
    var n = daysInMonthOf(month);
    var today = U.todayStr();
    var todayMonth = U.monthOf(today);
    if (month < todayMonth) return n;
    if (month === todayMonth) return parseInt(today.slice(8, 10), 10);
    return 0;
  }

  /* 某月非转账流水(income/expense) */
  function txsInMonth(month) {
    return S.filterTransactions({ month: month }).filter(function (t) {
      return t.type !== 'transfer';
    });
  }

  /* JS 星期(0=周日)换算为周一为首列的列下标 0..6 */
  function weekdayIndex(dateStr) {
    var g = new Date(dateStr + 'T00:00:00').getDay();
    return g === 0 ? 6 : g - 1;
  }

  /* ---------- 1. 月度汇总 ---------- */
  function monthSummary(month) {
    var totals = S.monthTotals(month);
    var prevMonth = U.shiftMonth(month, -1);
    var prevTotals = S.monthTotals(prevMonth);

    var txs = txsInMonth(month);
    var txCount = txs.length;

    var daysInMonth = daysInMonthOf(month);
    var daysElapsed = monthElapsed(month);
    var avgDailyExpense = daysElapsed > 0 ? Math.round(totals.expense / daysElapsed) : 0;

    /* 金额最大的支出流水 */
    var biggest = null;
    txs.forEach(function (t) {
      if (t.type === 'expense' && (!biggest || t.amount > biggest.amount)) biggest = t;
    });
    var biggestExpense = biggest ? {
      id: biggest.id,
      amount: biggest.amount,
      name: S.categoryName(biggest.categoryId),
      icon: S.categoryIcon(biggest.categoryId),
      note: biggest.note,
      date: biggest.date
    } : null;

    var incomeDelta = totals.income - prevTotals.income;
    var expenseDelta = totals.expense - prevTotals.expense;
    var expenseDeltaPct = prevTotals.expense > 0
      ? (totals.expense - prevTotals.expense) / prevTotals.expense
      : null;

    return {
      month: month,
      income: totals.income,
      expense: totals.expense,
      balance: totals.balance,
      savingsRate: totals.income > 0 ? totals.balance / totals.income : null,
      txCount: txCount,
      daysInMonth: daysInMonth,
      daysElapsed: daysElapsed,
      avgDailyExpense: avgDailyExpense,
      biggestExpense: biggestExpense,
      prev: { month: prevMonth, income: prevTotals.income, expense: prevTotals.expense, balance: prevTotals.balance },
      incomeDelta: incomeDelta,
      expenseDelta: expenseDelta,
      expenseDeltaPct: expenseDeltaPct
    };
  }

  /* ---------- 2. 月度趋势 ---------- */
  function monthlyTrend(endMonth, count) {
    count = Number(count) > 0 ? Math.round(count) : 5;
    return S.monthlySeries(endMonth, count).map(function (x) {
      return {
        month: x.month,
        income: x.income,
        expense: x.expense,
        balance: x.income - x.expense,
        savingsRate: x.income > 0 ? (x.income - x.expense) / x.income : null
      };
    });
  }

  /* ---------- 3. 分类构成 ---------- */
  function categoryBreakdown(month, kind) {
    var type = kind === 'income' ? 'income' : 'expense';
    var prevMonth = U.shiftMonth(month, -1);

    var current = S.categoryTotals(month, type);
    var prevMap = {};
    S.categoryTotals(prevMonth, type).forEach(function (c) { prevMap[c.categoryId] = c.total; });

    /* 本月各分类笔数 */
    var countMap = {};
    txsInMonth(month).forEach(function (t) {
      if (t.type === type) countMap[t.categoryId] = (countMap[t.categoryId] || 0) + 1;
    });

    var total = current.reduce(function (s, c) { return s + c.total; }, 0);

    return current.map(function (c) {
      var prevTotal = prevMap[c.categoryId] || 0;
      var delta = c.total - prevTotal;
      return {
        categoryId: c.categoryId,
        name: c.name,
        icon: c.icon,
        total: c.total,
        count: countMap[c.categoryId] || 0,
        pct: total > 0 ? c.total / total : 0,
        prevTotal: prevTotal,
        delta: delta,
        deltaPct: prevTotal > 0 ? delta / prevTotal : null
      };
    }).sort(function (a, b) { return b.total - a.total; });
  }

  /* ---------- 4. 每日收支序列 ---------- */
  function dailySeries(month) {
    var n = daysInMonthOf(month);
    var byDay = {};
    txsInMonth(month).forEach(function (t) {
      var day = parseInt(t.date.slice(8, 10), 10);
      if (!byDay[day]) byDay[day] = { expense: 0, income: 0 };
      if (t.type === 'expense') byDay[day].expense += t.amount;
      else if (t.type === 'income') byDay[day].income += t.amount;
    });
    var out = [];
    for (var d = 1; d <= n; d++) {
      var date = month + '-' + U.pad2(d);
      var cell = byDay[d] || { expense: 0, income: 0 };
      out.push({ day: d, date: date, expense: cell.expense, income: cell.income });
    }
    return out;
  }

  /* ---------- 5. 月历网格(周一为第一列) ---------- */
  function calendarGrid(month) {
    var n = daysInMonthOf(month);
    var today = U.todayStr();
    var firstCol = weekdayIndex(month + '-01');

    var byDay = {};
    txsInMonth(month).forEach(function (t) {
      var day = parseInt(t.date.slice(8, 10), 10);
      if (!byDay[day]) byDay[day] = { expense: 0, income: 0 };
      if (t.type === 'expense') byDay[day].expense += t.amount;
      else if (t.type === 'income') byDay[day].income += t.amount;
    });

    var cells = [];
    var i;
    for (i = 0; i < firstCol; i++) cells.push(null);
    for (i = 1; i <= n; i++) {
      var date = month + '-' + U.pad2(i);
      var cell = byDay[i] || { expense: 0, income: 0 };
      cells.push({
        day: i,
        date: date,
        expense: cell.expense,
        income: cell.income,
        isToday: date === today,
        isFuture: date > today
      });
    }
    while (cells.length % 7 !== 0) cells.push(null);

    var weeks = [];
    for (i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
    return { weeks: weeks };
  }

  /* ---------- 6. 星期分布(周一→周日) ---------- */
  function weekdayProfile(month) {
    var elapsed = monthElapsed(month);
    var labels = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
    var totals = [0, 0, 0, 0, 0, 0, 0];
    var counts = [0, 0, 0, 0, 0, 0, 0];

    txsInMonth(month).forEach(function (t) {
      if (t.type !== 'expense') return;
      var idx = weekdayIndex(t.date);
      totals[idx] += t.amount;
      counts[idx]++;
    });

    var out = [];
    for (var i = 0; i < 7; i++) {
      var occurrences = 0;
      if (elapsed > 0) {
        for (var d = 1; d <= elapsed; d++) {
          if (weekdayIndex(month + '-' + U.pad2(d)) === i) occurrences++;
        }
      }
      out.push({
        weekday: i + 1,
        label: labels[i],
        total: totals[i],
        count: counts[i],
        avgPerDay: occurrences > 0 ? Math.round(totals[i] / occurrences) : 0
      });
    }
    return out;
  }

  /* ---------- 7. 账户构成(含停用账户) ---------- */
  function accountBreakdown(month) {
    var map = {};
    var totalExpense = 0;
    txsInMonth(month).forEach(function (t) {
      if (!map[t.accountId]) map[t.accountId] = { income: 0, expense: 0 };
      if (t.type === 'expense') { map[t.accountId].expense += t.amount; totalExpense += t.amount; }
      else if (t.type === 'income') map[t.accountId].income += t.amount;
    });

    var out = S.getAll().accounts.map(function (a) {
      var m = map[a.id] || { income: 0, expense: 0 };
      var icon = U.ACCOUNT_TYPES[a.type] ? U.ACCOUNT_TYPES[a.type].icon : '💳';
      return {
        accountId: a.id,
        name: a.name,
        type: a.type,
        icon: icon,
        income: m.income,
        expense: m.expense,
        balance: S.accountBalance(a.id),
        expensePct: totalExpense > 0 ? m.expense / totalExpense : 0
      };
    });

    out.sort(function (x, y) {
      if (y.expense !== x.expense) return y.expense - x.expense;
      return y.balance - x.balance;
    });
    return out;
  }

  /* ---------- 8. 最大支出排行 ---------- */
  function topExpenses(month, n) {
    n = Number(n) > 0 ? Math.round(n) : 5;
    var list = txsInMonth(month).filter(function (t) { return t.type === 'expense'; });
    list.sort(function (a, b) {
      if (b.amount !== a.amount) return b.amount - a.amount;
      return a.date < b.date ? 1 : a.date > b.date ? -1 : 0;
    });
    return list.slice(0, n).map(function (t) {
      return {
        id: t.id,
        amount: t.amount,
        date: t.date,
        name: S.categoryName(t.categoryId),
        icon: S.categoryIcon(t.categoryId),
        note: t.note,
        accountName: S.accountName(t.accountId)
      };
    });
  }

  /* ---------- 9. 债务(花呗)还款计划 ---------- */
  function debtPlan() {
    var s = S.debtSummary();
    var bills = s.bills
      .filter(function (b) { return b.remaining > 0; })
      .map(function (b) {
        return {
          id: b.debt.id,
          month: b.debt.month,
          label: U.monthLabelCN(b.debt.month),
          remaining: b.remaining
        };
      });
    bills.sort(function (a, b) { return a.month < b.month ? -1 : a.month > b.month ? 1 : 0; });

    var unpaidCount = bills.length;
    var remaining = s.remaining;
    return {
      total: s.total,
      paid: s.paid,
      remaining: remaining,
      progress: s.total > 0 ? s.paid / s.total : 0,
      unpaidCount: unpaidCount,
      bills: bills,
      nextDue: bills[0] || null,
      finalMonth: bills.length ? bills[bills.length - 1].month : null,
      avgMonthlyRemaining: unpaidCount > 0 ? Math.round(remaining / unpaidCount) : 0
    };
  }

  /* ---------- 10. 洞察建议 ---------- */

  /* 从今天往前连续记账的天数(今天无流水则从昨天开始) */
  function consecutiveDays() {
    var txDates = {};
    S.getAll().transactions.forEach(function (t) {
      if (t.type !== 'transfer') txDates[t.date] = true;
    });
    var date = new Date(U.todayStr() + 'T00:00:00');
    if (!txDates[U.todayStr()]) date.setDate(date.getDate() - 1);
    var count = 0;
    while (true) {
      var ds = date.getFullYear() + '-' + U.pad2(date.getMonth() + 1) + '-' + U.pad2(date.getDate());
      if (txDates[ds]) {
        count++;
        date.setDate(date.getDate() - 1);
      } else {
        break;
      }
    }
    return count;
  }

  function avgOf(arr) {
    if (!arr.length) return 0;
    return arr.reduce(function (s, v) { return s + v; }, 0) / arr.length;
  }

  function insights(month) {
    var list = [];
    var summary = monthSummary(month);
    var totals = S.monthTotals(month);

    /* 本月无任何收支流水:只返回一条引导 */
    if (summary.txCount === 0) {
      return [{
        tone: 'info',
        icon: '📝',
        title: '本月还没有记录',
        text: '先记一笔日常收支,这里会自动生成月度分析与建议。'
      }];
    }

    /* a. 储蓄率 */
    if (totals.income > 0) {
      var rate = summary.savingsRate;
      var ratePct = Math.round(rate * 100) + '%';
      if (rate >= 0.3) {
        list.push({ tone: 'good', icon: '💰', title: '储蓄率 ' + ratePct, text: '本月结余 ' + U.money(totals.balance) + ',储蓄表现不错。' });
      } else if (rate >= 0) {
        list.push({ tone: 'info', icon: '💰', title: '储蓄率 ' + ratePct, text: '本月结余 ' + U.money(totals.balance) + ',储蓄还有提升空间。' });
      } else {
        list.push({ tone: 'danger', icon: '⚠️', title: '本月入不敷出', text: '本月超支 ' + U.money(-totals.balance) + ',支出已超过收入。' });
      }
    }

    /* b. 支出环比 */
    if (summary.prev.expense > 0) {
      var pctB = summary.expenseDeltaPct;
      if (pctB >= 0.2 && summary.expenseDelta >= 5000) {
        list.push({
          tone: 'warn',
          icon: '📈',
          title: '支出环比增加 ' + Math.round(pctB * 100) + '%',
          text: '比上月多花 ' + U.money(summary.expenseDelta) + ',上月支出 ' + U.money(summary.prev.expense) + '。'
        });
      } else if (pctB <= -0.1) {
        list.push({
          tone: 'good',
          icon: '📉',
          title: '支出环比减少 ' + Math.round(Math.abs(pctB) * 100) + '%',
          text: '比上月少花 ' + U.money(-summary.expenseDelta) + ',上月支出 ' + U.money(summary.prev.expense) + '。'
        });
      }
    }

    /* c. 分类异常增长:增量最大且满足阈值 */
    var breakdown = categoryBreakdown(month, 'expense');
    var hottest = null;
    breakdown.forEach(function (c) {
      if (c.prevTotal > 0 && c.delta > 0 && (!hottest || c.delta > hottest.delta)) hottest = c;
    });
    if (hottest && hottest.delta >= 10000 && hottest.deltaPct >= 0.3) {
      list.push({
        tone: 'warn',
        icon: '🔍',
        title: '「' + hottest.name + '」支出明显增加',
        text: '比上月多花 ' + U.money(hottest.delta) + '（+' + Math.round(hottest.deltaPct * 100) + '%），本月共 ' + U.money(hottest.total) + '。'
      });
    }

    /* d. 预算执行 */
    var statuses = S.budgetStatus(month).filter(function (x) { return x.budget > 0; });
    var over = statuses.filter(function (x) { return x.spent > x.budget; });
    if (over.length) {
      var parts = over.slice(0, 2).map(function (x) { return x.name + ' 超支 ' + U.money(x.spent - x.budget); });
      var overText = parts.join('；');
      if (over.length > 2) overText += ' 等';
      list.push({ tone: 'danger', icon: '🚨', title: over.length + ' 个分类超预算', text: overText });
    } else {
      var near = statuses.filter(function (x) { return x.spent <= x.budget && x.spent / x.budget >= 0.8; });
      if (near.length) {
        near.sort(function (a, b) { return b.spent / b.budget - a.spent / a.budget; });
        var top = near[0];
        list.push({
          tone: 'warn',
          icon: '⏳',
          title: '预算接近上限',
          text: top.name + '已用 ' + Math.round(top.spent / top.budget * 100) + '%，剩余预算 ' + U.money(top.budget - top.spent) + '。'
        });
      }
    }

    /* e. 花呗待还 */
    var plan = debtPlan();
    if (plan.total > 0 && plan.remaining <= 0) {
      list.push({ tone: 'good', icon: '✅', title: '花呗已全部结清', text: '所有账单都已还清，继续保持。' });
    } else {
      var curBill = plan.bills.find(function (b) { return b.month === month; });
      if (curBill) {
        if (totals.income > 0 && curBill.remaining > totals.income) {
          list.push({
            tone: 'danger',
            icon: '💳',
            title: '本月花呗待还超过收入',
            text: '本月账单待还 ' + U.money(curBill.remaining) + '，本月收入仅 ' + U.money(totals.income) + '，注意资金安排。'
          });
        } else {
          list.push({
            tone: 'warn',
            icon: '💳',
            title: '本月花呗待还 ' + U.money(curBill.remaining),
            text: '本月账单待还 ' + U.money(curBill.remaining) + '，全部还有 ' + plan.unpaidCount + ' 期待还，合计 ' + U.money(plan.remaining) + '，最近一期 ' + (plan.nextDue ? plan.nextDue.label : '') + '。'
          });
        }
      } else if (plan.nextDue) {
        list.push({
          tone: 'info',
          icon: '💳',
          title: '花呗下一期待还 ' + U.money(plan.nextDue.remaining),
          text: plan.nextDue.label + '待还，剩余 ' + plan.unpaidCount + ' 期，合计 ' + U.money(plan.remaining) + '。'
        });
      }
    }

    /* f. 最大单笔支出 */
    if (summary.biggestExpense && summary.biggestExpense.amount >= 10000) {
      var b = summary.biggestExpense;
      var datePart = parseInt(b.date.slice(5, 7), 10) + '月' + parseInt(b.date.slice(8, 10), 10) + '日';
      var bigText = '金额 ' + U.money(b.amount) + '，分类 ' + b.name + '，' + datePart + '。';
      if (b.note) bigText += '备注：' + b.note;
      list.push({ tone: 'info', icon: '🛒', title: '本月最大一笔支出', text: bigText });
    }

    /* g. 周末 vs 工作日 */
    var profile = weekdayProfile(month);
    var weekdayAvg = avgOf(profile.slice(0, 5).map(function (x) { return x.avgPerDay; }));
    var weekendAvg = avgOf(profile.slice(5, 7).map(function (x) { return x.avgPerDay; }));
    if (weekdayAvg > 0 && weekendAvg > 0 && weekendAvg >= weekdayAvg * 1.5 && weekendAvg - weekdayAvg >= 2000) {
      list.push({
        tone: 'info',
        icon: '🎉',
        title: '周末花得更多',
        text: '周末日均 ' + U.money(weekendAvg) + '，比工作日高 ' + Math.round((weekendAvg - weekdayAvg) / weekdayAvg * 100) + '%。'
      });
    }

    /* h. 连续记账 */
    var streak = consecutiveDays();
    if (streak >= 3) {
      list.push({ tone: 'good', icon: '🔥', title: '已连续记账 ' + streak + ' 天', text: '坚持记录，理财习惯越来越好。' });
    }

    return list.slice(0, 8);
  }

  return {
    monthSummary: monthSummary,
    monthlyTrend: monthlyTrend,
    categoryBreakdown: categoryBreakdown,
    dailySeries: dailySeries,
    calendarGrid: calendarGrid,
    weekdayProfile: weekdayProfile,
    accountBreakdown: accountBreakdown,
    topExpenses: topExpenses,
    debtPlan: debtPlan,
    insights: insights
  };
});
