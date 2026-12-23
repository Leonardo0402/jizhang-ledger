/* 数据层:localStorage 持久化 + 全部业务计算。
 * 浏览器挂载为 window.AppStore;Node 下 require 即可(用于测试)。
 * 金额一律以"分"为整数存储,避免浮点误差。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./utils.js'));
  } else {
    root.AppStore = factory(root.AppUtils);
  }
})(typeof self !== 'undefined' ? self : this, function (U) {
  'use strict';

  var KEY = 'jizhang.data.v1';

  /* 存储后端:浏览器用 localStorage,Node 测试环境用内存实现 */
  function memoryStorage() {
    var m = {};
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
      setItem: function (k, v) { m[k] = String(v); },
      removeItem: function (k) { delete m[k]; }
    };
  }
  var storage = (typeof localStorage !== 'undefined') ? localStorage : memoryStorage();

  var DEFAULT_CATEGORIES = [
    { name: '餐饮', icon: '🍜', kind: 'expense' },
    { name: '交通', icon: '🚌', kind: 'expense' },
    { name: '购物', icon: '🛍️', kind: 'expense' },
    { name: '日用', icon: '🧴', kind: 'expense' },
    { name: '居住', icon: '🏠', kind: 'expense' },
    { name: '娱乐', icon: '🎮', kind: 'expense' },
    { name: '医疗', icon: '💊', kind: 'expense' },
    { name: '教育', icon: '📚', kind: 'expense' },
    { name: '人情', icon: '🎁', kind: 'expense' },
    { name: '其他支出', icon: '📦', kind: 'expense' },
    { name: '工资', icon: '💼', kind: 'income' },
    { name: '奖金', icon: '🏆', kind: 'income' },
    { name: '理财', icon: '📈', kind: 'income' },
    { name: '兼职', icon: '💻', kind: 'income' },
    { name: '红包', icon: '🧧', kind: 'income' },
    { name: '其他收入', icon: '💰', kind: 'income' },
    { name: '生活费', icon: '🏠', kind: 'income' },
    { name: '追偿款', icon: '🤝', kind: 'income' },
    { name: '花呗还款', icon: '💳', kind: 'expense' }
  ];

  var DEFAULT_ACCOUNTS = [
    { name: '现金', type: 'cash' },
    { name: '微信零钱', type: 'wechat' },
    { name: '支付宝', type: 'alipay' }
  ];

  /* 花呗分期账单(默认全部为待还金额,单位:分) */
  var DEFAULT_DEBTS = [
    { month: '2026-11', amount: 120000, note: '' },
    { month: '2026-12', amount: 70000, note: '' },
    { month: '2027-01', amount: 64600, note: '' },
    { month: '2027-02', amount: 51500, note: '' },
    { month: '2027-03', amount: 44900, note: '' },
    { month: '2027-04', amount: 37600, note: '' },
    { month: '2027-05', amount: 20500, note: '' },
    { month: '2027-06', amount: 7300, note: '' },
    { month: '2027-07', amount: 5800, note: '' },
    { month: '2027-08', amount: 5800, note: '' }
  ];

  var data = null;
  var listeners = [];

  function blank() {
    return {
      meta: { version: 1, seeded: false, seededDebts: false, quickAccount: '', lastBackupAt: '' },
      accounts: [],
      categories: [],
      transactions: [],
      budgets: [],
      debts: []
    };
  }

  function intCents(v) {
    v = Number(v);
    return isFinite(v) ? Math.round(v) : 0;
  }

  /* 兜底归一化:保证内存中的数据结构完整、类型正确 */
  function normalize(d) {
    var out = blank();
    if (!d || typeof d !== 'object') return out;
    out.meta = {
      version: 1,
      seeded: !!(d.meta && d.meta.seeded),
      seededDebts: !!(d.meta && d.meta.seededDebts),
      quickAccount: d.meta && d.meta.quickAccount ? String(d.meta.quickAccount) : '',
      lastBackupAt: d.meta && d.meta.lastBackupAt ? String(d.meta.lastBackupAt) : ''
    };
    out.debts = (Array.isArray(d.debts) ? d.debts : []).map(function (x) {
      return {
        id: String(x.id || U.uid()),
        month: U.isValidMonth(x.month) ? x.month : '',
        amount: intCents(x.amount),
        note: String(x.note || ''),
        createdAt: String(x.createdAt || new Date().toISOString())
      };
    }).filter(function (x) { return x.month && x.amount > 0; });
    out.accounts = (Array.isArray(d.accounts) ? d.accounts : []).map(function (a) {
      return {
        id: String(a.id || U.uid()),
        name: String(a.name || '未命名'),
        type: U.ACCOUNT_TYPES[a.type] ? a.type : 'other',
        initialBalance: intCents(a.initialBalance),
        archived: !!a.archived
      };
    });
    out.categories = (Array.isArray(d.categories) ? d.categories : []).map(function (c) {
      return {
        id: String(c.id || U.uid()),
        name: String(c.name || '未命名'),
        icon: String(c.icon || '📌'),
        kind: c.kind === 'income' ? 'income' : 'expense'
      };
    });
    out.transactions = (Array.isArray(d.transactions) ? d.transactions : [])
      .map(function (t) {
        return {
          id: String(t.id || U.uid()),
          type: ['expense', 'income', 'transfer'].indexOf(t.type) >= 0 ? t.type : 'expense',
          amount: intCents(t.amount),
          categoryId: t.categoryId ? String(t.categoryId) : null,
          accountId: t.accountId ? String(t.accountId) : null,
          toAccountId: t.toAccountId ? String(t.toAccountId) : null,
          date: U.isValidDate(t.date) ? t.date : U.todayStr(),
          note: String(t.note || ''),
          debtId: t.debtId ? String(t.debtId) : null,
          createdAt: String(t.createdAt || new Date().toISOString())
        };
      })
      .filter(function (t) { return t.amount > 0 && t.accountId; });
    out.budgets = (Array.isArray(d.budgets) ? d.budgets : [])
      .map(function (b) {
        return {
          month: U.isValidMonth(b.month) ? b.month : '',
          categoryId: b.categoryId ? String(b.categoryId) : '',
          amount: intCents(b.amount)
        };
      })
      .filter(function (b) { return b.month && b.categoryId && b.amount > 0; });
    return out;
  }

  function load() {
    var raw = storage.getItem(KEY);
    if (raw) {
      try {
        data = normalize(JSON.parse(raw));
      } catch (e) {
        data = blank();
      }
    } else {
      data = blank();
    }
    if (!data.meta.seeded) seedDefaults();
    applyFirstRunDefaults();
    save();
    return data;
  }

  function save() { storage.setItem(KEY, JSON.stringify(data)); }

  function notify() {
    save();
    listeners.forEach(function (fn) {
      try { fn(); } catch (e) { /* 单个订阅者异常不影响其他 */ }
    });
  }

  function subscribe(fn) {
    listeners.push(fn);
    return function () {
      listeners = listeners.filter(function (f) { return f !== fn; });
    };
  }

  function seedDefaults() {
    data.categories = DEFAULT_CATEGORIES.map(function (c) {
      return { id: U.uid(), name: c.name, icon: c.icon, kind: c.kind };
    });
    data.accounts = DEFAULT_ACCOUNTS.map(function (a) {
      return { id: U.uid(), name: a.name, type: a.type, initialBalance: 0, archived: false };
    });
    data.meta.seeded = true;
  }

  /* 兼容旧数据与新装:补齐新增分类,并一次性植入花呗账单 */
  function applyFirstRunDefaults() {
    ensureCategory('生活费', 'income', '🏠');
    ensureCategory('追偿款', 'income', '🤝');
    ensureCategory('花呗还款', 'expense', '💳');
    if (!data.meta.seededDebts) {
      DEFAULT_DEBTS.forEach(function (d) {
        data.debts.push({
          id: U.uid(), month: d.month, amount: d.amount, note: d.note,
          createdAt: new Date().toISOString()
        });
      });
      data.meta.seededDebts = true;
    }
  }

  function find(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function getAccount(id) { return find(data.accounts, id); }
  function getCategory(id) { return find(data.categories, id); }

  function accountName(id) { var a = getAccount(id); return a ? a.name : '(已删除账户)'; }
  function categoryName(id) { var c = getCategory(id); return c ? c.name : '(已删除分类)'; }
  function categoryIcon(id) { var c = getCategory(id); return c ? c.icon : '❓'; }

  function activeAccounts() {
    return data.accounts.filter(function (a) { return !a.archived; });
  }
  function categoriesByKind(kind) {
    return data.categories.filter(function (c) { return c.kind === kind; });
  }

  /* ---------- 账户 ---------- */
  function addAccount(p) {
    var a = {
      id: U.uid(),
      name: String(p.name || '').trim() || '未命名',
      type: U.ACCOUNT_TYPES[p.type] ? p.type : 'other',
      initialBalance: intCents(p.initialBalance),
      archived: false
    };
    data.accounts.push(a);
    notify();
    return a;
  }

  function updateAccount(id, patch) {
    var a = getAccount(id);
    if (!a) throw new Error('账户不存在');
    if (patch.name !== undefined) a.name = String(patch.name).trim() || a.name;
    if (patch.type !== undefined && U.ACCOUNT_TYPES[patch.type]) a.type = patch.type;
    if (patch.initialBalance !== undefined) a.initialBalance = intCents(patch.initialBalance);
    if (patch.archived !== undefined) a.archived = !!patch.archived;
    notify();
    return a;
  }

  function deleteAccount(id) {
    var used = data.transactions.some(function (t) {
      return t.accountId === id || t.toAccountId === id;
    });
    if (used) throw new Error('该账户已有流水记录,不能删除,可改为停用');
    data.accounts = data.accounts.filter(function (a) { return a.id !== id; });
    notify();
  }

  /* ---------- 分类 ---------- */
  function addCategory(p) {
    var c = {
      id: U.uid(),
      name: String(p.name || '').trim() || '未命名',
      icon: String(p.icon || '').trim() || '📌',
      kind: p.kind === 'income' ? 'income' : 'expense'
    };
    data.categories.push(c);
    notify();
    return c;
  }

  function updateCategory(id, patch) {
    var c = getCategory(id);
    if (!c) throw new Error('分类不存在');
    if (patch.name !== undefined) c.name = String(patch.name).trim() || c.name;
    if (patch.icon !== undefined) c.icon = String(patch.icon).trim() || c.icon;
    notify();
    return c;
  }

  function deleteCategory(id) {
    var used = data.transactions.some(function (t) { return t.categoryId === id; });
    if (used) throw new Error('该分类已被流水使用,不能删除');
    data.categories = data.categories.filter(function (c) { return c.id !== id; });
    data.budgets = data.budgets.filter(function (b) { return b.categoryId !== id; });
    notify();
  }

  /* ---------- 流水 ---------- */
  function validateTransaction(t) {
    var errs = [];
    if (!(t.amount > 0)) errs.push('金额必须大于 0');
    if (!U.isValidDate(t.date)) errs.push('日期格式不正确');
    if (t.type === 'transfer') {
      if (!t.accountId || !t.toAccountId) errs.push('请选择转出与转入账户');
      else if (t.accountId === t.toAccountId) errs.push('转出与转入账户不能相同');
    } else {
      if (!t.accountId) errs.push('请选择账户');
      if (!t.categoryId) errs.push('请选择分类');
    }
    return errs;
  }

  function addTransaction(p) {
    var t = {
      id: U.uid(),
      type: p.type === 'income' ? 'income' : p.type === 'transfer' ? 'transfer' : 'expense',
      amount: intCents(p.amount),
      categoryId: p.categoryId || null,
      accountId: p.accountId || null,
      toAccountId: p.toAccountId || null,
      date: p.date,
      note: String(p.note || '').trim(),
      createdAt: new Date().toISOString()
    };
    var errs = validateTransaction(t);
    if (errs.length) throw new Error(errs[0]);
    data.transactions.push(t);
    notify();
    return t;
  }

  function updateTransaction(id, patch) {
    var t = find(data.transactions, id);
    if (!t) throw new Error('记录不存在');
    if (patch.type !== undefined) {
      if (['expense', 'income', 'transfer'].indexOf(patch.type) >= 0) {
        t.type = patch.type;
        t.categoryId = t.type === 'transfer' ? null : t.categoryId;
      }
    }
    var keys = ['categoryId', 'accountId', 'toAccountId', 'date', 'note'];
    keys.forEach(function (k) {
      if (patch[k] !== undefined) t[k] = patch[k];
    });
    if (patch.amount !== undefined) t.amount = intCents(patch.amount);
    if (patch.note !== undefined) t.note = String(patch.note).trim();
    var errs = validateTransaction(t);
    if (errs.length) throw new Error(errs[0]);
    notify();
    return t;
  }

  function deleteTransaction(id) {
    data.transactions = data.transactions.filter(function (t) { return t.id !== id; });
    notify();
  }

  /* ---------- 预算 ---------- */
  function setBudget(month, categoryId, amountCents) {
    if (!U.isValidMonth(month)) throw new Error('月份格式不正确');
    if (!getCategory(categoryId)) throw new Error('分类不存在');
    var amount = intCents(amountCents);
    var i = data.budgets.findIndex(function (b) {
      return b.month === month && b.categoryId === categoryId;
    });
    if (amount > 0) {
      if (i >= 0) data.budgets[i].amount = amount;
      else data.budgets.push({ month: month, categoryId: categoryId, amount: amount });
    } else if (i >= 0) {
      data.budgets.splice(i, 1);
    }
    notify();
  }

  /* 把 fromMonth 的预算复制到 toMonth,返回复制条数 */
  function copyBudgets(fromMonth, toMonth) {
    var n = 0;
    data.budgets.filter(function (b) { return b.month === fromMonth; }).forEach(function (b) {
      var exists = data.budgets.some(function (x) {
        return x.month === toMonth && x.categoryId === b.categoryId;
      });
      if (!exists) {
        data.budgets.push({ month: toMonth, categoryId: b.categoryId, amount: b.amount });
        n++;
      }
    });
    notify();
    return n;
  }

  /* ---------- 派生计算 ---------- */
  function accountBalance(id) {
    var a = getAccount(id);
    var bal = a ? intCents(a.initialBalance) : 0;
    data.transactions.forEach(function (t) {
      if (t.type === 'expense' && t.accountId === id) bal -= t.amount;
      else if (t.type === 'income' && t.accountId === id) bal += t.amount;
      else if (t.type === 'transfer') {
        if (t.accountId === id) bal -= t.amount;
        if (t.toAccountId === id) bal += t.amount;
      }
    });
    return bal;
  }

  function allBalances() {
    var m = {};
    data.accounts.forEach(function (a) { m[a.id] = accountBalance(a.id); });
    return m;
  }

  /* 总资产 = 全部账户(含已停用)余额之和 */
  function totalAssets() {
    return data.accounts.reduce(function (s, a) { return s + accountBalance(a.id); }, 0);
  }

  /* 某月收入/支出合计(不含转账) */
  function monthTotals(month) {
    var r = { income: 0, expense: 0 };
    data.transactions.forEach(function (t) {
      if (U.monthOf(t.date) !== month) return;
      if (t.type === 'income') r.income += t.amount;
      else if (t.type === 'expense') r.expense += t.amount;
    });
    r.balance = r.income - r.expense;
    return r;
  }

  /* 某月按分类汇总(不含转账),按金额降序 */
  function categoryTotals(month, kind) {
    var type = kind === 'income' ? 'income' : 'expense';
    var map = {};
    data.transactions.forEach(function (t) {
      if (t.type !== type || U.monthOf(t.date) !== month || !t.categoryId) return;
      map[t.categoryId] = (map[t.categoryId] || 0) + t.amount;
    });
    return Object.keys(map).map(function (cid) {
      return { categoryId: cid, name: categoryName(cid), icon: categoryIcon(cid), total: map[cid] };
    }).sort(function (a, b) { return b.total - a.total; });
  }

  /* 最近 count 个月(截至 endMonth 含)的收支序列,升序 */
  function monthlySeries(endMonth, count) {
    return U.monthRange(endMonth, count).map(function (m) {
      var t = monthTotals(m);
      return { month: m, income: t.income, expense: t.expense };
    });
  }

  /* 某月各支出分类的预算执行情况 */
  function budgetStatus(month) {
    var spentMap = {};
    var budgetMap = {};
    data.transactions.forEach(function (t) {
      if (t.type === 'expense' && U.monthOf(t.date) === month) {
        spentMap[t.categoryId] = (spentMap[t.categoryId] || 0) + t.amount;
      }
    });
    data.budgets.forEach(function (b) {
      if (b.month === month) budgetMap[b.categoryId] = b.amount;
    });
    return categoriesByKind('expense').map(function (c) {
      var budget = budgetMap[c.id] || 0;
      var spent = spentMap[c.id] || 0;
      return {
        categoryId: c.id,
        name: c.name,
        icon: c.icon,
        budget: budget,
        spent: spent,
        pct: budget > 0 ? spent / budget : null
      };
    });
  }

  /* 排序:日期倒序,同日内按创建时间倒序 */
  function sortTx(list) {
    return list.slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return a.createdAt < b.createdAt ? 1 : -1;
    });
  }

  /* 筛选:{ month, type, categoryId, accountId, keyword } 均可省略 */
  function filterTransactions(f) {
    f = f || {};
    var kw = (f.keyword || '').trim().toLowerCase();
    var kwCat = null, kwAcc = null;
    if (kw) {
      kwCat = data.categories.filter(function (c) { return c.name.toLowerCase().indexOf(kw) >= 0; })
        .map(function (c) { return c.id; });
      kwAcc = data.accounts.filter(function (a) { return a.name.toLowerCase().indexOf(kw) >= 0; })
        .map(function (a) { return a.id; });
    }
    return sortTx(data.transactions.filter(function (t) {
      if (f.month && U.monthOf(t.date) !== f.month) return false;
      if (f.type && t.type !== f.type) return false;
      if (f.categoryId && t.categoryId !== f.categoryId) return false;
      if (f.accountId && t.accountId !== f.accountId && t.toAccountId !== f.accountId) return false;
      if (kw) {
        var hit = (t.note && t.note.toLowerCase().indexOf(kw) >= 0) ||
          (t.categoryId && kwCat.indexOf(t.categoryId) >= 0) ||
          (kwAcc.indexOf(t.accountId) >= 0) ||
          (t.toAccountId && kwAcc.indexOf(t.toAccountId) >= 0);
        if (!hit) return false;
      }
      return true;
    }));
  }

  function transactionsInMonth(month) { return filterTransactions({ month: month }); }

  function recentTransactions(n) { return sortTx(data.transactions).slice(0, n); }

  /* ---------- 债务(花呗账单) ---------- */
  function getDebt(id) { return find(data.debts, id); }

  /* 某账单已还金额 = 关联(带 debtId)支出流水之和 */
  function debtPaid(debtId) {
    return data.transactions.reduce(function (s, t) {
      return s + (t.debtId === debtId ? t.amount : 0);
    }, 0);
  }

  function debtRemaining(debtId) {
    var d = getDebt(debtId);
    return d ? Math.max(0, d.amount - debtPaid(debtId)) : 0;
  }

  function debtPayments(debtId) {
    return data.transactions
      .filter(function (t) { return t.debtId === debtId; })
      .sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? -1 : 1;
        return a.createdAt < b.createdAt ? -1 : 1;
      });
  }

  function debtSummary() {
    var total = 0, paid = 0;
    var bills = data.debts.slice().sort(function (a, b) {
      return a.month < b.month ? -1 : a.month > b.month ? 1 : 0;
    }).map(function (d) {
      var p = debtPaid(d.id);
      total += d.amount;
      paid += p;
      return { debt: d, paid: p, remaining: Math.max(0, d.amount - p) };
    });
    return { bills: bills, total: total, paid: paid, remaining: total - paid };
  }

  function ensureCategory(name, kind, icon) {
    var c = data.categories.find(function (x) { return x.kind === kind && x.name === name; });
    if (!c) {
      c = { id: U.uid(), name: name, icon: icon, kind: kind };
      data.categories.push(c);
    }
    return c;
  }

  function addDebt(p) {
    if (!U.isValidMonth(p.month)) throw new Error('月份格式不正确');
    var amount = intCents(p.amount);
    if (!(amount > 0)) throw new Error('账单金额必须大于 0');
    var d = {
      id: U.uid(), month: p.month, amount: amount,
      note: String(p.note || '').trim(), createdAt: new Date().toISOString()
    };
    data.debts.push(d);
    notify();
    return d;
  }

  function updateDebt(id, patch) {
    var d = getDebt(id);
    if (!d) throw new Error('账单不存在');
    if (patch.month !== undefined) {
      if (!U.isValidMonth(patch.month)) throw new Error('月份格式不正确');
      d.month = patch.month;
    }
    if (patch.amount !== undefined) {
      var amount = intCents(patch.amount);
      if (!(amount > 0)) throw new Error('账单金额必须大于 0');
      d.amount = amount;
    }
    if (patch.note !== undefined) d.note = String(patch.note).trim();
    notify();
    return d;
  }

  function deleteDebt(id) {
    var used = data.transactions.some(function (t) { return t.debtId === id; });
    if (used) throw new Error('该账单已有还款记录,不能删除;可先删除对应还款记录');
    data.debts = data.debts.filter(function (d) { return d.id !== id; });
    notify();
  }

  /* 记住快捷到账/还款使用的账户 */
  function setQuickAccount(accountId) {
    data.meta.quickAccount = accountId ? String(accountId) : '';
    save();
  }

  /* 记录最近一次导出 JSON 备份的时间(用于备份提醒,不影响账目数据) */
  function markBackup() {
    data.meta.lastBackupAt = new Date().toISOString();
    notify();
  }

  /* 记录一笔账单还款:生成带 debtId 的支出流水,账户余额与账单待还同时更新 */
  function recordDebtPayment(debtId, p) {
    var d = getDebt(debtId);
    if (!d) throw new Error('账单不存在');
    var amount = intCents(p.amount);
    if (!(amount > 0)) throw new Error('还款金额必须大于 0');
    if (amount > debtRemaining(debtId)) throw new Error('还款金额不能超过该账单待还金额');
    if (!U.isValidDate(p.date)) throw new Error('日期格式不正确');
    if (!getAccount(p.accountId)) throw new Error('请选择扣款账户');
    var cat = ensureCategory('花呗还款', 'expense', '💳');
    var tx = {
      id: U.uid(), type: 'expense', amount: amount,
      categoryId: cat.id, accountId: p.accountId, toAccountId: null,
      date: p.date,
      note: String(p.note || '').trim() || (U.monthLabelCN(d.month) + '账单还款'),
      debtId: debtId, createdAt: new Date().toISOString()
    };
    data.transactions.push(tx);
    notify();
    return tx;
  }

  /* 提前结清:一次性还清全部待还账单;手续费单独记录(不冲抵账单) */
  function settleAllDebts(p) {
    if (!U.isValidDate(p.date)) throw new Error('日期格式不正确');
    if (!getAccount(p.accountId)) throw new Error('请选择扣款账户');
    var unpaid = data.debts.map(function (d) {
      return { debt: d, remaining: debtRemaining(d.id) };
    }).filter(function (x) { return x.remaining > 0; });
    var fee = intCents(p.feeCents);
    if (fee < 0) fee = 0;
    if (!unpaid.length && !(fee > 0)) throw new Error('没有待还账单');
    var cat = ensureCategory('花呗还款', 'expense', '💳');
    var now = new Date().toISOString();
    var total = 0;
    unpaid.forEach(function (x) {
      data.transactions.push({
        id: U.uid(), type: 'expense', amount: x.remaining,
        categoryId: cat.id, accountId: p.accountId, toAccountId: null,
        date: p.date,
        note: '提前结清 · ' + U.monthLabelCN(x.debt.month) + '账单',
        debtId: x.debt.id, createdAt: now
      });
      total += x.remaining;
    });
    if (fee > 0) {
      data.transactions.push({
        id: U.uid(), type: 'expense', amount: fee,
        categoryId: cat.id, accountId: p.accountId, toAccountId: null,
        date: p.date, note: '提前结清手续费', debtId: null, createdAt: now
      });
    }
    notify();
    return { bills: unpaid.length, total: total, fee: fee };
  }

  /* ---------- 备份与示例数据 ---------- */
  function exportJSON() {
    return JSON.stringify({
      app: '家庭记账本',
      schema: KEY,
      exportedAt: new Date().toISOString(),
      data: data
    }, null, 2);
  }

  /* 导入并整体替换,成功返回条数统计,失败抛错 */
  function importJSON(str) {
    var parsed;
    try {
      parsed = JSON.parse(str);
    } catch (e) {
      throw new Error('文件不是有效的 JSON');
    }
    var obj = parsed && parsed.data ? parsed.data : parsed;
    if (!obj || !Array.isArray(obj.transactions) || !Array.isArray(obj.accounts)) {
      throw new Error('文件格式不符合备份格式(缺少 accounts/transactions)');
    }
    data = normalize(obj);
    data.meta.seeded = true;
    notify();
    return {
      accounts: data.accounts.length,
      categories: data.categories.length,
      transactions: data.transactions.length
    };
  }

  function csvField(s) {
    s = String(s === null || s === undefined ? '' : s);
    if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function exportCSV() {
    var head = ['日期', '类型', '分类', '账户', '转入账户', '金额(元)', '备注'];
    var lines = [head.map(csvField).join(',')];
    var rows = data.transactions.slice().sort(function (a, b) {
      return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
    });
    rows.forEach(function (t) {
      lines.push([
        t.date,
        U.TX_TYPES[t.type].label,
        t.categoryId ? categoryName(t.categoryId) : '',
        accountName(t.accountId),
        t.type === 'transfer' ? accountName(t.toAccountId) : '',
        U.centsToYuan(t.amount),
        t.note
      ].map(csvField).join(','));
    });
    return '\uFEFF' + lines.join('\r\n');
  }

  function resetAll() {
    storage.removeItem(KEY);
    data = blank();
    seedDefaults();
    applyFirstRunDefaults();
    notify();
  }

  /* 覆盖当前数据,载入一组近 3 个月的示例流水 */
  function loadDemoData() {
    var d = blank();
    d.meta.seeded = true;
    d.accounts = [
      { id: U.uid(), name: '现金', type: 'cash', initialBalance: 50000, archived: false },
      { id: U.uid(), name: '微信零钱', type: 'wechat', initialBalance: 30000, archived: false },
      { id: U.uid(), name: '招商银行卡', type: 'bank', initialBalance: 9000000, archived: false }
    ];
    d.categories = DEFAULT_CATEGORIES.map(function (c) {
      return { id: U.uid(), name: c.name, icon: c.icon, kind: c.kind };
    });
    var cat = {};
    d.categories.forEach(function (c) { cat[c.name] = c.id; });
    var acc = {};
    d.accounts.forEach(function (a) { acc[a.name] = a.id; });

    var txs = [];
    var today = U.todayStr();
    var todayDay = parseInt(today.slice(8, 10), 10);
    function day(m, dd) {
      if (m === U.currentMonth()) dd = Math.min(dd, todayDay);
      return m + '-' + U.pad2(dd);
    }
    function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
    function rand(min, max) { return min + Math.floor(Math.random() * (max - min + 1)); }
    function add(type, catName, amount, date, note, accName, toAccName) {
      txs.push({
        id: U.uid(),
        type: type,
        amount: amount,
        categoryId: catName ? cat[catName] : null,
        accountId: acc[accName],
        toAccountId: toAccName ? acc[toAccName] : null,
        date: date,
        note: note || '',
        createdAt: new Date().toISOString()
      });
    }

    U.monthRange(U.currentMonth(), 3).forEach(function (m) {
      add('income', '工资', 850000, day(m, 10), '工资', '招商银行卡');
      add('expense', '居住', 260000, day(m, 1), '房租水电', '招商银行卡');
      for (var i = 0; i < rand(9, 14); i++) {
        add('expense', '餐饮', rand(1200, 6800), day(m, rand(1, 28)), pick(['早餐', '午餐', '晚餐', '外卖', '奶茶']), pick(['微信零钱', '现金']));
      }
      for (var j = 0; j < rand(3, 6); j++) {
        add('expense', '交通', rand(200, 2500), day(m, rand(1, 28)), pick(['地铁', '打车', '公交']), '微信零钱');
      }
      if (rand(1, 10) > 3) add('expense', '购物', rand(5000, 40000), day(m, rand(1, 28)), pick(['衣服', '日用品大采购', '数码配件']), '招商银行卡');
      if (rand(1, 10) > 4) add('expense', '娱乐', rand(3000, 15000), day(m, rand(1, 28)), pick(['电影', '游戏', 'KTV']), '微信零钱');
      if (rand(1, 10) > 7) add('expense', '医疗', rand(3000, 30000), day(m, rand(1, 28)), '看病买药', '招商银行卡');
      if (rand(1, 10) > 6) add('expense', '日用', rand(1500, 9000), day(m, rand(1, 28)), '超市', '微信零钱');
      if (rand(1, 10) > 7) add('income', '红包', rand(2000, 20000), day(m, rand(1, 28)), '微信红包', '微信零钱');
      add('transfer', null, rand(100000, 300000), day(m, rand(1, 28)), '零花钱充值', '招商银行卡', '微信零钱');
    });
    d.transactions = txs;

    var cm = U.currentMonth(), pm = U.shiftMonth(cm, -1);
    [
      ['餐饮', 150000], ['交通', 30000], ['购物', 80000],
      ['日用', 30000], ['娱乐', 40000], ['居住', 300000]
    ].forEach(function (p) {
      d.budgets.push({ month: cm, categoryId: cat[p[0]], amount: p[1] });
      d.budgets.push({ month: pm, categoryId: cat[p[0]], amount: p[1] });
    });

    d.debts = DEFAULT_DEBTS.map(function (x) {
      return { id: U.uid(), month: x.month, amount: x.amount, note: '', createdAt: new Date().toISOString() };
    });
    d.meta.seededDebts = true;

    data = d;
    notify();
  }

  /* 导出的汇总接口 */
  return {
    KEY: KEY,
    load: load,
    getAll: function () { return data; },
    subscribe: subscribe,

    addAccount: addAccount,
    updateAccount: updateAccount,
    deleteAccount: deleteAccount,

    addCategory: addCategory,
    updateCategory: updateCategory,
    deleteCategory: deleteCategory,
    categoriesByKind: categoriesByKind,
    activeAccounts: activeAccounts,
    getAccount: getAccount,
    getCategory: getCategory,
    accountName: accountName,
    categoryName: categoryName,
    categoryIcon: categoryIcon,

    addTransaction: addTransaction,
    updateTransaction: updateTransaction,
    deleteTransaction: deleteTransaction,

    setBudget: setBudget,
    copyBudgets: copyBudgets,

    addDebt: addDebt,
    updateDebt: updateDebt,
    deleteDebt: deleteDebt,
    debtSummary: debtSummary,
    debtRemaining: debtRemaining,
    debtPayments: debtPayments,
    recordDebtPayment: recordDebtPayment,
    settleAllDebts: settleAllDebts,
    setQuickAccount: setQuickAccount,
    markBackup: markBackup,

    accountBalance: accountBalance,
    allBalances: allBalances,
    totalAssets: totalAssets,
    monthTotals: monthTotals,
    categoryTotals: categoryTotals,
    monthlySeries: monthlySeries,
    budgetStatus: budgetStatus,
    filterTransactions: filterTransactions,
    transactionsInMonth: transactionsInMonth,
    recentTransactions: recentTransactions,

    exportJSON: exportJSON,
    importJSON: importJSON,
    exportCSV: exportCSV,
    resetAll: resetAll,
    loadDemoData: loadDemoData
  };
});
