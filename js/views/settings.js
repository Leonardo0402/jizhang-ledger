/* 设置页:分类管理 + 数据备份(JSON/CSV 导入导出)+ 示例数据 + 清空 */
window.Views = window.Views || {};
Views.settings = (function () {
  'use strict';
  var U = window.AppUtils;
  var S = window.AppStore;
  var UIx = window.UI;

  function catRows(kind) {
    return S.categoriesByKind(kind).map(function (c) {
      return (
        '<div class="cat-row">' +
        '  <span>' + c.icon + '</span>' +
        '  <span class="grow">' + U.esc(c.name) + '</span>' +
        '  <button class="icon-btn" data-act="edit-cat" data-id="' + c.id + '" title="编辑">✏️</button>' +
        '  <button class="icon-btn" data-act="del-cat" data-id="' + c.id + '" title="删除">🗑️</button>' +
        '</div>'
      );
    }).join('');
  }

  function addRow(kind) {
    return (
      '<div class="add-cat-row" data-kind="' + kind + '">' +
      '  <input class="input icon-input" placeholder="😊" maxlength="4">' +
      '  <input class="input name-input" placeholder="新分类名称" maxlength="10">' +
      '  <button class="btn btn-sm btn-primary">添加</button>' +
      '</div>'
    );
  }

  function backupLabel(iso) {
    if (!iso) return '还没有备份过';
    var t = Date.parse(iso);
    if (isNaN(t)) return '还没有备份过';
    var d = new Date(t);
    var days = Math.floor((Date.now() - t) / 86400000);
    return d.getFullYear() + '-' + U.pad2(d.getMonth() + 1) + '-' + U.pad2(d.getDate()) + ' ' +
      U.pad2(d.getHours()) + ':' + U.pad2(d.getMinutes()) +
      (days <= 0 ? '（今天）' : '（' + days + ' 天前）');
  }

  function installHtml() {
    var pwa = window.PWA;
    if (pwa && pwa.isStandalone && pwa.isStandalone()) {
      return '<p class="hint" style="margin:0">✓ 正在以应用模式运行（已安装到桌面）。</p>';
    }
    var html = '';
    if (pwa && pwa.canInstall && pwa.canInstall()) {
      html += '<div class="setting-ops install-ops"><button class="btn btn-primary" id="btn-install">安装到手机桌面</button></div>';
    }
    html += '<ol class="install-steps">' +
      '  <li>用手机上的 Chrome 打开本应用（需要 https 链接，例如部署后的线上地址）。</li>' +
      '  <li>点浏览器菜单里的「安装应用」或「添加到主屏幕」。</li>' +
      '  <li>之后从桌面图标启动，全屏运行；首次打开后核心文件会缓存在本机，断网也能记账。</li>' +
      '</ol>';
    if (location.protocol === 'file:') {
      html += '<p class="hint">当前是通过本地文件（file://）打开的：浏览器不允许注册离线缓存，也无法安装到桌面。把整个「记账」文件夹部署成 https 网站后即可安装。</p>';
    }
    return html;
  }

  /* AI 分析(可选):API Key 只存本机浏览器,不进 JSON 备份 */
  function llmHtml() {
    var L = window.AppLLM;
    if (!L) return '<p class="hint">AI 模块未加载。</p>';
    var cfg = L.getConfig();
    var known = L.PRESETS.some(function (p) { return p.id === cfg.provider; });
    var opts = L.PRESETS.map(function (p) {
      return '<option value="' + p.id + '"' + (p.id === cfg.provider ? ' selected' : '') + '>' + U.esc(p.label) + '</option>';
    }).join('');
    if (!known) opts = '<option value="' + U.esc(cfg.provider) + '" selected>' + U.esc(cfg.provider) + '</option>' + opts;
    var status;
    if (L.isConfigured(cfg)) {
      status = '已配置:<b>' + U.esc(L.providerLabel(cfg.provider)) + '</b> · ' + U.esc(cfg.model) +
        ' · Key ' + U.esc(L.maskKey(cfg.apiKey));
    } else if (cfg.baseUrl || cfg.model) {
      status = '已保存地址与模型,但还没有 API Key(无法一键解读;仍可复制提示词手动使用)';
    } else {
      status = '未配置 API Key(不配置也能在分析页「复制提示词」手动使用)';
    }
    var keyPh = cfg.apiKey ? '已保存 ' + L.maskKey(cfg.apiKey) + '(留空表示不修改)' : 'sk-...';
    return '' +
      '<div class="llm-status" id="llm-status">' + status + '</div>' +
      '<div class="llm-form" id="llm-form">' +
      '  <div class="form-item"><label class="form-label" for="llm-provider">服务商</label>' +
      '    <select class="select" id="llm-provider">' + opts + '</select></div>' +
      '  <div class="form-item"><label class="form-label" for="llm-base">API Base URL</label>' +
      '    <input class="input" id="llm-base" type="url" inputmode="url" autocomplete="off" placeholder="https://api.deepseek.com/v1" value="' + U.esc(cfg.baseUrl) + '"></div>' +
      '  <div class="form-item"><label class="form-label" for="llm-model">模型</label>' +
      '    <input class="input" id="llm-model" autocomplete="off" placeholder="deepseek-chat" value="' + U.esc(cfg.model) + '"></div>' +
      '  <div class="form-item"><label class="form-label" for="llm-key">API Key</label>' +
      '    <input class="input" id="llm-key" type="password" autocomplete="off" placeholder="' + U.esc(keyPh) + '"></div>' +
      '  <div class="setting-ops">' +
      '    <button class="btn btn-primary" id="btn-llm-save">保存</button>' +
      '    <button class="btn" id="btn-llm-test">测试连接</button>' +
      '    <button class="btn btn-ghost" id="btn-llm-clear">清除 Key</button>' +
      '  </div>' +
      '</div>' +
      '<p class="hint">只支持 OpenAI 兼容接口(/chat/completions)。API Key 只保存在这台浏览器的 localStorage(独立于账本数据),' +
      '不会进 JSON 备份、不会上传到本应用;只有你在分析页点「让 AI 解读本月」时,才会把聚合统计(不含流水备注)直接发给你填写的服务商。' +
      '公用或借用设备请不要保存 Key。</p>';
  }

  function render(el) {
    var root = el;
    var d = S.getAll();
    var dataSize = JSON.stringify(d).length;
    root.innerHTML =
      '<div class="settings-wrap">' +
      '<div class="card">' +
      '  <div class="card-title">分类管理</div>' +
      '  <div class="cat-cols">' +
      '    <div class="cat-col"><h4>支出分类</h4>' + catRows('expense') + addRow('expense') + '</div>' +
      '    <div class="cat-col"><h4>收入分类</h4>' + catRows('income') + addRow('income') + '</div>' +
      '  </div>' +
      '</div>' +
      '<div class="card">' +
      '  <div class="card-title">数据管理</div>' +
      '  <div class="kv-line"><span>上次 JSON 备份</span><span class="kv-val">' + U.esc(backupLabel(d.meta.lastBackupAt)) + '</span></div>' +
      '  <div class="kv-line"><span>当前数据</span><span class="kv-val">' + d.transactions.length + ' 条流水 · ' + d.accounts.length + ' 个账户 · 约 ' + Math.max(1, Math.round(dataSize / 1024)) + ' KB</span></div>' +
      '  <div class="setting-ops">' +
      '    <button class="btn" id="btn-export-json">导出 JSON 备份</button>' +
      '    <button class="btn" id="btn-import-json">导入 JSON 备份</button>' +
      '    <button class="btn" id="btn-export-csv">导出 CSV(Excel)</button>' +
      '    <button class="btn btn-ghost" id="btn-demo">载入示例数据</button>' +
      '    <button class="btn btn-danger-soft" id="btn-reset">清空全部数据</button>' +
      '  </div>' +
      '  <input type="file" id="import-file" accept=".json,application/json" style="display:none">' +
      '  <p class="hint">' +
      '    数据保存在当前浏览器的 localStorage 中,不会上传到任何服务器。' +
      '    建议定期「导出 JSON 备份」;更换浏览器或设备时,先导出再在新设备导入。' +
      '    单浏览器存储上限约 5MB(约两万条流水)。</p>' +
      '</div>' +
      '<div class="card">' +
      '  <div class="card-title">AI 分析(可选,自带 API Key)</div>' +
      llmHtml() +
      '</div>' +
      '<div class="card">' +
      '  <div class="card-title">安装到手机</div>' +
      installHtml() +
      '</div>' +
      '<div class="card">' +
      '  <div class="card-title">关于</div>' +
      '  <p class="hint">家庭记账本 v1.2 · 纯前端本地应用，手机与电脑都能用，图表由 ECharts 驱动；AI 解读为可选功能，不配置也能正常记账与分析。</p>' +
      '</div>' +
      '</div>';

    var installBtn = root.querySelector('#btn-install');
    if (installBtn) {
      installBtn.addEventListener('click', function () {
        if (!(window.PWA && window.PWA.promptInstall)) return;
        window.PWA.promptInstall().then(function (r) {
          if (r && r.outcome === 'accepted') UIx.toast('安装成功，可从桌面启动', 'ok');
          else UIx.toast('已取消安装', '');
        });
      });
    }

    /* ---- AI 分析(可选):配置只写 localStorage 的 jizhang.llm.v1 ---- */
    function bindLlmSettings() {
      var L = window.AppLLM;
      if (!L) return;
      var form = root.querySelector('#llm-form');
      if (!form) return;
      var sel = form.querySelector('#llm-provider');
      var baseEl = form.querySelector('#llm-base');
      var modelEl = form.querySelector('#llm-model');
      var keyEl = form.querySelector('#llm-key');
      var testBtn = form.querySelector('#btn-llm-test');

      sel.addEventListener('change', function () {
        var p = L.findPreset(sel.value);
        if (!p) return;
        if (p.baseUrl) baseEl.value = p.baseUrl;
        if (p.model) modelEl.value = p.model;
      });

      function draftConfig() {
        var saved = L.getConfig();
        return {
          provider: sel.value,
          baseUrl: baseEl.value.trim().replace(/\/+$/, ''),
          model: modelEl.value.trim(),
          apiKey: keyEl.value.trim() || saved.apiKey
        };
      }

      form.querySelector('#btn-llm-save').addEventListener('click', function () {
        var d = draftConfig();
        try {
          var saved = L.saveConfig(d);
          render(el);
          if (saved.apiKey) UIx.toast('已保存,可在分析页让 AI 解读本月', 'ok');
          else UIx.toast('已保存地址与模型,但还没填 API Key', '');
        } catch (err) {
          UIx.toast(err.message, 'err');
        }
      });

      testBtn.addEventListener('click', function () {
        var d = draftConfig();
        if (!L.isValidBaseUrl(d.baseUrl)) { UIx.toast('Base URL 需以 https:// 开头(本机代理可用 http://localhost)', 'err'); return; }
        if (!d.model) { UIx.toast('请填写模型名称', 'err'); return; }
        if (!d.apiKey) { UIx.toast('请先填写 API Key', 'err'); return; }
        var oldText = testBtn.textContent;
        testBtn.disabled = true;
        testBtn.textContent = '测试中…';
        L.testConnection(d).then(function (reply) {
          UIx.toast('连接成功:' + String(reply).slice(0, 20), 'ok');
        }, function (err) {
          UIx.toast('连接失败:' + (err && err.message ? err.message : String(err)), 'err');
        }).then(function () {
          testBtn.disabled = false;
          testBtn.textContent = oldText;
        });
      });

      form.querySelector('#btn-llm-clear').addEventListener('click', function () {
        UIx.confirm({
          title: '清除 API Key',
          message: '只删除保存在这台浏览器里的 API Key,保留服务商地址与模型。确定继续吗?',
          danger: true, okText: '清除 Key',
          onOk: function () {
            window.AppLLM.clearKey();
            render(el);
            UIx.toast('已清除 API Key', 'ok');
          }
        });
      });
    }
    bindLlmSettings();

    /* ---- 分类管理(绑定在每次重建的 settings-wrap 上,避免监听器叠加) ---- */
    root.querySelector('.settings-wrap').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act]');
      if (btn && btn.dataset.act === 'edit-cat') {
        editCat(btn.getAttribute('data-id'));
        return;
      }
      if (btn && btn.dataset.act === 'del-cat') {
        var cid = btn.getAttribute('data-id');
        var c = S.getCategory(cid);
        if (!c) return;
        UIx.confirm({
          title: '删除分类',
          message: '确定删除分类「' + c.name + '」吗?已被流水使用的分类无法删除。',
          danger: true, okText: '删除',
          onOk: function () {
            try {
              S.deleteCategory(cid);
              UIx.toast('已删除', 'ok');
            } catch (err) {
              UIx.toast(err.message, 'err');
            }
          }
        });
        return;
      }
      var addBtn = e.target.closest('.add-cat-row .btn');
      if (addBtn) {
        var row = addBtn.closest('.add-cat-row');
        var kind = row.dataset.kind;
        var name = row.querySelector('.name-input').value.trim();
        var icon = row.querySelector('.icon-input').value.trim();
        if (!name) { UIx.toast('请输入分类名称', 'err'); return; }
        S.addCategory({ name: name, icon: icon, kind: kind });
        UIx.toast('已添加', 'ok');
      }
    });

    function editCat(id) {
      var c = S.getCategory(id);
      if (!c) return;
      var body = document.createElement('div');
      body.innerHTML =
        '<div class="form-item"><label class="form-label">图标</label>' +
        '  <input class="input" id="cf-icon" maxlength="4" style="width:80px;text-align:center" value="' + U.esc(c.icon) + '"></div>' +
        '<div class="form-item"><label class="form-label">名称</label>' +
        '  <input class="input" id="cf-name" maxlength="10" style="width:100%" value="' + U.esc(c.name) + '"></div>' +
        '<div class="modal-foot">' +
        '  <button class="btn btn-ghost" id="cf-cancel">取消</button>' +
        '  <button class="btn btn-primary" id="cf-save">保存</button>' +
        '</div>';
      var m = UIx.openModal({ title: '编辑分类', body: body, small: true, dismissable: false });
      body.querySelector('#cf-cancel').addEventListener('click', m.close);
      body.querySelector('#cf-save').addEventListener('click', function () {
        var name = body.querySelector('#cf-name').value.trim();
        if (!name) { UIx.toast('名称不能为空', 'err'); return; }
        S.updateCategory(id, { name: name, icon: body.querySelector('#cf-icon').value.trim() });
        m.close();
        UIx.toast('已保存', 'ok');
      });
    }

    /* ---- 数据管理 ---- */
    root.querySelector('#btn-export-json').addEventListener('click', function () {
      U.download('记账备份-' + U.todayStr() + '.json', S.exportJSON(), 'application/json');
      S.markBackup();
      UIx.toast('已导出 JSON 备份', 'ok');
    });

    var fileInput = root.querySelector('#import-file');
    root.querySelector('#btn-import-json').addEventListener('click', function () {
      fileInput.value = '';
      fileInput.click();
    });
    fileInput.addEventListener('change', function () {
      var file = fileInput.files && fileInput.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        var text = String(reader.result);
        UIx.confirm({
          title: '导入备份',
          message: '导入将覆盖当前全部数据(账户、分类、流水、预算),确定继续吗?',
          danger: true, okText: '导入并覆盖',
          onOk: function () {
            try {
              var r = S.importJSON(text);
              UIx.toast('已导入 ' + r.transactions + ' 条流水', 'ok');
            } catch (e) {
              UIx.toast('导入失败:' + e.message, 'err');
            }
          }
        });
      };
      reader.readAsText(file, 'utf-8');
    });

    root.querySelector('#btn-export-csv').addEventListener('click', function () {
      U.download('记账明细-' + U.todayStr() + '.csv', S.exportCSV(), 'text/csv;charset=utf-8');
      UIx.toast('已导出 CSV', 'ok');
    });

    root.querySelector('#btn-demo').addEventListener('click', function () {
      UIx.confirm({
        title: '载入示例数据',
        message: '将用近 3 个月的示例流水覆盖当前数据,确定继续吗?',
        danger: true, okText: '载入',
        onOk: function () { S.loadDemoData(); UIx.toast('示例数据已载入', 'ok'); }
      });
    });

    root.querySelector('#btn-reset').addEventListener('click', function () {
      UIx.confirm({
        title: '清空全部数据',
        message: '将删除全部账户、分类、流水和预算,且无法恢复!建议先导出备份。确定继续吗?',
        danger: true, okText: '全部清空',
        onOk: function () { S.resetAll(); UIx.toast('已清空,恢复默认分类与账户', 'ok'); }
      });
    });
  }

  return { render: render };
})();
