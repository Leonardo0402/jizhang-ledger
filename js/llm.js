/* LLM 分析层(可选,自带 API Key):OpenAI 兼容协议(chat/completions)。
 * 浏览器挂载为 window.AppLLM;Node 下 require 可加载(测试用,结构上不依赖 DOM)。
 *
 * 设计约束(见 AGENTS.md):
 *  - API Key 只存在浏览器 localStorage 的独立键 `jizhang.llm.v1`,绝不写进 `jizhang.data.v1`,
 *    因此导出 JSON 备份、导入、CSV 都不会带上 Key;也不进 Git。
 *  - 发给服务商的数据只包含聚合统计(金额、分类、预算、债务计划),不包含流水备注、账户名以外的个人信息。
 *  - 不发请求也能用:buildPromptText(month) 生成可直接粘贴到任意 AI 对话框的提示词。
 *  - 金额在数据层是"分";发给模型前统一换算成"元"并保留两位小数。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./store.js'), require('./utils.js'), require('./analytics.js'));
  } else {
    root.AppLLM = factory(root.AppStore, root.AppUtils, root.AppAnalytics);
  }
})(typeof self !== 'undefined' ? self : this, function (S, U, A) {
  'use strict';

  var CONFIG_KEY = 'jizhang.llm.v1';

  /* 常见服务商预设:Base URL 均为 OpenAI 兼容接口。模型名只是示例,随时可改(各家模型迭代很快)。 */
  var PRESETS = [
    { id: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
    { id: 'qwen', label: '通义千问(阿里云兼容模式)', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
    { id: 'ark', label: '豆包(火山方舟)', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3', model: '' },
    { id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
    { id: 'custom', label: '自定义(OpenAI 兼容)', baseUrl: '', model: '' }
  ];

  var SYSTEM_PROMPT = [
    '你是一个谨慎、务实的个人理财分析助手。你会收到用户某个月的记账统计数据(人民币,单位:元),请只根据这些数据给出简短、具体、可执行的消费与预算分析。',
    '规则:',
    '1. 只使用提供的数据,不要编造没有给出的收入、支出或负债;数据不足时直接说明。',
    '2. 不推荐具体理财产品、投资标的、贷款或借贷产品,不做收益承诺。',
    '3. 语气客观,不夸大、不指责用户。',
    '4. 用简体中文分点回答,总长度控制在 300 字以内。'
  ].join('\n');

  /* ---------- 存储(浏览器 localStorage;Node/隐私模式下退回内存) ---------- */
  var memStore = {};

  function getStorage() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
    } catch (e) { /* 隐私模式可能抛错 */ }
    return null;
  }

  function readRaw() {
    var st = getStorage();
    if (st) { try { return st.getItem(CONFIG_KEY) || ''; } catch (e) { /* fallthrough */ } }
    return memStore[CONFIG_KEY] || '';
  }

  function writeRaw(str) {
    var st = getStorage();
    if (st) { try { st.setItem(CONFIG_KEY, str); return; } catch (e) { /* fallthrough */ } }
    memStore[CONFIG_KEY] = str;
  }

  function defaults() {
    return { provider: 'custom', baseUrl: '', model: '', apiKey: '', temperature: 0.4 };
  }

  function clean(str) { return String(str === undefined || str === null ? '' : str).trim(); }

  function normalizeCfg(raw) {
    var d = defaults();
    if (!raw || typeof raw !== 'object') return d;
    var temp = Number(raw.temperature);
    return {
      provider: clean(raw.provider) || d.provider,
      baseUrl: clean(raw.baseUrl).replace(/\/+$/, ''),
      model: clean(raw.model),
      apiKey: clean(raw.apiKey),
      temperature: isFinite(temp) && temp >= 0 && temp <= 2 ? temp : d.temperature
    };
  }

  function getConfig() {
    var str = readRaw();
    if (!str) return defaults();
    try { return normalizeCfg(JSON.parse(str)); } catch (e) { return defaults(); }
  }

  function isValidBaseUrl(url) {
    if (/^https:\/\/[^\s]+$/i.test(url)) return true;
    /* 仅允许本机地址走 http,方便自建代理 */
    return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/[^\s]*)?$/i.test(url);
  }

  /* 保存配置:patch 里没出现的字段保持原值;apiKey 传 '' 或省略都表示"不改动已有 Key"。
   * 要清空 Key 请用 clearKey()。校验失败抛 Error(中文提示,可直接展示)。 */
  function saveConfig(patch) {
    patch = patch || {};
    var prev = getConfig();
    var next = normalizeCfg({
      provider: patch.provider !== undefined ? patch.provider : prev.provider,
      baseUrl: patch.baseUrl !== undefined ? patch.baseUrl : prev.baseUrl,
      model: patch.model !== undefined ? patch.model : prev.model,
      apiKey: patch.apiKey !== undefined && clean(patch.apiKey) ? patch.apiKey : prev.apiKey,
      temperature: patch.temperature !== undefined ? patch.temperature : prev.temperature
    });
    if (!isValidBaseUrl(next.baseUrl)) {
      throw new Error('Base URL 需以 https:// 开头(本机代理可用 http://localhost)');
    }
    if (!next.model) {
      throw new Error('请填写模型名称');
    }
    writeRaw(JSON.stringify(next));
    return next;
  }

  function clearKey() {
    var cfg = getConfig();
    cfg.apiKey = '';
    writeRaw(JSON.stringify(cfg));
    return cfg;
  }

  function clearAll() {
    var st = getStorage();
    if (st) { try { st.removeItem(CONFIG_KEY); } catch (e) { /* ignore */ } }
    memStore[CONFIG_KEY] = '';
  }

  function isConfigured(cfg) {
    var c = cfg || getConfig();
    return !!(c && c.baseUrl && c.model && c.apiKey);
  }

  function maskKey(key) {
    key = clean(key);
    if (!key) return '';
    if (key.length <= 8) return '****';
    return key.slice(0, 3) + '****' + key.slice(-4);
  }

  function providerLabel(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i].label;
    return id || '自定义';
  }

  function findPreset(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i];
    return null;
  }

  /* ---------- 提示词构造(不依赖 Key,也不依赖网络) ---------- */

  /* 分 → 元(两位小数的数字,供 JSON 序列化) */
  function yuan(cents) {
    return Math.round(Number(cents) || 0) / 100;
  }

  function pct(r) {
    return (r === null || r === undefined) ? null : Math.round(Number(r) * 1000) / 10;
  }

  /* 汇总要发给模型的聚合数据:不含任何流水备注(note)、不含 API Key。 */
  function buildPromptData(month) {
    var summary = A.monthSummary(month);
    var cats = A.categoryBreakdown(month, 'expense').slice(0, 12).map(function (c) {
      return {
        name: c.name, total: yuan(c.total), count: c.count,
        pct: pct(c.pct), prevTotal: yuan(c.prevTotal),
        changePct: c.deltaPct === null || c.deltaPct === undefined ? null : pct(c.deltaPct)
      };
    });
    var incomeCats = A.categoryBreakdown(month, 'income').slice(0, 6).map(function (c) {
      return { name: c.name, total: yuan(c.total), count: c.count, pct: pct(c.pct) };
    });
    var trend = A.monthlyTrend(month, 6).map(function (t) {
      return { month: t.month, income: yuan(t.income), expense: yuan(t.expense), balance: yuan(t.balance) };
    });
    var budgets = S.budgetStatus(month).filter(function (b) { return b.budget > 0; }).map(function (b) {
      return { name: b.name, budget: yuan(b.budget), spent: yuan(b.spent), usedPct: pct(b.pct) };
    });
    var accounts = A.accountBreakdown(month).map(function (a) {
      return { name: a.name, income: yuan(a.income), expense: yuan(a.expense), balance: yuan(a.balance) };
    });
    var top = A.topExpenses(month, 5).map(function (t) {
      return { name: t.name, amount: yuan(t.amount), date: t.date };
    });
    var debt = A.debtPlan();
    /* 不把 A.insights() 的文案放进提示词:其中「本月最大一笔支出」会带上流水备注(note)。
     * 发给模型的数据只保留金额/分类/日期等聚合字段。 */
    var all = S.getAll();
    var totalAssets = 0;
    var assetAccounts = [];
    (all.accounts || []).forEach(function (a) {
      if (a.archived) return;
      var bal = S.accountBalance(a.id);
      totalAssets += bal;
      assetAccounts.push({ name: a.name, type: a.type, balance: yuan(bal) });
    });

    return {
      month: U.monthLabelCN(month),
      currency: 'CNY',
      unit: '元',
      summary: {
        income: yuan(summary.income),
        expense: yuan(summary.expense),
        balance: yuan(summary.balance),
        savingsRatePct: pct(summary.savingsRate),
        txCount: summary.txCount,
        daysElapsed: summary.daysElapsed,
        daysInMonth: summary.daysInMonth,
        avgDailyExpense: yuan(summary.avgDailyExpense),
        expenseChangePct: (summary.expenseDeltaPct === null || summary.expenseDeltaPct === undefined) ? null : pct(summary.expenseDeltaPct),
        prevMonth: { month: summary.prev.month, income: yuan(summary.prev.income), expense: yuan(summary.prev.expense), balance: yuan(summary.prev.balance) }
      },
      expenseCategories: cats,
      incomeCategories: incomeCats,
      trend6m: trend,
      budgets: budgets,
      accountsThisMonth: accounts,
      topExpenses: top,
      debt: {
        total: yuan(debt.total), paid: yuan(debt.paid), remaining: yuan(debt.remaining),
        unpaidCount: debt.unpaidCount,
        nextDue: debt.nextDue ? { label: debt.nextDue.label, remaining: yuan(debt.nextDue.remaining) } : null,
        finalMonth: debt.finalMonth || null,
        avgMonthlyRemaining: yuan(debt.avgMonthlyRemaining)
      },
      assets: { total: yuan(totalAssets), accounts: assetAccounts }
    };
  }

  function buildUserMessage(month) {
    var data = buildPromptData(month);
    return [
      '请分析我 ' + U.monthLabelCN(month) + ' 的记账数据。下面是本地统计好的聚合数据(JSON,金额单位为元):',
      '',
      '```json',
      JSON.stringify(data, null, 2),
      '```',
      '',
      '请按以下结构输出:',
      '1. 本月概况:用 2 句话总结收支、结余与储蓄率。',
      '2. 值得注意的地方:1~3 条(可对比上月、分类结构、预算使用、花呗待还等)。',
      '3. 可执行建议:3~5 条,尽量带金额或比例。',
      '不要编造数据,不要推荐投资或借贷产品。'
    ].join('\n');
  }

  /* 返回 OpenAI 风格 messages 数组(供 chat 使用) */
  function buildMessages(month) {
    return [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: buildUserMessage(month) }
    ];
  }

  /* 纯文本版提示词:没有 API Key 时,复制到任意 AI 对话框也能得到分析 */
  function buildPromptText(month) {
    return '【系统提示】\n' + SYSTEM_PROMPT + '\n\n【用户消息】\n' + buildUserMessage(month) + '\n';
  }

  /* ---------- 请求 ---------- */

  function parseErrorDetail(text) {
    try {
      var j = JSON.parse(text);
      if (j && j.error && j.error.message) return String(j.error.message).slice(0, 160);
      if (j && j.message) return String(j.message).slice(0, 160);
    } catch (e) { /* 非 JSON */ }
    return clean(text).slice(0, 160);
  }

  function apiError(status, text) {
    var detail = parseErrorDetail(text);
    var msg;
    if (status === 401 || status === 403) msg = 'API Key 无效或没有权限(HTTP ' + status + ')';
    else if (status === 402) msg = '服务商提示余额不足或额度已用完(HTTP 402)';
    else if (status === 404) msg = '接口或模型不存在(HTTP 404),请检查 Base URL 与模型名称';
    else if (status === 429) msg = '请求过于频繁或额度不足(HTTP 429)';
    else if (status >= 500) msg = '服务商暂时不可用(HTTP ' + status + ')';
    else msg = '请求失败(HTTP ' + status + ')';
    if (detail) msg += ':' + detail;
    var err = new Error(msg);
    err.isLLMError = true;
    err.status = status;
    return err;
  }

  /* 调用 OpenAI 兼容的 /chat/completions,返回助手回复文本(Promise<string>)。
   * opts: { fetchImpl?, timeoutMs?, maxTokens?, signal? } —— fetchImpl 用于测试注入。 */
  function chat(cfg, messages, opts) {
    opts = opts || {};
    return new Promise(function (resolve, reject) {
      if (!cfg || !cfg.baseUrl || !cfg.model) { reject(new Error('尚未配置 AI 服务')); return; }
      if (!cfg.apiKey) { reject(new Error('尚未填写 API Key')); return; }
      var fetchImpl = opts.fetchImpl || (typeof fetch === 'function' ? fetch : null);
      if (!fetchImpl) { reject(new Error('当前环境不支持网络请求')); return; }

      var url = String(cfg.baseUrl).replace(/\/+$/, '') + '/chat/completions';
      var timeoutMs = Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : 45000;
      var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      var timer = null;
      if (ctrl) {
        timer = setTimeout(function () { try { ctrl.abort(); } catch (e) { /* ignore */ } }, timeoutMs);
      }
      var body = {
        model: cfg.model,
        messages: messages,
        stream: false,
        temperature: cfg.temperature === undefined || cfg.temperature === null ? 0.4 : cfg.temperature
      };
      if (opts.maxTokens) body.max_tokens = opts.maxTokens;

      var p;
      try {
        p = fetchImpl(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.apiKey },
          body: JSON.stringify(body),
          signal: ctrl ? ctrl.signal : (opts.signal || undefined)
        });
      } catch (e) {
        reject(new Error('网络请求失败:' + (e && e.message ? e.message : String(e))));
        return;
      }

      Promise.resolve(p).then(function (res) {
        return res.text().then(function (text) { return { res: res, text: text }; });
      }).then(function (r) {
        if (!r.res.ok) throw apiError(r.res.status, r.text);
        var j;
        try { j = JSON.parse(r.text); } catch (e) { throw new Error('服务商返回的不是合法 JSON'); }
        var content = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
        if (typeof content !== 'string' || !content.trim()) throw new Error('服务商返回了空内容');
        return content.trim();
      }).then(function (text) {
        if (timer) clearTimeout(timer);
        resolve(text);
      }, function (err) {
        if (timer) clearTimeout(timer);
        if (err && err.isLLMError) { reject(err); return; }
        if (err && err.name === 'AbortError') { reject(new Error('请求超时,请检查网络或稍后重试')); return; }
        if (err && /服务商返回/.test(err.message || '')) { reject(err); return; }
        reject(new Error('网络请求失败:' + (err && err.message ? err.message : String(err))));
      });
    });
  }

  /* 用最小请求验证配置是否可用;成功返回回复文本(通常为 OK),失败抛中文 Error */
  function testConnection(cfg, opts) {
    return chat(cfg, [{ role: 'user', content: '请只回复两个字母:OK' }], {
      fetchImpl: opts && opts.fetchImpl,
      timeoutMs: (opts && opts.timeoutMs) || 20000,
      maxTokens: 8
    });
  }

  /* 用当前配置分析某个月;未配置时抛 Error。opts 可带 { fetchImpl, timeoutMs } */
  function analyze(month, opts) {
    opts = opts || {};
    var cfg = opts.config || getConfig();
    if (!isConfigured(cfg)) return Promise.reject(new Error('尚未配置 AI 服务'));
    return chat(cfg, buildMessages(month), opts);
  }

  return {
    CONFIG_KEY: CONFIG_KEY,
    PRESETS: PRESETS,
    SYSTEM_PROMPT: SYSTEM_PROMPT,
    getConfig: getConfig,
    saveConfig: saveConfig,
    clearKey: clearKey,
    clearAll: clearAll,
    isConfigured: isConfigured,
    maskKey: maskKey,
    providerLabel: providerLabel,
    findPreset: findPreset,
    isValidBaseUrl: isValidBaseUrl,
    buildPromptData: buildPromptData,
    buildMessages: buildMessages,
    buildPromptText: buildPromptText,
    chat: chat,
    testConnection: testConnection,
    analyze: analyze
  };
});