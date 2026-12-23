/*
 * PWA 安装与 Service Worker 注册辅助。
 * 普通 IIFE，挂到 window.PWA；ES5 风格，不依赖任何 UI 模块。
 * 说明：
 *  - beforeinstallprompt 在脚本加载时立即挂上，preventDefault 后保存事件对象，
 *    供 promptInstall() 主动触发安装弹窗；appinstalled 时清空。
 *  - SW 仅在 https 或 localhost/127.0.0.1 下注册；file:// 静默跳过。
 */

(function () {
  'use strict';

  // 暂存的 beforeinstallprompt 事件；未捕获时为 null。
  var deferredPrompt = null;
  // controllerchange 刷新去重标记。
  var refreshed = false;

  // 安装提示：阻止浏览器默认横幅，保存事件供稍后调用。
  window.addEventListener('beforeinstallprompt', function (event) {
    event.preventDefault();
    deferredPrompt = event;
  });

  // 安装完成后清空暂存事件。
  window.addEventListener('appinstalled', function () {
    deferredPrompt = null;
  });

  // 当前环境是否允许注册 Service Worker（https 或本机回环地址）。
  function isSecureOk() {
    var loc = window.location;
    return loc.protocol === 'https:' ||
      loc.hostname === 'localhost' ||
      loc.hostname === '127.0.0.1';
  }

  // 是否已以独立应用（standalone）方式运行（添加到主屏幕后）。
  function isStandalone() {
    return !!(
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      navigator.standalone === true
    );
  }

  // 是否已经捕获到可触发的安装提示。
  function canInstall() {
    return deferredPrompt !== null;
  }

  // 主动触发安装弹窗。
  // 返回 Promise，结果为 { outcome: 'accepted' | 'dismissed' | 'unavailable' }。
  function promptInstall() {
    if (!deferredPrompt) {
      return Promise.resolve({ outcome: 'unavailable' });
    }
    var promptEvent = deferredPrompt;
    deferredPrompt = null; // 只允许弹一次，清空暂存

    return promptEvent.prompt().then(function () {
      return promptEvent.userChoice;
    }).then(function (choice) {
      var outcome = choice && choice.outcome === 'accepted' ? 'accepted' : 'dismissed';
      return { outcome: outcome };
    }).catch(function () {
      return { outcome: 'unavailable' };
    });
  }

  // 注册 SW；幂等。仅在安全环境下注册。
  // 若注册前页面已有 controller（说明是旧版 SW 接管），controllerchange 时刷新一次；
  // 首次安装 SW 不刷新页面。
  function init() {
    if (init._done) return;
    init._done = true;

    if (!('serviceWorker' in navigator)) return;
    if (!isSecureOk()) return; // file:// 等环境静默跳过

    var hadController = !!navigator.serviceWorker.controller;

    navigator.serviceWorker.register('./sw.js').catch(function () {
      // 注册失败（如网络/权限问题）不影响应用本体使用。
    });

    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (refreshed) return;
      if (!hadController) return; // 首次由新 SW 接管，不刷新
      refreshed = true;
      window.location.reload();
    });
  }

  window.PWA = {
    init: init,
    canInstall: canInstall,
    isStandalone: isStandalone,
    isSecureOk: isSecureOk,
    promptInstall: promptInstall
  };
})();
