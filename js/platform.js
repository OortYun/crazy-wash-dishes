/**
 * 微信小游戏 (wx.*) & 浏览器 HTML5 双端适配层
 * 内置微信右上角转发给好友/分享朋友圈注册。
 */

export const isWeChat =
  typeof wx !== 'undefined' && typeof wx.createCanvas === 'function';

export const LOGICAL_WIDTH = 420;
export const LOGICAL_HEIGHT = 760;

export function initWeChatShare(getShareText) {
  if (!isWeChat) return;
  try {
    if (typeof wx.showShareMenu === 'function') {
      wx.showShareMenu({
        withShareTicket: true,
        menus: ['shareAppMessage', 'shareTimeline'],
      });
    }
    if (typeof wx.onShareAppMessage === 'function') {
      wx.onShareAppMessage(() => ({
        title: getShareText ? getShareText() : '第1关洗100个小瓷盘，第2关直接洗一万个大盘子！快来比手速！',
      }));
    }
  } catch {
    // 忽略非支持环境
  }
}

export function createMainCanvas() {
  if (isWeChat) {
    const info = wx.getSystemInfoSync();
    const canvas = wx.createCanvas();
    const dpr = Math.min(info.pixelRatio || 2, 3);
    canvas.width = Math.round(info.windowWidth * dpr);
    canvas.height = Math.round(info.windowHeight * dpr);
    return {
      canvas,
      dpr,
      screenWidth: info.windowWidth,
      screenHeight: info.windowHeight,
    };
  }

  const canvas = document.getElementById('game-canvas');
  const dpr = Math.min(window.devicePixelRatio || 2, 3);
  const rect = canvas.getBoundingClientRect();
  const screenWidth = Math.max(320, Math.round(rect.width || LOGICAL_WIDTH));
  const screenHeight = Math.max(540, Math.round(rect.height || LOGICAL_HEIGHT));
  canvas.width = Math.round(screenWidth * dpr);
  canvas.height = Math.round(screenHeight * dpr);
  return { canvas, dpr, screenWidth, screenHeight };
}

export function vibrate(type = 'light') {
  try {
    if (isWeChat && typeof wx.vibrateShort === 'function') {
      wx.vibrateShort({ type });
    } else if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(type === 'heavy' ? 30 : type === 'medium' ? 16 : 8);
    }
  } catch {
    // ignore
  }
}

export function storageGet(key, fallback = null) {
  try {
    if (isWeChat && typeof wx.getStorageSync === 'function') {
      const val = wx.getStorageSync(key);
      return val !== '' && val !== undefined && val !== null ? val : fallback;
    }
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function storageSet(key, value) {
  try {
    if (isWeChat && typeof wx.setStorageSync === 'function') {
      wx.setStorageSync(key, value);
    } else {
      localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // ignore
  }
}

export function requestFrame(cb) {
  if (typeof requestAnimationFrame === 'function') {
    return requestAnimationFrame(cb);
  }
  return setTimeout(() => cb(Date.now()), 16);
}

export function nowMs() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

export function bindInput(canvas, toLogical, handlers) {
  if (isWeChat) {
    wx.onTouchStart((e) => {
      const t = e.touches && e.touches[0];
      if (!t) return;
      const p = toLogical(t.clientX, t.clientY);
      handlers.onDown?.(p.x, p.y);
    });
    wx.onTouchMove((e) => {
      const t = e.touches && e.touches[0];
      if (!t) return;
      const p = toLogical(t.clientX, t.clientY);
      handlers.onMove?.(p.x, p.y);
    });
    wx.onTouchEnd((e) => {
      const t = (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0]);
      const p = t ? toLogical(t.clientX, t.clientY) : { x: 0, y: 0 };
      handlers.onUp?.(p.x, p.y);
    });
    return;
  }

  let active = false;
  const getPos = (e) => {
    const rect = canvas.getBoundingClientRect();
    return toLogical(e.clientX - rect.left, e.clientY - rect.top);
  };

  // 防止微信/iOS Safari 搓盘子时触发页面下拉回弹
  canvas.addEventListener('touchmove', (e) => {
    e.preventDefault();
  }, { passive: false });

  canvas.addEventListener('pointerdown', (e) => {
    active = true;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const p = getPos(e);
    handlers.onDown?.(p.x, p.y);
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = getPos(e);
    if (active) {
      handlers.onMove?.(p.x, p.y);
    } else {
      handlers.onHover?.(p.x, p.y);
    }
  });

  const endFn = (e) => {
    if (!active) return;
    active = false;
    const p = getPos(e);
    handlers.onUp?.(p.x, p.y);
  };

  canvas.addEventListener('pointerup', endFn);
  canvas.addEventListener('pointercancel', endFn);

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      handlers.onSpaceSlap?.();
    } else if (e.code === 'KeyQ' || e.code === 'KeyE') {
      handlers.onSkillKey?.();
    }
  });
}
