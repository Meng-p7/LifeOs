/* ================= SVG 图表库（零依赖 + 交互式 Tooltip） ================= */
"use strict";

const Charts = {
  svg(w, h, content, label) {
    const ns = "http://www.w3.org/2000/svg";
    const s = document.createElementNS(ns, "svg");
    s.setAttribute("viewBox", `0 0 ${w} ${h}`);
    s.setAttribute("role", "img");
    if (label) s.setAttribute("aria-label", label);
    s.style.width = "100%";
    s.style.height = "auto";
    s.style.display = "block";
    s.innerHTML = content;
    return s;
  },

  /* 挂载浮动 Tooltip 并绑定桌面悬停 / 移动端点击交互 */
  wrapInteractive(svg, w, h, getInfo, onSelect) {
    const wrap = UI.h("div", { class: "chart-wrap chart-interactive" });
    const tip = UI.h("div", { class: "chart-tip", hidden: true },
      UI.h("span", { class: "chart-tip-k" }),
      UI.h("b", { class: "chart-tip-v" })
    );
    wrap.append(svg, tip);

    let lockedIdx = -1;
    const show = (idx) => {
      const info = getInfo(idx);
      if (!info) return hide();
      tip.querySelector(".chart-tip-k").textContent = info.k;
      tip.querySelector(".chart-tip-v").textContent = info.v;
      tip.hidden = false;
      const pctX = Math.min(88, Math.max(12, (info.x / w) * 100));
      const pctY = Math.max(8, (info.y / h) * 100);
      tip.style.left = pctX + "%";
      tip.style.top = pctY + "%";
      tip.classList.toggle("below", pctY < 26);
      if (onSelect) onSelect(idx, info);
    };
    const hide = () => {
      tip.hidden = true;
      if (onSelect) onSelect(-1, null);
    };

    const pickIdx = (clientX) => {
      const rect = svg.getBoundingClientRect();
      if (!rect.width) return -1;
      const svgX = ((clientX - rect.left) / rect.width) * w;
      return getInfo("nearest", svgX);
    };

    svg.addEventListener("pointermove", e => {
      if (e.pointerType === "touch") return;
      const hit = e.target.closest("[data-idx]");
      const idx = hit ? parseInt(hit.dataset.idx, 10) : pickIdx(e.clientX);
      if (idx >= 0) show(idx);
    });
    svg.addEventListener("pointerleave", e => {
      if (e.pointerType === "touch") return;
      if (lockedIdx < 0) hide();
    });
    svg.addEventListener("click", e => {
      e.stopPropagation();
      const hit = e.target.closest("[data-idx]");
      const idx = hit ? parseInt(hit.dataset.idx, 10) : pickIdx(e.clientX);
      if (idx < 0) return;
      if (lockedIdx === idx && !tip.hidden) {
        lockedIdx = -1;
        hide();
      } else {
        lockedIdx = idx;
        show(idx);
      }
    });
    document.addEventListener("click", e => {
      if (lockedIdx >= 0 && !wrap.contains(e.target)) {
        lockedIdx = -1;
        hide();
      }
    });
    return wrap;
  },

  /* ---------- 折线图（体重/学习趋势） ---------- */
  line({ points, w = 620, h = 190, unit = "", color = "var(--blue)", label }) {
    // points: [{label, value, tip}]
    if (!points || points.length < 2) return null;
    const PL = 42, PR = 16, PT = 18, PB = 28;
    const vals = points.map(p => p.value);
    let min = Math.min(...vals), max = Math.max(...vals);
    if (max - min < 0.001) { max = min + 0.5; min -= 0.5; }
    else { const pad = (max - min) * 0.16; max += pad; min -= pad; }
    const mid = (min + max) / 2;
    const x = i => PL + (w - PL - PR) * (i / (points.length - 1));
    const y = v => PT + (h - PT - PB) * (1 - (v - min) / (max - min));
    const pts = points.map((p, i) => [x(i), y(p.value)]);
    const path = "M" + pts.map(p => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" L");
    const area = path + ` L${x(points.length - 1).toFixed(1)},${h - PB} L${x(0).toFixed(1)},${h - PB} Z`;
    const gid = "lg-" + Math.random().toString(36).slice(2, 8);
    const dots = pts.map((p, i) =>
      `<circle class="chart-dot" data-dot="${i}" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${i === pts.length - 1 ? 4.8 : 3.4}" fill="${i === pts.length - 1 ? color : "var(--surface-solid)"}" stroke="${color}" stroke-width="2.4"/>` +
      `<circle class="chart-hit" data-idx="${i}" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="15" fill="transparent" style="cursor:pointer"/>`
    ).join("");
    const midY = y(mid).toFixed(1);
    const content = `
      <defs>
        <linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="${color}" stop-opacity=".24"/>
          <stop offset="1" stop-color="${color}" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <line x1="${PL}" y1="${PT}" x2="${w - PR}" y2="${PT}" stroke="var(--line)" stroke-dasharray="3 4" stroke-width="1"/>
      <line x1="${PL}" y1="${midY}" x2="${w - PR}" y2="${midY}" stroke="var(--line)" stroke-dasharray="3 4" stroke-width="1"/>
      <line x1="${PL}" y1="${h - PB}" x2="${w - PR}" y2="${h - PB}" stroke="var(--line)" stroke-width="1.5"/>
      <line x1="${PL}" y1="${PT}" x2="${PL}" y2="${h - PB}" stroke="var(--line)" stroke-width="1.5"/>
      <text class="chart-axis" x="${PL - 6}" y="${PT + 4}" text-anchor="end">${max.toFixed(1)}</text>
      <text class="chart-axis" x="${PL - 6}" y="${+midY + 3}" text-anchor="end">${mid.toFixed(1)}</text>
      <text class="chart-axis" x="${PL - 6}" y="${h - PB + 4}" text-anchor="end">${min.toFixed(1)}</text>
      <path d="${area}" fill="url(#${gid})" class="chart-area"/>
      <path d="${path}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="chart-line"/>
      <line class="chart-guide" x1="0" y1="${PT}" x2="0" y2="${h - PB}" stroke="${color}" stroke-width="1.5" stroke-dasharray="3 3" opacity="0"/>
      <circle class="chart-halo" cx="0" cy="0" r="8" fill="${color}" opacity="0"/>
      ${dots}
      <text class="chart-axis" x="${PL}" y="${h - 7}">${esc(points[0].label)}</text>
      <text class="chart-axis" x="${w - PR}" y="${h - 7}" text-anchor="end">${esc(points[points.length - 1].label)}</text>`;
    const svg = this.svg(w, h, content, label);
    const guide = svg.querySelector(".chart-guide");
    const halo = svg.querySelector(".chart-halo");

    return this.wrapInteractive(svg, w, h, (idx, arg) => {
      if (idx === "nearest") {
        let best = 0, bestD = Infinity;
        pts.forEach((p, i) => {
          const d = Math.abs(p[0] - arg);
          if (d < bestD) { bestD = d; best = i; }
        });
        return best;
      }
      if (idx < 0 || idx >= points.length) return null;
      return {
        k: points[idx].tip || points[idx].label,
        v: `${points[idx].value}${unit}`,
        x: pts[idx][0],
        y: pts[idx][1]
      };
    }, (idx, info) => {
      if (idx < 0 || !info) {
        guide.setAttribute("opacity", "0");
        halo.setAttribute("opacity", "0");
      } else {
        guide.setAttribute("x1", info.x.toFixed(1));
        guide.setAttribute("x2", info.x.toFixed(1));
        guide.setAttribute("opacity", "0.55");
        halo.setAttribute("cx", info.x.toFixed(1));
        halo.setAttribute("cy", info.y.toFixed(1));
        halo.setAttribute("opacity", "0.18");
      }
    });
  },

  /* ---------- 柱状图（每日学习时长/任务完成） ---------- */
  bars({ items, w = 620, h = 195, unit = "", label, highlightLast = true }) {
    // items: [{label, value, tip}]
    if (!items || !items.length) return null;
    const PL = 10, PR = 10, PT = 20, PB = 28;
    const max = Math.max(1, ...items.map(i => i.value));
    const bw = (w - PL - PR) / items.length;
    const midY = (PT + (h - PT - PB) * 0.5).toFixed(1);
    const coords = [];
    const bars = items.map((it, i) => {
      const bh = Math.max(3, (h - PT - PB) * (it.value / max));
      const x = PL + i * bw + bw * 0.18;
      const y = h - PB - bh;
      const cx = x + bw * 0.32;
      coords.push({ x: cx, y });
      const isToday = highlightLast && i === items.length - 1;
      const zero = it.value === 0;
      const showLabel = items.length <= 10 || i % 2 === 0 || i === items.length - 1;
      return `<g>
        <rect class="bar${isToday ? " today" : ""}${zero ? " zero" : ""}" data-bar="${i}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(bw * 0.64).toFixed(1)}" height="${bh.toFixed(1)}" rx="6"/>
        ${showLabel ? `<text class="chart-axis" x="${cx.toFixed(1)}" y="${h - 8}" text-anchor="middle">${esc(it.label)}</text>` : ""}
        <rect class="chart-hit" data-idx="${i}" x="${(PL + i * bw).toFixed(1)}" y="${PT}" width="${bw.toFixed(1)}" height="${(h - PT - PB).toFixed(1)}" fill="transparent" style="cursor:pointer"/>
      </g>`;
    }).join("");
    const grid = `
      <line x1="${PL}" y1="${PT}" x2="${w - PR}" y2="${PT}" stroke="var(--line)" stroke-dasharray="3 4" stroke-width="1"/>
      <line x1="${PL}" y1="${midY}" x2="${w - PR}" y2="${midY}" stroke="var(--line)" stroke-dasharray="3 4" stroke-width="1"/>
      <line x1="${PL}" y1="${h - PB}" x2="${w - PR}" y2="${h - PB}" stroke="var(--line)" stroke-width="1.2"/>`;
    const svg = this.svg(w, h, grid + bars, label);
    const barEls = Array.from(svg.querySelectorAll("[data-bar]"));

    return this.wrapInteractive(svg, w, h, (idx, arg) => {
      if (idx === "nearest") {
        const i = Math.floor((arg - PL) / bw);
        return Math.min(items.length - 1, Math.max(0, i));
      }
      if (idx < 0 || idx >= items.length) return null;
      const it = items[idx];
      const valTxt = (unit.trim() === "分钟" && it.value >= 60) ? fmtMin(it.value) : `${it.value}${unit}`;
      return {
        k: it.tip || it.label,
        v: valTxt,
        x: coords[idx].x,
        y: coords[idx].y
      };
    }, (idx) => {
      barEls.forEach((b, i) => b.classList.toggle("is-active", i === idx));
    });
  },

  /* ---------- 横向条形（科目分布） ---------- */
  hbars({ items, label }) {
    if (!items || !items.length) return null;
    const rows = items.map(it => {
      const pct = it.total ? Math.round(it.done / it.total * 100) : 0;
      return `<div class="hbar-row" ${it.onClick ? 'data-click="1"' : ""}>
        <span class="hbar-name">${esc(it.name)}</span>
        <span class="hbar-track"><span class="hbar-fill" style="width:${pct}%"></span></span>
        <span class="hbar-n">${it.done}/${it.total}</span>
      </div>`;
    }).join("");
    const div = UI.h("div", { class: "hbars", role: "img", "aria-label": label || "科目分布" });
    div.innerHTML = rows;
    if (items.some(i => i.onClick)) {
      div.querySelectorAll(".hbar-row").forEach((row, i) => {
        if (items[i].onClick) row.addEventListener("click", items[i].onClick);
      });
    }
    return div;
  },

  /* ---------- 进度环 ---------- */
  ring(pct, { size = 120, stroke = 11, color = "var(--blue)", label }) {
    const r = (size - stroke) / 2;
    const c = 2 * Math.PI * r;
    const off = c * (1 - Math.min(100, Math.max(0, pct)) / 100);
    const content = `
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--line)" stroke-width="${stroke}"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}"
        stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${c.toFixed(1)}"
        transform="rotate(-90 ${size / 2} ${size / 2})" class="chart-ring">
        <animate attributeName="stroke-dashoffset" from="${c.toFixed(1)}" to="${off.toFixed(1)}" dur="0.9s" fill="freeze"/>
      </circle>
      <text x="50%" y="47%" text-anchor="middle" dominant-baseline="middle" class="chart-ring-text">${pct}%</text>
      ${label ? `<text x="50%" y="63%" text-anchor="middle" dominant-baseline="middle" class="chart-ring-sub">${esc(label)}</text>` : ""}`;
    const el = this.svg(size, size, content, `完成率 ${pct}%`);
    el.style.width = size + "px";
    return el;
  },

  /* ---------- 环形图（当日学习时长占比） ---------- */
  donut({ segments, size = 190, thickness = 26, centerText = "", centerSub = "", label }) {
    const total = segments.reduce((a, s) => a + (s.value || 0), 0);
    if (!total) return null;
    const r = (size - thickness) / 2, c = 2 * Math.PI * r, cx = size / 2, cy = size / 2;
    let acc = 0;
    const arcs = segments.map(s => {
      const frac = (s.value || 0) / total;
      const dash = Math.max(0, frac * c - 2.5);
      const rot = -90 + acc * 360;
      acc += frac;
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${s.color}" stroke-width="${thickness}"
        stroke-dasharray="${dash.toFixed(2)} ${(c-dash).toFixed(2)}" transform="rotate(${rot.toFixed(2)} ${cx} ${cy})"
        style="transition:stroke-dasharray .6s ease"><title>${esc(s.name)}：${s.value} 分钟（${Math.round(frac*100)}%）</title></circle>`;
    }).join("");
    const content = `
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--bg-2)" stroke-width="${thickness}"/>
      ${arcs}
      ${centerText ? `<text x="50%" y="46%" text-anchor="middle" dominant-baseline="middle" class="chart-ring-text">${esc(centerText)}</text>` : ""}
      ${centerSub ? `<text x="50%" y="64%" text-anchor="middle" dominant-baseline="middle" class="chart-ring-sub">${esc(centerSub)}</text>` : ""}`;
    const el = this.svg(size, size, content, label || "当日学习时长占比");
    el.style.width = size + "px";
    el.style.maxWidth = "100%";
    return el;
  },

  /* ---------- 热力图 ---------- */
  heatmap({ weeks = 8, getState, getTitle }) {
    const t = today(), dow = (t.getDay() + 6) % 7;
    const mon = new Date(t); mon.setDate(t.getDate() - dow - 7 * (weeks - 1));
    const cells = [];
    for (let wk = 0; wk < weeks; wk++) for (let i = 0; i < 7; i++) {
      const d = new Date(mon); d.setDate(d.getDate() + wk * 7 + i);
      const ds = dstr(d);
      const st = getState(ds);
      const cls = ["heat-cell"];
      if (st === "full") cls.push("full");
      else if (st === "part") cls.push("part");
      else if (st === "plan") cls.push("plan");
      if (ds === todayStr()) cls.push("now");
      cells.push(UI.h("div", { class: cls.join(" "), title: getTitle(ds), role: "img", "aria-label": getTitle(ds) }));
    }
    return UI.h("div", { class: "heat" }, cells);
  }
};
