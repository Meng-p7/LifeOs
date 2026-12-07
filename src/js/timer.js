/* ================= 专注计时引擎（番茄钟） =================
 * 规则：
 * - 同时只允许一个计时；开始新的必须先结束或丢弃当前计时；
 * - 支持番茄钟倒计时（默认 25 分钟）与自由正计时（targetMs=0）；
 * - 计时状态持久化到 localStorage，刷新/切页面不丢，恢复后继续累计；
 * - 倒计时到达目标时长时触发声音、通知与全局状态提示；
 * - stop() 返回本次实际时长（分钟），由调用方记入对应事项，引擎不直接写业务数据。 */
"use strict";

const DEFAULT_TITLE = "LifeOS · 个人生活操作系统";

const Timer = {
  active: null,   // { itemId, note, startedAt, accumMs, pausedAt, targetMs, notified }
  _tick: null,

  load() {
    try {
      const raw = JSON.parse(localStorage.getItem(TIMER_KEY) || "null");
      if (raw && raw.itemId) {
        if (raw.targetMs === undefined) raw.targetMs = 25 * 60000;
        this.active = raw;
      }
    } catch (e) { this.active = null; }
    return this.active;
  },

  persist() {
    try {
      if (this.active) localStorage.setItem(TIMER_KEY, JSON.stringify(this.active));
      else localStorage.removeItem(TIMER_KEY);
    } catch (e) { /* 忽略 */ }
  },

  isRunning() { return !!(this.active && !this.active.pausedAt); },
  isCountdown() { return !!(this.active && this.active.targetMs > 0); },
  elapsedMs() {
    if (!this.active) return 0;
    const now = this.active.pausedAt || Date.now();
    return Math.max(0, this.active.accumMs + (now - this.active.startedAt));
  },
  remainingMs() {
    if (!this.isCountdown()) return 0;
    return Math.max(0, this.active.targetMs - this.elapsedMs());
  },
  isOvertime() {
    return this.isCountdown() && this.elapsedMs() >= this.active.targetMs;
  },
  progress() {
    if (!this.isCountdown()) return 0;
    return Math.min(1, this.elapsedMs() / this.active.targetMs);
  },
  displayClock() {
    if (!this.active) return "00:00";
    if (!this.isCountdown()) return fmtClock(this.elapsedMs() / 1000);
    const diff = this.active.targetMs - this.elapsedMs();
    if (diff > 0) return fmtClock(Math.ceil(diff / 1000));
    const overSec = Math.floor(-diff / 1000);
    return overSec > 0 ? "+" + fmtClock(overSec) : "00:00";
  },

  start(itemId, note, targetMin) {
    if (this.active) {
      UI.toast("已有计时在进行，请先结束或丢弃");
      return false;
    }
    const mins = targetMin !== undefined ? targetMin : (Store.state.settings.pomodoroMin ?? 25);
    const targetMs = mins > 0 ? mins * 60000 : 0;
    this.active = {
      itemId, note: note || "", startedAt: Date.now(),
      accumMs: 0, pausedAt: null, targetMs, notified: false
    };
    this.persist();
    this.startTick();
    this.syncUI();
    UI.toast(mins > 0 ? `番茄钟开始（${mins} 分钟）` : "自由计时开始");
    return true;
  },

  pause() {
    if (!this.active || this.active.pausedAt) return;
    this.active.accumMs += Date.now() - this.active.startedAt;
    this.active.pausedAt = Date.now();
    this.persist();
    this.syncUI();
    UI.toast("已暂停");
  },

  resume() {
    if (!this.active || !this.active.pausedAt) return;
    this.active.startedAt = Date.now();
    this.active.pausedAt = null;
    this.persist();
    this.syncUI();
    UI.toast("继续计时");
  },

  togglePause() {
    if (!this.active) return;
    if (this.isRunning()) this.pause();
    else this.resume();
    if (App.curView === "study") StudyView.render();
    if (App.curView === "today") TodayView.render();
  },

  /* 结束：返回 { itemId, minutes } 并清空计时；不足 1 分钟按 1 分钟计 */
  stop() {
    if (!this.active) return null;
    const minutes = Math.max(1, Math.round(this.elapsedMs() / 60000));
    const result = { itemId: this.active.itemId, minutes };
    this.discard();
    return result;
  },

  discard() {
    this.active = null;
    this.persist();
    this.stopTick();
    this.syncUI();
  },

  checkAlarm() {
    if (!this.active || !this.isCountdown() || this.active.notified) return;
    if (this.elapsedMs() < this.active.targetMs) return;
    this.active.notified = true;
    this.persist();
    this.playChime();
    const item = Store.studyItems().find(x => x.id === this.active.itemId);
    const name = item ? item.title : "专注计时";
    const mins = Math.round(this.active.targetMs / 60000);
    UI.toast(`时间到！已完成 ${mins} 分钟「${name}」`, 5000);
    try {
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        new Notification("LifeOS · 专注时间到", { body: `已完成 ${mins} 分钟「${name}」，可前往结束并记录。` });
      }
    } catch (e) { /* 忽略通知权限异常 */ }
    if (App.curView === "study") StudyView.render();
  },

  playChime() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        const t0 = ctx.currentTime + i * 0.14;
        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.exponentialRampToValueAtTime(0.14, t0 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.48);
      });
      setTimeout(() => ctx.close().catch(() => {}), 1500);
    } catch (e) { /* 忽略音频播放限制 */ }
  },

  syncUI() {
    const chip = document.getElementById("timerChip");
    const chipName = document.getElementById("timerChipName");
    const chipTime = document.getElementById("timerChipTime");
    const chipToggle = document.getElementById("timerChipToggle");
    const big = document.getElementById("timerBig");
    const prog = document.getElementById("timerProgFill");
    const sub = document.getElementById("timerSub");

    if (!this.active) {
      if (chip) chip.hidden = true;
      if (document.title !== DEFAULT_TITLE) document.title = DEFAULT_TITLE;
      return;
    }

    const clock = this.displayClock();
    const running = this.isRunning();
    const overtime = this.isOvertime();
    const item = Store.studyItems().find(x => x.id === this.active.itemId);
    const title = item ? item.title : "专注中";

    if (big) {
      big.textContent = clock;
      big.classList.toggle("overtime", overtime);
    }
    if (prog && this.isCountdown()) {
      prog.style.width = Math.round(this.progress() * 100) + "%";
    }
    if (sub && this.isCountdown()) {
      sub.textContent = overtime
        ? `已达成 ${Math.round(this.active.targetMs / 60000)} 分钟目标 · 额外专注中`
        : `目标 ${Math.round(this.active.targetMs / 60000)} 分钟 · 已专注 ${Math.floor(this.elapsedMs() / 60000)} 分钟`;
    }

    if (chip) {
      chip.hidden = false;
      chip.classList.toggle("running", running);
      chip.classList.toggle("paused", !running);
      chip.classList.toggle("overtime", overtime);
      if (chipName) chipName.textContent = title;
      if (chipTime) chipTime.textContent = overtime ? "时间到 " + clock : clock;
      if (chipToggle) {
        chipToggle.setAttribute("aria-label", running ? "暂停计时" : "继续计时");
        chipToggle.title = running ? "暂停" : "继续";
        chipToggle.innerHTML = running
          ? `<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/></svg>`
          : `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 5.5v13l11-6.5z"/></svg>`;
      }
    }

    document.title = `${overtime ? "时间到 " : ""}${clock} · ${title} - LifeOS`;
  },

  startTick() {
    this.stopTick();
    this.syncUI();
    this._tick = setInterval(() => {
      this.checkAlarm();
      this.syncUI();
    }, 500);
  },
  stopTick() {
    clearInterval(this._tick);
    this._tick = null;
  },

  /* 恢复：页面加载时若有持久化计时，重启 tick */
  restore() {
    this.load();
    if (this.active) {
      this.checkAlarm();
      this.startTick();
    } else {
      this.syncUI();
    }
  }
};
