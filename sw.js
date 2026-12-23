/*
 * Service Worker —— 家庭记账本 PWA 离线壳
 * 零构建、无 ES modules，ES5 风格。
 * 缓存策略：
 *  - 页面导航(navigate)：network-first，在线时优先网络并回写缓存，离线回退到 index.html；
 *  - 其余同源 GET 请求：cache-first，命中直接返回，未命中走网络并在成功后写入运行时缓存；
 *  - vendor/echarts.min.js（约 1MB）不预缓存，首次请求成功后再进入运行时缓存。
 */

// 当前缓存版本号；发版时递增，activate 阶段会清理旧缓存。
var CACHE = 'jizhang-shell-v1.2.0';

// 预缓存清单（相对站点根目录）。
// 并行开发的伙伴文件此刻可能尚缺，单个文件 add 失败不影响 install 完成。
var PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './css/analysis.css',
  './css/more.css',
  './js/utils.js',
  './js/store.js',
  './js/analytics.js',
  './js/llm.js',
  './js/pwa.js',
  './js/ui.js',
  './js/charts.js',
  './js/views/dashboard.js',
  './js/views/records.js',
  './js/views/analysis.js',
  './js/views/accounts.js',
  './js/views/debts.js',
  './js/views/budgets.js',
  './js/views/more.js',
  './js/views/settings.js',
  './js/app.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

// install：逐个预缓存，任一文件缺失仅静默跳过，最后激活到当前 SW。
self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(
        PRECACHE_URLS.map(function (url) {
          return cache.add(new Request(url, { cache: 'reload' })).catch(function () {
            // 文件暂缺或离线：忽略，不中断本次安装。
          });
        })
      );
    }).then(function () {
      self.skipWaiting();
    })
  );
});

// activate：清理不属于当前版本的旧缓存，并接管所有客户端页面。
self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.map(function (key) {
          if (key !== CACHE) {
            return caches.delete(key);
          }
        })
      );
    }).then(function () {
      self.clients.claim();
    })
  );
});

// 仅处理同源 http(s) 的 GET 请求；跨域、非 GET（如表单 POST）一律放行。
function isHandled(request) {
  if (request.method !== 'GET') return false;
  var url;
  try {
    url = new URL(request.url);
  } catch (e) {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  return url.origin === self.location.origin;
}

// network-first：导航页面优先网络，成功后回写缓存；网络失败回退到离线壳 index.html。
function networkFirst(request) {
  return fetch(request).then(function (response) {
    if (response && response.ok) {
      var copy = response.clone();
      caches.open(CACHE).then(function (cache) {
        cache.put(request, copy);
      });
    }
    return response;
  }).catch(function () {
    return caches.match('./index.html').then(function (fallback) {
      return fallback || Response.error();
    });
  });
}

// cache-first：静态资源/脚本/图标先读缓存；未命中走网络，成功后克隆写入当前缓存。
function cacheFirst(request) {
  return caches.match(request).then(function (cached) {
    if (cached) return cached;
    return fetch(request).then(function (response) {
      if (response && response.ok) {
        var copy = response.clone();
        caches.open(CACHE).then(function (cache) {
          cache.put(request, copy);
        });
      }
      return response;
    }).catch(function () {
      return cached || Response.error();
    });
  });
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (!isHandled(request)) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request));
  } else {
    event.respondWith(cacheFirst(request));
  }
});

// 页面可主动通知 SW 跳过等待（例如检测到新版本后）。
self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
