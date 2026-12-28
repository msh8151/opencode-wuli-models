/* 物理模型教练 · 交互式演示（10 个 Canvas 动画）
   每个演示：{ title, modelId, desc, task, controls, init(p), step(st,p,dt), draw(ctx,W,H,st,p), readouts(st,p) }
   step 收到的 dt 已乘播放速度；演示内部按需放大时间尺度（如电场偏转）。 */
(function () {
  "use strict";

  const W = (window.WULI = window.WULI || {});
  if (!W.sims) W.sims = {};
  const sims = W.sims;
  const registry = {};
  const ORDER = [];
  const G = 10;

  sims.register = function (key, def) {
    registry[key] = def;
    ORDER.push(key);
  };

  // ---------- 调色板与绘图工具 ----------
  const C = {
    ink: "#18213a",
    muted: "#64708c",
    line: "#cbd5e8",
    grid: "#e7edf7",
    blue: "#2557d6",
    teal: "#0e9384",
    amber: "#d97706",
    red: "#dc2626",
    green: "#15803d",
    purple: "#7c3aed",
    bg: "#fbfcff",
  };
  const esc = (s) => W.esc(s);
  const fmt = (v, d) => (Number.isFinite(v) ? v.toFixed(d === undefined ? 2 : d) : "—");
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function clear(ctx, Wd, H) {
    ctx.clearRect(0, 0, Wd, H);
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, Wd, H);
  }
  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function box(ctx, x, y, w, h, r, fill, stroke, lw) {
    rr(ctx, x, y, w, h, r);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw || 1.5;
      ctx.stroke();
    }
  }
  function font(ctx, size, bold, italic) {
    ctx.font = (italic ? "italic " : "") + (bold ? "700 " : "") + size + 'px "Segoe UI","PingFang SC","Microsoft YaHei",sans-serif';
  }
  function text(ctx, str, x, y, o) {
    o = o || {};
    font(ctx, o.size || 13, o.bold, o.italic);
    ctx.fillStyle = o.color || C.ink;
    ctx.textAlign = o.align || "left";
    ctx.textBaseline = o.baseline || "middle";
    ctx.fillText(str, x, y);
  }
  function pill(ctx, str, x, y, o) {
    o = o || {};
    const size = o.size || 12;
    font(ctx, size, true);
    const tw = ctx.measureText(str).width;
    const w = tw + 16;
    const h = size + 10;
    let left = x;
    if (o.align === "center") left = x - w / 2;
    else if (o.align === "right") left = x - w;
    box(ctx, left, y - h / 2, w, h, 8, o.bg || "#ffffff", o.border || C.line, 1);
    text(ctx, str, left + 8, y + 0.5, { size, color: o.fg || C.ink, bold: true });
    return w;
  }
  function arrow(ctx, x1, y1, x2, y2, color, lw, head) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1.5) return;
    const ux = dx / len;
    const uy = dy / len;
    const h = Math.min(head || 9, len * 0.6);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lw || 2.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2 - ux * h * 0.75, y2 - uy * h * 0.75);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - ux * h - uy * h * 0.5, y2 - uy * h + ux * h * 0.5);
    ctx.lineTo(x2 - ux * h + uy * h * 0.5, y2 - uy * h - ux * h * 0.5);
    ctx.closePath();
    ctx.fill();
  }
  function dot(ctx, x, y, r, fill, stroke) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  function dash(ctx, x1, y1, x2, y2, color, lw, pattern) {
    ctx.save();
    ctx.setLineDash(pattern || [5, 5]);
    ctx.strokeStyle = color || C.line;
    ctx.lineWidth = lw || 1.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }
  function hatch(ctx, x1, x2, y, color) {
    ctx.save();
    ctx.strokeStyle = color || "#b9c5da";
    ctx.lineWidth = 1.5;
    for (let x = x1; x < x2; x += 14) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 9, y + 10);
      ctx.stroke();
    }
    ctx.restore();
  }
  // 顶部提示条
  function topInfo(ctx, items) {
    let x = 14;
    for (const it of items) {
      x += pill(ctx, it.t, x, 24, it) + 8;
    }
  }

  // =====================================================================
  // 1. 斜面
  // =====================================================================
  const SLOPE_L = 5;
  sims.register("incline", {
    title: "斜面下滑：μ 与 tanθ 的较量",
    modelId: "incline",
    desc: "5 m 长的固定斜面上，物块从顶端由静止释放。若 μ ≥ tanθ，静摩擦力足以让物块静止；否则物块以 a = g(sinθ − μcosθ) 匀加速下滑。",
    task: "把 μ 从 0 慢慢拖到 0.9：a 怎么变？令 θ = 37°（tan37° ≈ 0.75），把 μ 调到 0.75 以上，物块还会动吗？",
    controls: [
      { key: "theta", label: "斜面倾角 θ", min: 15, max: 45, step: 1, value: 37, unit: "°" },
      { key: "mu", label: "动摩擦因数 μ", min: 0, max: 0.9, step: 0.05, value: 0.3 },
    ],
    init(p) {
      const rest = Math.tan((p.theta * Math.PI) / 180) <= p.mu + 1e-12;
      return { s: 0, v: 0, t: 0, rest, done: false };
    },
    step(st, p, dt) {
      if (st.rest || st.done) return;
      const th = (p.theta * Math.PI) / 180;
      const a = G * (Math.sin(th) - p.mu * Math.cos(th));
      st.v += a * dt;
      st.s += st.v * dt;
      st.t += dt;
      if (st.s >= SLOPE_L) {
        st.s = SLOPE_L;
        st.v = 0;
        st.done = true;
      }
    },
    draw(ctx, Wd, H, st, p) {
      clear(ctx, Wd, H);
      const th = (p.theta * Math.PI) / 180;
      const sin = Math.sin(th);
      const cos = Math.cos(th);
      const yG = H - 56;
      const xL = Wd * 0.12;
      const yTopLimit = 46;
      const Lpx = Math.min((Wd * 0.76 - xL) / cos, (yG - yTopLimit) / sin);
      const B = { x: xL, y: yG };
      const T = { x: xL + Lpx * cos, y: yG - Lpx * sin };
      const R = { x: T.x, y: yG };
      // 地面与斜面
      ctx.strokeStyle = "#9fb0cc";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(xL - 30, yG);
      ctx.lineTo(Wd - 16, yG);
      ctx.stroke();
      hatch(ctx, xL - 12, Wd - 20, yG, "#c5d0e3");
      ctx.beginPath();
      ctx.moveTo(B.x, B.y);
      ctx.lineTo(T.x, T.y);
      ctx.lineTo(R.x, R.y);
      ctx.closePath();
      ctx.fillStyle = "#e9effb";
      ctx.fill();
      ctx.strokeStyle = "#8fa6cc";
      ctx.lineWidth = 2;
      ctx.stroke();
      // 倾角弧
      ctx.beginPath();
      ctx.arc(B.x, B.y, 42, -th, 0);
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      text(ctx, "θ=" + p.theta + "°", B.x + 50, B.y - 13, { size: 13, bold: true });
      // 物块
      const f = clamp(st.s / SLOPE_L, 0, 1);
      const S = { x: T.x + (B.x - T.x) * f, y: T.y + (B.y - T.y) * f };
      const half = 21;
      const cx = S.x - sin * half;
      const cy = S.y - cos * half;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-th);
      box(ctx, -half, -half, half * 2, half * 2, 7, "#ffd166", "#b7791f", 2);
      ctx.restore();
      // 受力箭头
      const mg = 62;
      arrow(ctx, cx, cy, cx, cy + mg, "#334155", 2.4);
      text(ctx, "mg", cx + 6, cy + mg + 10, { size: 12, bold: true, color: "#334155" });
      const nLen = mg * cos;
      const nx = cx - sin * nLen;
      const ny = cy - cos * nLen;
      arrow(ctx, cx, cy, nx, ny, C.teal, 2.4);
      text(ctx, "N", nx - 14, ny - 6, { size: 12, bold: true, color: C.teal });
      if (!st.done) {
        // 摩擦：静止时为静摩擦（平衡重力分力），滑动时为 μN
        const fMag = st.rest ? sin : p.mu * cos;
        if (fMag > 0.015) {
          const fLen = mg * fMag;
          const fx = cx + cos * fLen;
          const fy = cy - sin * fLen;
          arrow(ctx, cx, cy, fx, fy, C.red, 2.4);
          text(ctx, st.rest ? "f静" : "f滑", fx + 6, fy - 12, { size: 12, bold: true, color: C.red });
        }
      }
      if (st.v > 0.05) {
        const vLen = clamp(18 + st.v * 11, 22, 86);
        arrow(ctx, cx, cy, cx - cos * vLen, cy + sin * vLen, C.amber, 2.6);
        text(ctx, "v=" + fmt(st.v, 1) + " m/s", cx - cos * vLen - 8, cy + sin * vLen + 15, { size: 12, bold: true, color: C.amber, align: "right" });
      }
      // 5 m 标尺
      dash(ctx, T.x + 8, T.y + 8, B.x + 8, B.y + 8, "#c3cee3", 1.2, [4, 5]);
      text(ctx, "斜面长 5 m", (T.x + B.x) / 2 + 34, (T.y + B.y) / 2 - 8, { size: 11.5, color: C.muted });
      // 顶部信息
      const status = st.rest ? "静止：μ ≥ tanθ" : st.done ? "到达底端" : "匀加速下滑";
      topInfo(ctx, [
        { t: "θ = " + p.theta + "°" },
        { t: "μ = " + fmt(p.mu, 2) },
        { t: "tanθ = " + fmt(Math.tan(th), 2) },
        { t: status, bg: st.rest ? "#fff4df" : st.done ? "#e6f6ec" : "#eaf0ff", fg: st.rest ? "#b45309" : st.done ? "#157347" : "#2557d6", border: "transparent" },
      ]);
    },
    readouts(st, p) {
      const th = (p.theta * Math.PI) / 180;
      const sin = Math.sin(th);
      const cos = Math.cos(th);
      const a = st.rest || st.done ? 0 : G * (sin - p.mu * cos);
      const N = G * cos;
      const f = st.rest ? G * sin : st.done ? 0 : p.mu * N;
      return [
        { k: "加速度 a", v: fmt(a, 2) + " m/s²", hl: true },
        { k: "速度 v", v: fmt(st.v, 2) + " m/s" },
        { k: "下滑位移 s", v: fmt(st.s, 2) + " m" },
        { k: "时间 t", v: fmt(st.t, 2) + " s" },
        { k: "支持力 N（m=1kg）", v: fmt(N, 2) + " N" },
        { k: "摩擦力 f", v: fmt(f, 2) + " N" },
        { k: "状态", v: st.rest ? "静止（静摩擦平衡）" : st.done ? "已到达底端" : "匀加速下滑" },
      ];
    },
  });

  // =====================================================================
  // 2. 平抛运动
  // =====================================================================
  sims.register("projectile", {
    title: "平抛运动：时间由高度决定",
    modelId: "projectile",
    desc: "小球从高 h 的平台边缘以水平初速度 v₀ 飞出。水平方向匀速 x = v₀t，竖直方向自由落体 y = ½gt²，飞行时间 t = √(2h/g)。",
    task: "保持 h 不变，只增大 v₀：飞行时间变了吗？落地点水平距离和落地速度怎么变？再固定 v₀ 只改变 h 试一试。",
    controls: [
      { key: "v0", label: "水平初速度 v₀", min: 1, max: 15, step: 0.5, value: 6, unit: " m/s" },
      { key: "h", label: "平台高度 h", min: 1, max: 20, step: 0.5, value: 5, unit: " m" },
    ],
    init(p) {
      return { t: 0, trail: [], landed: false, endT: 0, T: Math.sqrt((2 * p.h) / G), X: p.v0 * Math.sqrt((2 * p.h) / G) };
    },
    step(st, p, dt) {
      const T = Math.sqrt((2 * p.h) / G);
      if (st.landed) {
        st.endT += dt;
        if (st.endT > 1.3) Object.assign(st, this.init(p));
        return;
      }
      st.t = Math.min(T, st.t + dt);
      const x = p.v0 * st.t;
      const y = p.h - 0.5 * G * st.t * st.t;
      st.trail.push([x, Math.max(0, y)]);
      if (st.trail.length > 520) st.trail.shift();
      if (st.t >= T - 1e-9) {
        st.t = T;
        st.landed = true;
      }
    },
    draw(ctx, Wd, H, st, p) {
      clear(ctx, Wd, H);
      const T = Math.sqrt((2 * p.h) / G);
      const X = p.v0 * T;
      const yG = H - 54;
      const topY = 54;
      const left = 72;
      const right = Wd - 34;
      const s = Math.min((right - left) / Math.max(X * 1.1, 1.5), (yG - topY) / (p.h * 1.1));
      const x0 = left;
      const y0 = yG;
      const sx = (x) => x0 + x * s;
      const sy = (y) => y0 - y * s;
      // 地面 + 平台
      ctx.strokeStyle = "#9fb0cc";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(left - 40, yG);
      ctx.lineTo(Wd - 14, yG);
      ctx.stroke();
      hatch(ctx, left - 20, Wd - 16, yG, "#c5d0e3");
      const startY = sy(p.h);
      box(ctx, x0 - 34, startY, 42, 10, 3, "#8fa6cc", null);
      box(ctx, x0 - 28, startY + 10, 7, yG - startY - 10, 1, "#b7c5dd", null);
      box(ctx, x0 - 4, startY + 10, 7, yG - startY - 10, 1, "#c7d3e7", null);
      // 完整轨迹（预测虚线）
      ctx.save();
      ctx.setLineDash([4, 6]);
      ctx.strokeStyle = "#b9cdf3";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i <= 60; i++) {
        const tt = (T * i) / 60;
        const px = sx(p.v0 * tt);
        const py = sy(p.h - 0.5 * G * tt * tt);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
      // 已走过的轨迹
      ctx.strokeStyle = C.blue;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      st.trail.forEach((pt, i) => {
        const px = sx(pt[0]);
        const py = sy(pt[1]);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      // 当前小球
      const x = p.v0 * st.t;
      const y = p.h - 0.5 * G * st.t * st.t;
      const bx = sx(x);
      const by = sy(Math.max(0, y));
      // 高度与水平位移标注
      if (!st.landed) {
        dash(ctx, bx, by, bx, yG, "#b7c5dd", 1.3, [3, 4]);
        text(ctx, "y=" + fmt(y, 2) + " m", bx + 8, (by + yG) / 2, { size: 12, color: C.muted });
      }
      dash(ctx, x0, yG + 18, bx, yG + 18, "#b7c5dd", 1.3, [3, 4]);
      text(ctx, "x=" + fmt(x, 2) + " m", (x0 + bx) / 2, yG + 33, { size: 12, color: C.muted, align: "center" });
      // 速度矢量
      const vx = p.v0;
      const vy = G * st.t;
      const k = 6.2;
      const v = Math.hypot(vx, vy);
      arrow(ctx, bx, by, bx + vx * k, by, C.teal, 2.2, 8);
      if (vy > 0.05) arrow(ctx, bx, by, bx, by + vy * k, C.amber, 2.2, 8);
      arrow(ctx, bx, by, bx + vx * k, by + vy * k, C.purple, 2.6, 9);
      pill(ctx, "v = " + fmt(v, 2) + " m/s", bx + vx * k + 12, by + vy * k, { size: 11.5, bg: "#f3efff", fg: C.purple, border: "transparent" });
      dot(ctx, bx, by, 9, "#ffd166", "#b7791f");
      // 顶部信息
      topInfo(ctx, [
        { t: "v₀ = " + fmt(p.v0, 1) + " m/s" },
        { t: "h = " + fmt(p.h, 1) + " m" },
        { t: "t = " + fmt(st.t, 2) + " s" },
        { t: "T = √(2h/g) = " + fmt(T, 2) + " s", bg: "#eaf0ff", fg: C.blue, border: "transparent" },
      ]);
      text(ctx, "水平：匀速 x = v₀t", 16, H - 20, { size: 12.5, color: C.teal, bold: true });
      text(ctx, "竖直：自由落体 y = ½gt²", Wd - 16, H - 20, { size: 12.5, color: C.amber, bold: true, align: "right" });
    },
    readouts(st, p) {
      const t = st.t;
      const x = p.v0 * t;
      const y = Math.max(0, p.h - 0.5 * G * t * t);
      const vx = p.v0;
      const vy = G * t;
      const v = Math.hypot(vx, vy);
      const T = Math.sqrt((2 * p.h) / G);
      return [
        { k: "时间 t", v: fmt(t, 2) + " s", hl: true },
        { k: "水平位移 x", v: fmt(x, 2) + " m" },
        { k: "离地高度 y", v: fmt(y, 2) + " m" },
        { k: "水平速度 vx", v: fmt(vx, 2) + " m/s" },
        { k: "竖直速度 vy", v: fmt(vy, 2) + " m/s" },
        { k: "合速度 v", v: fmt(v, 2) + " m/s" },
        { k: "速度偏角 θ", v: fmt((Math.atan2(vy, vx) * 180) / Math.PI, 1) + "°" },
        { k: "总飞行时间 T", v: fmt(T, 2) + " s（只看 h）", hl: true },
      ];
    },
  });

  // =====================================================================
  // 3. 水平转盘
  // =====================================================================
  const DISK_R = 1.0; // 转盘半径 1 m
  sims.register("turntable", {
    title: "水平转盘：静摩擦力够不够？",
    modelId: "horizontal-circle",
    desc: "物块放在水平转盘上距转轴 r 处，随盘一起转动时静摩擦力提供向心力 f = mω²r。当 mω²r 超过最大静摩擦力 μmg（ω > √(μg/r)）时物块开始滑动。",
    task: "固定 r 和 μ，慢慢增大 ω：物块在什么时刻开始滑动？与理论临界值 √(μg/r) 对一对。再改变 μ 或 r，看临界角速度怎么变。",
    controls: [
      { key: "omega", label: "转盘角速度 ω", min: 0.2, max: 5, step: 0.1, value: 2, unit: " rad/s" },
      { key: "mu", label: "动摩擦因数 μ", min: 0.05, max: 0.8, step: 0.05, value: 0.3 },
      { key: "r", label: "物块到转轴距离 r", min: 0.2, max: 0.8, step: 0.05, value: 0.5, unit: " m" },
    ],
    init(p) {
      return { mode: "stick", phi: 0, x: p.r, y: 0, vx: 0, vy: 0, t: 0, offT: 0 };
    },
    step(st, p, dt) {
      const m = 1;
      const Rpx = DISK_R;
      if (st.mode === "stick") {
        st.phi += p.omega * dt;
        st.x = p.r * Math.cos(st.phi);
        st.y = p.r * Math.sin(st.phi);
        st.t += dt;
        if (p.omega * p.omega * p.r > p.mu * G + 1e-9) {
          st.mode = "slip";
          st.vx = -p.omega * p.r * Math.sin(st.phi);
          st.vy = p.omega * p.r * Math.cos(st.phi);
        }
      } else if (st.mode === "slip") {
        st.phi += p.omega * dt;
        // 盘面接触点速度 v_盘 = ω × r
        const vdx = -p.omega * st.y;
        const vdy = p.omega * st.x;
        let rx = st.vx - vdx;
        let ry = st.vy - vdy;
        const rm = Math.hypot(rx, ry);
        if (rm > 1e-5) {
          st.vx += (-p.mu * G * rx / rm) * dt;
          st.vy += (-p.mu * G * ry / rm) * dt;
        }
        st.x += st.vx * dt;
        st.y += st.vy * dt;
        st.t += dt;
        if (Math.hypot(st.x, st.y) >= Rpx) {
          st.mode = "off";
          st.offT = 0;
        }
      } else {
        st.phi += p.omega * dt;
        st.x += st.vx * dt;
        st.y += st.vy * dt;
        st.offT += dt;
        st.t += dt;
        if (st.offT > 1.3) Object.assign(st, this.init(p));
      }
    },
    draw(ctx, Wd, H, st, p) {
      clear(ctx, Wd, H);
      const Rpx = Math.min(H * 0.34, Wd * 0.23);
      const cx = Wd * 0.52;
      const cy = H * 0.52;
      // 桌面阴影与转盘
      dot(ctx, cx, cy + 6, Rpx + 9, "rgba(37,87,214,0.07)");
      dot(ctx, cx, cy, Rpx, p.omega * p.omega * p.r > p.mu * G ? "#fff3e6" : "#e8f1ff", "#94b4e8");
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, Rpx - 8, 0, Math.PI * 2);
      ctx.strokeStyle = "#c9d8f2";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // 盘面纹理线（随盘转动）
      for (let i = 0; i < 6; i++) {
        const a = st.phi + (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 16, cy - Math.sin(a) * 16);
        ctx.lineTo(cx + Math.cos(a) * (Rpx - 12), cy - Math.sin(a) * (Rpx - 12));
        ctx.strokeStyle = "#d4e0f5";
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      ctx.restore();
      // 转轴
      dot(ctx, cx, cy, 5, "#6d7f9e");
      text(ctx, "转轴", cx + 9, cy + 12, { size: 11.5, color: C.muted });
      // 半径虚线（随盘转）
      const ex = cx + Math.cos(st.phi) * Rpx * p.r;
      const ey = cy - Math.sin(st.phi) * Rpx * p.r;
      dash(ctx, cx, cy, ex, ey, "#93a9cf", 1.3, [4, 5]);
      text(ctx, "r = " + fmt(p.r, 2) + " m", (cx + ex) / 2 + 6, (cy + ey) / 2 - 10, { size: 11.5, color: C.muted });
      // ω 方向弧箭头
      ctx.save();
      ctx.strokeStyle = C.teal;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 34, -0.2, -1.6, true);
      ctx.stroke();
      ctx.restore();
      arrow(ctx, cx - 12, cy - 33, cx - 20, cy - 31, C.teal, 2, 7);
      text(ctx, "ω", cx + 34, cy - 26, { size: 13, bold: true, color: C.teal, italic: true });
      // 物块
      const bx = cx + st.x * Rpx;
      const by = cy - st.y * Rpx;
      const fill = st.mode === "stick" ? "#3fb8a8" : st.mode === "slip" ? "#f97316" : "#9ca3af";
      ctx.save();
      ctx.translate(bx, by);
      if (st.mode === "stick") ctx.rotate(st.phi);
      box(ctx, -14, -14, 28, 28, 7, fill, "#ffffff", 2);
      ctx.restore();
      // 速度与摩擦力箭头
      if (st.mode === "stick") {
        // 速度沿切线方向
        const sp = p.omega * p.r;
        const spx = sp * Rpx * 0.12;
        arrow(ctx, bx, by, bx + (-Math.sin(st.phi)) * Math.max(16, spx), by - Math.cos(st.phi) * Math.max(16, spx), C.amber, 2.4, 8);
        // 静摩擦力指向圆心
        const fNeed = p.omega * p.omega * p.r;
        const fMax = p.mu * G;
        const len = 18 + 44 * clamp(fNeed / fMax, 0, 1);
        const d = Math.hypot(cx - bx, cy - by) || 1;
        arrow(ctx, bx, by, bx + ((cx - bx) / d) * len, by + ((cy - by) / d) * len, C.red, 2.6, 9);
        text(ctx, "f静", bx + ((cx - bx) / d) * (len + 14), by + ((cy - by) / d) * (len + 14) + 8, { size: 11.5, bold: true, color: C.red, align: "center" });
      } else {
        // 速度箭头
        const vm = Math.hypot(st.vx, st.vy);
        if (vm > 0.05) arrow(ctx, bx, by, bx + (st.vx / vm) * 46, by - (st.vy / vm) * 46, C.amber, 2.6, 9);
        if (st.mode === "slip") {
          const vdx = -p.omega * st.y;
          const vdy = p.omega * st.x;
          let rx = st.vx - vdx;
          let ry = st.vy - vdy;
          const rm = Math.hypot(rx, ry) || 1;
          arrow(ctx, bx, by, bx - (rx / rm) * 42, by + (ry / rm) * 42, C.red, 2.6, 9);
          text(ctx, "f滑", bx - (rx / rm) * 54, by + (ry / rm) * 54 + 6, { size: 11.5, bold: true, color: C.red, align: "center" });
        }
      }
      // 图例
      text(ctx, "箭头：", Wd - 150, H - 62, { size: 11.5, color: C.muted });
      arrow(ctx, Wd - 108, H - 62, Wd - 88, H - 62, C.amber, 2.4, 7);
      text(ctx, "速度 v", Wd - 82, H - 62, { size: 11.5, color: C.muted });
      arrow(ctx, Wd - 108, H - 40, Wd - 88, H - 40, C.red, 2.4, 7);
      text(ctx, "摩擦力 f", Wd - 82, H - 40, { size: 11.5, color: C.muted });
      // 顶部
      const wc = Math.sqrt((p.mu * G) / p.r);
      const safe = p.omega <= wc + 1e-9;
      topInfo(ctx, [
        { t: "ω = " + fmt(p.omega, 1) + " rad/s" },
        { t: "临界 ω_c = √(μg/r) = " + fmt(wc, 2) + " rad/s", bg: "#eaf0ff", fg: C.blue, border: "transparent" },
        { t: st.mode === "stick" ? "随盘转动" : st.mode === "slip" ? "静摩擦不够，正在滑动！" : "从边缘滑出", bg: safe ? "#e6f6ec" : "#fdecec", fg: safe ? "#157347" : C.red, border: "transparent" },
      ]);
    },
    readouts(st, p) {
      const m = 1;
      const wc = Math.sqrt((p.mu * G) / p.r);
      const fNeed = m * p.omega * p.omega * p.r;
      const fMax = p.mu * m * G;
      return [
        { k: "临界角速度 ω_c", v: fmt(wc, 2) + " rad/s", hl: true },
        { k: "若随盘转所需向心力", v: fmt(fNeed, 2) + " N" },
        { k: "最大静摩擦力 μmg", v: fmt(fMax, 2) + " N" },
        { k: "向心加速度 ω²r", v: fmt(p.omega * p.omega * p.r, 2) + " m/s²" },
        { k: "角速度 ω", v: fmt(p.omega, 1) + " rad/s" },
        { k: "状态", v: st.mode === "stick" ? "随盘转动（静摩擦）" : st.mode === "slip" ? "滑动中" : "滑出转盘" },
      ];
    },
  });

  // =====================================================================
  // 4. 竖直圆周（轻绳 / 轻杆）
  // =====================================================================
  const VC_R = 1.0;
  sims.register("vertical-circle", {
    title: "竖直圆周：轻绳与轻杆的临界条件",
    modelId: "vertical-circle",
    desc: "小球在竖直平面内做半径 R = 1 m 的圆周运动（m = 1 kg，g = 10 m/s²，忽略阻力）。轻绳只能拉不能推，最高点必须满足 mg ≤ mv₀²/R；轻杆既能拉也能压，最高点 v₀ = 0 只是不稳定平衡。",
    task: "切到「轻绳」，把 v₀ 从 0 拖到 5：v₀ 小于 √(gR) ≈ 3.16 m/s 时小球会怎样？再切到「轻杆」把 v₀ 拖到 0，还能转上去吗？",
    controls: [
      {
        key: "support",
        label: "约束方式：轻绳 / 轻杆",
        type: "choice",
        value: "rope",
        choices: [
          { value: "rope", label: "轻绳（只能拉）" },
          { value: "rod", label: "轻杆（可拉可压）" },
        ],
      },
      { key: "vtop", label: "最高点初速度 v₀", min: 0, max: 9, step: 0.2, value: 5, unit: " m/s" },
    ],
    init(p) {
      const v0raw = Math.max(0, p.vtop);
      const isRod = p.support === "rod";
      const vc = Math.sqrt(G * VC_R);
      const ok = isRod ? true : v0raw >= vc - 1e-9;
      const v0eff = isRod ? Math.max(v0raw, 0.06) : v0raw;
      return { theta: 0, v: v0eff, v0raw, v0eff, ok, isRod, vc, fall: !ok, px: 0, py: VC_R, pvx: v0raw, pvy: 0, t: 0, trail: [], resetWait: 0, loops: 0 };
    },
    step(st, p, dt) {
      if (st.fall) {
        if (st.resetWait > 0) {
          st.resetWait -= dt;
          if (st.resetWait <= 0) Object.assign(st, this.init(p, st._W, st._H));
          return;
        }
        st.t += dt;
        st.pvy -= G * dt;
        st.px += st.pvx * dt;
        st.py += st.pvy * dt;
        st.trail.push([st.px, st.py]);
        if (st.trail.length > 260) st.trail.shift();
        if (st.py < -1.15) st.resetWait = 0.75;
        return;
      }
      const v = Math.sqrt(Math.max(0, st.v0eff * st.v0eff + 2 * G * VC_R * (1 - Math.cos(st.theta))));
      st.v = v;
      st.theta += (v / VC_R) * dt;
      st.t += dt;
      if (st.theta >= Math.PI * 2) {
        st.theta -= Math.PI * 2;
        st.loops += 1;
      }
    },
    draw(ctx, Wd, H, st, p) {
      clear(ctx, Wd, H);
      const cx = Wd * 0.5;
      const cy = H * 0.5 - 2;
      const Rpx = Math.min(H * 0.3, Wd * 0.18);
      // 圆周轨道 + 十字中心线
      ctx.save();
      ctx.setLineDash([5, 7]);
      ctx.strokeStyle = "#b9c8e2";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, Rpx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      dash(ctx, cx - Rpx - 26, cy, cx + Rpx + 26, cy, "#d7e1f0", 1.2, [4, 6]);
      dash(ctx, cx, cy - Rpx - 16, cx, cy + Rpx + 16, "#d7e1f0", 1.2, [4, 6]);
      dot(ctx, cx, cy, 5, "#64708c");
      text(ctx, "O", cx - 12, cy + 12, { size: 12, bold: true, color: C.muted });
      // 轨迹高亮
      if (!st.fall) {
        ctx.beginPath();
        ctx.arc(cx, cy, Rpx, -Math.PI / 2, -Math.PI / 2 + st.theta);
        ctx.strokeStyle = "rgba(14,147,132,0.5)";
        ctx.lineWidth = 5;
        ctx.lineCap = "round";
        ctx.stroke();
      } else if (st.trail.length > 1) {
        ctx.beginPath();
        st.trail.forEach((pt, i) => {
          const px = cx + pt[0] * Rpx;
          const py = cy - pt[1] * Rpx;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.strokeStyle = "rgba(220,38,38,0.45)";
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      // 小球位置
      let bx, by;
      if (st.fall) {
        bx = cx + st.px * Rpx;
        by = cy - st.py * Rpx;
      } else {
        bx = cx + Rpx * Math.sin(st.theta);
        by = cy - Rpx * Math.cos(st.theta);
        // 轻绳 / 轻杆
        ctx.strokeStyle = st.isRod ? "#64748b" : "#475569";
        ctx.lineWidth = st.isRod ? 5 : 2.2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(bx, by);
        ctx.stroke();
      }
      // 重力
      const mgLen = 46;
      arrow(ctx, bx, by, bx, by + mgLen, "#334155", 2.4, 9);
      text(ctx, "mg", bx + 7, by + mgLen + 2, { size: 12, bold: true, color: "#334155" });
      if (!st.fall) {
        // 约束力（正=指向圆心，负=背离圆心即杆的支持力）
        const F = (st.v * st.v) / VC_R - G * Math.cos(st.theta);
        const d = Math.hypot(cx - bx, cy - by) || 1;
        const ux = (cx - bx) / d;
        const uy = (cy - by) / d;
        const mag = Math.abs(F);
        if (mag > 0.25) {
          const len = 16 + 48 * clamp(mag / 40, 0, 1);
          if (F >= 0) {
            arrow(ctx, bx, by, bx + ux * len, by + uy * len, C.teal, 2.6, 9);
            text(ctx, st.isRod ? "F拉" : "T", bx + ux * (len + 12), by + uy * (len + 12) + 4, { size: 12, bold: true, color: C.teal, align: "center" });
          } else {
            arrow(ctx, bx, by, bx - ux * len, by - uy * len, C.amber, 2.6, 9);
            text(ctx, "F支持", bx - ux * (len + 14), by - uy * (len + 14) + 4, { size: 12, bold: true, color: C.amber, align: "center" });
          }
        }
        // 速度沿切线
        const vlen = 18 + clamp(st.v * 7, 0, 58);
        arrow(ctx, bx, by, bx + Math.cos(st.theta) * vlen, by + Math.sin(st.theta) * vlen, C.blue, 2.6, 9);
        text(ctx, "v", bx + Math.cos(st.theta) * (vlen + 12), by + Math.sin(st.theta) * (vlen + 12), { size: 12.5, bold: true, color: C.blue, align: "center", italic: true });
      } else {
        // 落点速度箭头
        const vx = st.pvx;
        const vy = -st.pvy; // 物理向上为正 → 向下为正
        const vm = Math.hypot(vx, vy);
        if (vm > 0.2) arrow(ctx, bx, by, bx + (vx / vm) * 40, by + (vy / vm) * 40, C.blue, 2.4, 8);
      }
      dot(ctx, bx, by, 13, "#ffd166", "#b7791f");
      // 标注
      text(ctx, "最高点", cx, cy - Rpx - 24, { size: 12, color: C.muted, align: "center" });
      text(ctx, "最低点", cx, cy + Rpx + 24, { size: 12, color: C.muted, align: "center" });
      text(ctx, "R = 1 m", cx + 8, cy - 12, { size: 11.5, color: C.muted });
      const status = st.fall
        ? "绳松弛：不能完成圆周运动"
        : st.isRod && st.v0raw <= 1e-9
          ? "轻杆：v₀=0 为不稳定平衡（已微扰）"
          : "能通过最高点，完成圆周运动";
      topInfo(ctx, [
        { t: st.isRod ? "轻杆" : "轻绳", bg: st.isRod ? "#eaf0ff" : "#e3f7f3", fg: st.isRod ? C.blue : C.teal, border: "transparent" },
        { t: "v₀ = " + fmt(st.v0raw, 1) + " m/s" },
        { t: "临界 v_top = √(gR) = " + fmt(st.vc, 2) + " m/s" },
        { t: status, bg: st.fall ? "#fdecec" : "#e6f6ec", fg: st.fall ? C.red : "#157347", border: "transparent" },
      ]);
      text(ctx, "能量：½mv₀² + mgR = ½mv² + mgR(1 + cosθ)　（最高点取重力势能零点）", 16, H - 18, { size: 12, color: C.muted });
    },
    readouts(st, p) {
      const v0 = st.v0raw;
      const vBottom = Math.sqrt(v0 * v0 + 4 * G * VC_R);
      const Ftop = (v0 * v0) / VC_R - G;
      const Fbottom = (vBottom * vBottom) / VC_R + G;
      return [
        { k: "最高点速度 v_top", v: fmt(v0, 1) + " m/s", hl: true },
        { k: "绳过最高点临界速度", v: fmt(st.vc, 2) + " m/s" },
        { k: "由能量求 v_bottom", v: fmt(vBottom, 2) + " m/s" },
        { k: "最高点拉力 T_top（负=杆受压）", v: fmt(Ftop, 2) + " N", hl: Ftop < 0 },
        { k: "最低点拉力 T_bottom", v: fmt(Fbottom, 2) + " N" },
        { k: "当前速度 v", v: st.fall ? "—" : fmt(st.v, 2) + " m/s" },
        { k: "状态", v: st.fall ? "绳松弛，小球离开圆周下落" : st.isRod && v0 <= 1e-9 ? "轻杆微扰后完成圆周" : "完成圆周运动" },
      ];
    },
  });

  // =====================================================================
  // 5. 一维碰撞（恢复系数 e）
  // =====================================================================
  function collisionPost(p) {
    const m1 = p.m1, m2 = p.m2, e = p.e;
    return {
      v1f: ((m1 - e * m2) * p.v1 + (1 + e) * m2 * p.v2) / (m1 + m2),
      v2f: ((m2 - e * m1) * p.v2 + (1 + e) * m1 * p.v1) / (m1 + m2),
    };
  }
  sims.register("collision", {
    title: "一维碰撞：动量守恒，动能不一定守恒",
    modelId: "collision",
    desc: "光滑水平面上两小车正碰。恢复系数 e = (v₂′ − v₁′)/(v₁ − v₂)：e = 1 为弹性碰撞（动能守恒）；e = 0 为完全非弹性碰撞（碰后共速，动能损失最大）；0 < e < 1 为非弹性碰撞。动量始终守恒。",
    task: "先把 e 设为 1，记下碰后速度与总动能；再把 e 调为 0，两车共速时动能损失了多少？最后把 m₁、m₂ 对调（或改成相等），看碰后速度怎么变。",
    controls: [
      { key: "m1", label: "小车 1 质量 m₁", min: 0.5, max: 5, step: 0.1, value: 2, unit: " kg" },
      { key: "m2", label: "小车 2 质量 m₂", min: 0.5, max: 5, step: 0.1, value: 1, unit: " kg" },
      { key: "v1", label: "碰前速度 v₁（向右为正）", min: 0, max: 8, step: 0.2, value: 4, unit: " m/s" },
      { key: "v2", label: "碰前速度 v₂（向右为正）", min: -4, max: 6, step: 0.2, value: -2, unit: " m/s" },
      { key: "e", label: "恢复系数 e", min: 0, max: 1, step: 0.05, value: 0.6 },
    ],
    init(p, Wd) {
      const W = Wd || 900;
      const r1 = 25 + p.m1 * 2.2;
      const r2 = 25 + p.m2 * 2.2;
      return { W, x1: W * 0.15, x2: W * 0.85, r1, r2, v1: p.v1 * 58, v2: p.v2 * 58, t: 0, collided: false, collisionAt: -10, offT: 0, loops: 0 };
    },
    step(st, p, dt) {
      const W = st.W;
      if (st.offT > 0) {
        st.offT += dt;
        st.t += dt;
        st.x1 += st.v1 * dt;
        st.x2 += st.v2 * dt;
        if (st.offT > 1.0) Object.assign(st, this.init(p, W));
        return;
      }
      st.t += dt;
      if (!st.collided && st.v1 > st.v2) {
        const gap = st.x2 - st.x1 - st.r1 - st.r2;
        const rel = st.v1 - st.v2;
        if (gap <= rel * dt + 1e-6) {
          const tHit = clamp(gap / rel, 0, dt);
          st.x1 += st.v1 * tHit;
          st.x2 += st.v2 * tHit;
          const post = collisionPost(p);
          st.v1 = post.v1f * 58;
          st.v2 = post.v2f * 58;
          st.collided = true;
          st.collisionAt = st.t - dt + tHit;
          st.t = st.collisionAt;
          return;
        }
      }
      st.x1 += st.v1 * dt;
      st.x2 += st.v2 * dt;
      if (st.x1 + st.r1 < 0 || st.x1 - st.r1 > W || st.x2 + st.r2 < 0 || st.x2 - st.r2 > W) st.offT = 0.001;
    },
    draw(ctx, Wd, H, st, p) {
      clear(ctx, Wd, H);
      const W = st.W || Wd;
      const s = W / 900; // 按画布宽度缩放
      const yTrack = 322;
      const boxH = 54;
      const boxBottom = yTrack - 8;
      const boxTop = boxBottom - boxH;
      // 轨道
      ctx.strokeStyle = "#9fb0cc";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(14, yTrack + 8);
      ctx.lineTo(Wd - 14, yTrack + 8);
      ctx.stroke();
      hatch(ctx, 18, Wd - 18, yTrack + 8, "#c5d0e3");
      // 两车
      const carts = [
        { x: st.x1, r: st.r1, col: "#3b82f6", dark: "#1d4ed8", name: "m₁", mass: p.m1, v: st.v1 / 58, dir: 1 },
        { x: st.x2, r: st.r2, col: "#0e9384", dark: "#0b6f64", name: "m₂", mass: p.m2, v: st.v2 / 58, dir: 1 },
      ];
      for (const c of carts) {
        // 速度箭头
        const vAbs = Math.abs(c.v);
        if (vAbs > 0.03) {
          const len = 16 + clamp(vAbs * 14, 0, 78);
          const sign = c.v >= 0 ? 1 : -1;
          const ax1 = c.x - (sign * len) / 2;
          const ax2 = c.x + (sign * len) / 2;
          arrow(ctx, ax1, boxTop - 20, ax2, boxTop - 20, C.amber, 2.6, 9);
          text(ctx, "v = " + fmt(c.v, 2) + " m/s", c.x, boxTop - 38, { size: 12.5, bold: true, color: C.amber, align: "center" });
        } else {
          text(ctx, "v ≈ 0", c.x, boxTop - 28, { size: 12, bold: true, color: C.muted, align: "center" });
        }
        // 车轮
        dot(ctx, c.x - c.r * 0.52, yTrack - 2, 7.5 * Math.max(0.85, s), "#475569", "#1e293b");
        dot(ctx, c.x + c.r * 0.52, yTrack - 2, 7.5 * Math.max(0.85, s), "#475569", "#1e293b");
        // 车身
        box(ctx, c.x - c.r, boxTop, c.r * 2, boxH, 10, c.col, c.dark, 2);
        text(ctx, c.name, c.x, boxTop + 17, { size: 13.5, bold: true, color: "#ffffff", align: "center" });
        text(ctx, fmt(c.mass, 1) + " kg", c.x, boxTop + 36, { size: 12, bold: true, color: "rgba(255,255,255,0.92)", align: "center" });
      }
      // 碰撞闪光
      if (st.collided && st.t - st.collisionAt >= 0 && st.t - st.collisionAt < 0.5) {
        const k = 1 - (st.t - st.collisionAt) / 0.5;
        const fx = (st.x1 + st.r1 + st.x2 - st.r2) / 2;
        const fy = boxTop + boxH / 2;
        ctx.save();
        ctx.globalAlpha = k;
        ctx.strokeStyle = "#f59e0b";
        ctx.lineWidth = 3;
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          const r0 = 12 + 10 * (1 - k);
          const r1 = r0 + 14 + 10 * k;
          ctx.beginPath();
          ctx.moveTo(fx + Math.cos(a) * r0, fy + Math.sin(a) * r0);
          ctx.lineTo(fx + Math.cos(a) * r1, fy + Math.sin(a) * r1);
          ctx.stroke();
        }
        ctx.restore();
        pill(ctx, "碰撞", fx, fy - 78, { size: 12, align: "center", bg: "#fff4df", fg: "#b45309", border: "transparent" });
      }
      // 顶部状态
      const kind = p.e >= 0.999 ? "弹性碰撞（动能守恒）" : p.e <= 0.001 ? "完全非弹性碰撞（碰后共速）" : "非弹性碰撞（有动能损失）";
      const status = st.collided ? "碰撞后" : p.v1 > p.v2 ? "碰撞前" : "v₁ ≤ v₂，不会相碰";
      topInfo(ctx, [
        { t: "e = " + fmt(p.e, 2) },
        { t: kind, bg: p.e >= 0.999 ? "#e6f6ec" : p.e <= 0.001 ? "#fdecec" : "#fff4df", fg: p.e >= 0.999 ? "#157347" : p.e <= 0.001 ? C.red : "#b45309", border: "transparent" },
        { t: status, bg: st.collided ? "#eaf0ff" : "#ffffff", fg: st.collided ? C.blue : C.ink },
      ]);
      text(ctx, "动量守恒：m₁v₁ + m₂v₂ = m₁v₁′ + m₂v₂′　·　e = 1 时动能也守恒，e = 0 时碰后共速", 16, H - 18, { size: 12, color: C.muted });
    },
    readouts(st, p) {
      const post = collisionPost(p);
      const pBefore = p.m1 * p.v1 + p.m2 * p.v2;
      const ekBefore = 0.5 * p.m1 * p.v1 * p.v1 + 0.5 * p.m2 * p.v2 * p.v2;
      const ekAfter = 0.5 * p.m1 * post.v1f * post.v1f + 0.5 * p.m2 * post.v2f * post.v2f;
      const loss = Math.max(0, ekBefore - ekAfter);
      const willCollide = p.v1 > p.v2 + 1e-9;
      return [
        { k: "碰前速度 v₁ / v₂", v: fmt(p.v1, 1) + " / " + fmt(p.v2, 1) + " m/s" },
        { k: "碰后速度 v₁′", v: fmt(post.v1f, 2) + " m/s", hl: true },
        { k: "碰后速度 v₂′", v: fmt(post.v2f, 2) + " m/s", hl: true },
        { k: "系统总动量 p（守恒）", v: fmt(pBefore, 2) + " kg·m/s", hl: true },
        { k: "碰前总动能 Ek", v: fmt(ekBefore, 2) + " J" },
        { k: "碰后总动能 Ek′", v: fmt(ekAfter, 2) + " J" },
        { k: "动能损失 ΔEk", v: fmt(loss, 2) + " J（" + fmt(ekBefore > 1e-9 ? (loss / ekBefore) * 100 : 0, 1) + "%）", hl: loss > 0.01 },
        { k: "状态", v: !willCollide ? "两车不会相碰（碰后值仅供对比）" : st.collided ? "已碰撞" : "碰撞前（碰后值为预测）" },
      ];
    },
  });

  // =====================================================================
  // 6. 水平传送带
  // =====================================================================
  const BELT_L = 5;
  sims.register("conveyor", {
    title: "水平传送带：摩擦力带着物块去追带速",
    modelId: "conveyor-belt",
    desc: "长 L = 5 m 的水平传送带以速度 v带 匀速运行，物块（m = 1 kg）从左端以 v₀ 滑上传送带，动摩擦因数 μ。物块与带共速前受滑动摩擦力 f = μmg，加速度 a = ±μg；共速后水平带上不再有摩擦力。",
    task: "先让 v₀ = 0，把带速从 0 慢慢拖到 6：加速度变吗？物块能追上带速吗？再设 v₀ = 6、带速 = 2：物块是加速还是减速？它相对带向哪边滑？",
    controls: [
      { key: "belt", label: "传送带速度 v带", min: 0, max: 8, step: 0.2, value: 4, unit: " m/s" },
      { key: "mu", label: "动摩擦因数 μ", min: 0.1, max: 0.8, step: 0.05, value: 0.4 },
      { key: "v0", label: "物块初速度 v₀（向右）", min: 0, max: 8, step: 0.2, value: 0, unit: " m/s" },
    ],
    init(p) {
      return { x: 0, v: p.v0, t: 0, done: false };
    },
    step(st, p, dt) {
      if (st.done) return;
      const u = p.belt;
      if (st.v < u - 1e-9) st.v = Math.min(u, st.v + p.mu * G * dt);
      else if (st.v > u + 1e-9) st.v = Math.max(u, st.v - p.mu * G * dt);
      st.x += st.v * dt;
      st.t += dt;
      if (st.x >= BELT_L) {
        st.x = BELT_L;
        st.done = true;
      }
    },
    draw(ctx, Wd, H, st, p) {
      clear(ctx, Wd, H);
      const margin = Math.max(44, Wd * 0.07);
      const xL = margin;
      const xR = Wd - margin;
      const yTop = H * 0.6;
      const bandH = 44;
      const yMid = yTop + bandH / 2;
      // 传送带带面
      box(ctx, xL, yTop, xR - xL, bandH, bandH / 2, "#dbe6f7", "#8fa6cc", 2);
      // 带面纹理（随带速移动）
      ctx.save();
      rr(ctx, xL + 1.5, yTop + 1.5, xR - xL - 3, bandH - 3, bandH / 2 - 1);
      ctx.clip();
      const spacing = 26;
      const shift = ((st.t * p.belt * 82) % spacing + spacing) % spacing;
      ctx.strokeStyle = "#b9cbe8";
      ctx.lineWidth = 2;
      for (let x = xL - spacing + shift; x < xR + spacing; x += spacing) {
        ctx.beginPath();
        ctx.moveTo(x, yTop);
        ctx.lineTo(x - 10, yTop + bandH);
        ctx.stroke();
      }
      ctx.restore();
      // 两端滚轮
      for (const px of [xL + 23, xR - 23]) {
        dot(ctx, px, yMid, 19, "#94a3b8", "#475569");
        dot(ctx, px, yMid, 5, "#e2e8f0");
        const a = (st.t * p.belt) / 0.3;
        ctx.strokeStyle = "#e2e8f0";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px - Math.cos(a) * 16, yMid - Math.sin(a) * 16);
        ctx.lineTo(px + Math.cos(a) * 16, yMid + Math.sin(a) * 16);
        ctx.stroke();
      }
      // 带速箭头（放在带面中间）
      if (p.belt > 0.01) {
        const cxB = (xL + xR) / 2;
        arrow(ctx, cxB - 42, yMid, cxB + 42, yMid, "#0e9384", 3, 10);
      }
      pill(ctx, p.belt < 0.01 ? "传送带静止 v带 = 0" : "v带 = " + fmt(p.belt, 1) + " m/s", (xL + xR) / 2, yTop - 24, {
        size: 12,
        align: "center",
        bg: "#e3f7f3",
        fg: C.teal,
        border: "transparent",
      });
      // 位移标尺
      const startX = xL + 42;
      const endX = xR - 42;
      const usable = endX - startX;
      const yRuler = yTop + bandH + 34;
      ctx.strokeStyle = "#c3cee3";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(startX, yRuler);
      ctx.lineTo(endX, yRuler);
      ctx.stroke();
      for (let i = 0; i <= BELT_L; i++) {
        const tx = startX + (i / BELT_L) * usable;
        ctx.beginPath();
        ctx.moveTo(tx, yRuler - 5);
        ctx.lineTo(tx, yRuler + 5);
        ctx.stroke();
        text(ctx, i === BELT_L ? "5 m" : i + "", tx, yRuler + 18, { size: 11, color: C.muted, align: "center" });
      }
      const bx = startX + (st.x / BELT_L) * usable;
      ctx.strokeStyle = C.teal;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(startX, yRuler);
      ctx.lineTo(bx, yRuler);
      ctx.stroke();
      // 物块
      const bw = 54;
      const bh = 42;
      const blockTop = yTop - 4 - bh;
      const blockX = bx - bw / 2;
      box(ctx, blockX, blockTop, bw, bh, 8, "#ffd166", "#b7791f", 2);
      text(ctx, "m", bx, blockTop + bh / 2 + 1, { size: 15, bold: true, color: "#7c4a03", align: "center" });
      // 物块速度箭头
      if (Math.abs(st.v) > 0.03) {
        const vlen = 18 + clamp(Math.abs(st.v) * 13, 0, 68);
        const sign = st.v >= 0 ? 1 : -1;
        arrow(ctx, bx - (sign * vlen) / 2, blockTop - 18, bx + (sign * vlen) / 2, blockTop - 18, C.amber, 2.6, 9);
        text(ctx, "v = " + fmt(st.v, 2) + " m/s", bx, blockTop - 38, { size: 12.5, bold: true, color: C.amber, align: "center" });
      } else {
        text(ctx, "v = 0", bx, blockTop - 26, { size: 12.5, bold: true, color: C.muted, align: "center" });
      }
      // 摩擦力箭头
      if (!st.done) {
        const rel = st.v - p.belt;
        if (Math.abs(rel) > 1e-6) {
          const dir = rel < 0 ? 1 : -1; // 物块慢则摩擦力向前
          const fx = bx;
          const fy = blockTop + bh - 9;
          arrow(ctx, fx, fy, fx + dir * 36, fy, C.red, 2.8, 9);
          text(ctx, "f", fx + dir * 50, fy - 11, { size: 12.5, bold: true, color: C.red, align: "center" });
        }
      }
      // 状态
      const rel = st.v - p.belt;
      let status, bg, fg;
      if (st.done) {
        status = "到达右端";
        bg = "#e6f6ec";
        fg = "#157347";
      } else if (Math.abs(rel) <= 1e-6) {
        if (p.belt < 1e-9) {
          status = "静止：带与物块都不动";
          bg = "#f1f5f9";
          fg = C.muted;
        } else {
          status = "与带共速：无摩擦力";
          bg = "#e6f6ec";
          fg = "#157347";
        }
      } else if (rel < 0) {
        status = "物块慢于带：摩擦力向前";
        bg = "#eaf0ff";
        fg = C.blue;
      } else {
        status = "物块快于带：摩擦力向后";
        bg = "#fff4df";
        fg = "#b45309";
      }
      topInfo(ctx, [
        { t: "v带 = " + fmt(p.belt, 1) + " m/s" },
        { t: "v物 = " + fmt(st.v, 2) + " m/s" },
        { t: "μ = " + fmt(p.mu, 2) },
        { t: status, bg, fg, border: "transparent" },
      ]);
      text(ctx, "水平传送带：相对滑动时 f = μmg，a = ±μg；与带共速后水平方向不再受摩擦力", 16, H - 18, { size: 12, color: C.muted });
    },
    readouts(st, p) {
      const u = p.belt;
      const rel = st.v - u;
      const sliding = !st.done && Math.abs(rel) > 1e-6;
      const a = sliding ? (rel < 0 ? p.mu * G : -p.mu * G) : 0;
      const f = sliding ? p.mu * G : 0;
      const fDir = sliding ? (rel < 0 ? "向前（与 v带 同向）" : "向后（与 v带 反向）") : "无摩擦力";
      let state;
      if (st.done) state = "到达右端（演示停止，可点重置）";
      else if (!sliding) state = u < 1e-9 ? "静止：带和物块都静止" : "与带共速，无相对滑动";
      else if (rel < 0) state = "物块慢于带：相对带向后滑，被摩擦力加速";
      else state = "物块快于带：相对带向前滑，被摩擦力减速";
      return [
        { k: "传送带速度 v带", v: fmt(u, 1) + " m/s" },
        { k: "物块速度 v", v: fmt(st.v, 2) + " m/s", hl: true },
        { k: "加速度 a", v: fmt(a, 2) + " m/s²", hl: sliding },
        { k: "摩擦力 f（m=1kg）", v: fmt(f, 2) + " N，" + fDir },
        { k: "相对滑动", v: st.done ? "—" : sliding ? "有（v − v带 = " + fmt(rel, 2) + " m/s）" : "无" },
        { k: "位移 x", v: fmt(st.x, 2) + " / 5 m" },
        { k: "时间 t", v: fmt(st.t, 2) + " s" },
        { k: "状态", v: state },
      ];
    },
  });

  // =====================================================================
  // 7. 板块模型
  // =====================================================================
  const BP_L = 3.0;
  const BP_M = 1.0; // 物块质量固定 1 kg
  sims.register("block-plank", {
    title: "板块相对滑动：动量守恒，摩擦生热",
    modelId: "block-plank",
    desc: "光滑地面上放一块长 L = 3 m、质量 M 的木板，物块（m = 1 kg）以初速度 v₀ 从木板左端滑上，与木板间动摩擦因数 μ。水平方向系统动量守恒；若相对位移达到 L 前二者共速，则一起匀速；否则物块从右端滑离。",
    task: "先保持默认参数（v₀ = 5 m/s，μ = 0.5，M = 2 kg）：二者能共速吗？再把 v₀ 调大或把 μ 调小，找到物块刚好滑离木板的临界条件。想一想：为什么动量守恒，机械能却不守恒？",
    controls: [
      { key: "v0", label: "物块初速度 v₀", min: 1, max: 10, step: 0.5, value: 5, unit: " m/s" },
      { key: "mu", label: "物块与木板间 μ", min: 0.05, max: 0.8, step: 0.05, value: 0.5 },
      { key: "M", label: "木板质量 M（物块 m = 1 kg）", min: 1, max: 6, step: 0.5, value: 2, unit: " kg" },
    ],
    init(p, Wd, H) {
      const W = Wd || 900;
      const scale = Math.min(146, (W * 0.5) / BP_L);
      const plankW = BP_L * scale;
      const xp0 = Math.max(46, W * 0.09);
      const vc = (BP_M * p.v0) / (BP_M + p.M);
      const dRel = (p.v0 * p.v0 * p.M) / (2 * p.mu * G * (p.M + BP_M));
      const tCommon = (p.v0 * p.M) / (p.mu * G * (p.M + BP_M));
      return {
        W,
        H: H || 440,
        scale,
        plankW,
        xp: xp0,
        s: 0,
        v1: p.v0,
        v2: 0,
        vc,
        dRel,
        tCommon,
        t: 0,
        mode: "sliding", // sliding | together | separated | done
        sepT: 0,
        blockVx: 0,
        plankV: 0,
        fallPx: 0,
      };
    },
    step(st, p, dt) {
      if (st.mode === "done") return;
      if (st.mode === "together") {
        st.xp += st.v1 * st.scale * dt;
        st.t += dt;
        return;
      }
      if (st.mode === "separated") {
        st.sepT += dt;
        st.t += dt;
        st.xp += st.plankV * st.scale * dt;
        st.s = BP_L + (st.blockVx - st.plankV) * st.sepT;
        st.fallPx = Math.min(30, 0.5 * G * st.sepT * st.sepT * st.scale);
        if (st.sepT >= 0.42) {
          st.sepT = 0.42;
          st.fallPx = Math.min(30, 0.5 * G * st.sepT * st.sepT * st.scale);
          st.mode = "done";
        }
        return;
      }
      // sliding
      const a1 = -p.mu * G;
      const a2 = (p.mu * G) / p.M;
      const v1n = st.v1 + a1 * dt;
      const v2n = st.v2 + a2 * dt;
      if (v1n <= v2n) {
        // 达到共同速度（用动量守恒校正）
        const vc = (BP_M * st.v1 + p.M * st.v2) / (BP_M + p.M);
        st.v1 = vc;
        st.v2 = vc;
        st.mode = "together";
        return;
      }
      const relOld = st.v1 - st.v2;
      const relNew = v1n - v2n;
      st.s += 0.5 * (relOld + relNew) * dt;
      st.xp += 0.5 * (st.v2 + v2n) * st.scale * dt;
      st.v1 = v1n;
      st.v2 = v2n;
      st.t += dt;
      if (st.s >= BP_L) {
        // 物块滑到木板右端并离开
        st.s = BP_L;
        st.mode = "separated";
        st.sepT = 0;
        st.blockVx = st.v1;
        st.plankV = st.v2;
        st.fallPx = 0;
      }
    },
    draw(ctx, Wd, H, st, p) {
      clear(ctx, Wd, H);
      const s = st.W / 900;
      const yG = H - 102;
      const plankH = 28;
      const plankTop = yG - plankH;
      const blockW = 46;
      const blockH = 46 * Math.max(0.82, Math.min(1, s + 0.06));
      const xp = st.xp;
      // 地面
      ctx.strokeStyle = "#9fb0cc";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(18, yG);
      ctx.lineTo(Wd - 18, yG);
      ctx.stroke();
      hatch(ctx, 30, Wd - 24, yG, "#c5d0e3");
      // 木板
      box(ctx, xp, plankTop, st.plankW, plankH, 4, "#d8b37e", "#9a6b2f", 2);
      ctx.save();
      ctx.strokeStyle = "rgba(154,107,47,0.28)";
      ctx.lineWidth = 1.2;
      for (let i = 1; i < 5; i++) {
        const gx = xp + (st.plankW * i) / 5;
        ctx.beginPath();
        ctx.moveTo(gx, plankTop + 4);
        ctx.lineTo(gx + 9, plankTop + plankH - 4);
        ctx.stroke();
      }
      ctx.restore();
      text(ctx, "M = " + fmt(p.M, 1) + " kg　木板长 L = 3 m", xp + 10, plankTop + plankH / 2 + 1, { size: 11.5, bold: true, color: "#6b4315" });
      // 物块
      const bx = xp + blockW / 2 + st.s * st.scale;
      const blockTop = plankTop - blockH + st.fallPx;
      box(ctx, bx - blockW / 2, blockTop, blockW, blockH, 8, "#3b82f6", "#1d4ed8", 2);
      text(ctx, "m", bx, blockTop + blockH / 2 + 1, { size: 15, bold: true, color: "#ffffff", align: "center" });
      // 物块速度箭头
      const v1abs = Math.abs(st.v1);
      if (v1abs > 0.03) {
        const len = 18 + clamp(v1abs * 11, 0, 62);
        const yA = blockTop - 18;
        arrow(ctx, bx - len / 2, yA, bx + len / 2, yA, C.amber, 2.6, 9);
        text(ctx, "v物 = " + fmt(st.v1, 2) + " m/s", bx, yA - 19, { size: 12, bold: true, color: C.amber, align: "center" });
      }
      // 木板速度箭头（画在木板内部右侧）
      const v2abs = Math.abs(st.v2);
      if (v2abs > 0.03) {
        const ax = xp + st.plankW - 92;
        const ay = plankTop + plankH / 2;
        const len = 26 + clamp(v2abs * 11, 0, 56);
        arrow(ctx, ax, ay, ax + len, ay, "#0e9384", 2.6, 8);
        text(ctx, "v板=" + fmt(st.v2, 2), ax + len / 2, ay - 1, { size: 10.5, bold: true, color: "#0b6f64", align: "center" });
      }
      // 摩擦力箭头（相对滑动时）
      if (st.mode === "sliding") {
        const yF = plankTop + 6;
        // 对物块：向左
        arrow(ctx, bx - 12, blockTop + blockH - 8, bx - 46, blockTop + blockH - 8, C.red, 2.6, 8);
        text(ctx, "f", bx - 56, blockTop + blockH - 14, { size: 12, bold: true, color: C.red, align: "center" });
        // 对木板：向右（作用在接触面）
        arrow(ctx, bx + 14, yF, bx + 46, yF, C.red, 2.6, 8);
        text(ctx, "f′", bx + 54, yF - 13, { size: 12, bold: true, color: C.red, align: "center" });
      }
      // 物块滑离后的标记
      if (st.mode === "separated" || st.mode === "done") {
        dash(ctx, xp + st.plankW, plankTop - 60, xp + st.plankW, yG, "#cbd5e8", 1.3, [4, 5]);
      }
      // 顶部状态
      const fits = st.dRel <= BP_L + 1e-9;
      const modeText =
        st.mode === "sliding"
          ? "相对滑动中"
          : st.mode === "together"
            ? "已达共同速度，一起匀速"
            : st.mode === "separated"
              ? "物块滑到右端，正在滑离"
              : "物块已滑离木板";
      topInfo(ctx, [
        { t: "v₀ = " + fmt(p.v0, 1) + " m/s" },
        { t: "μ = " + fmt(p.mu, 2) },
        { t: "M = " + fmt(p.M, 1) + " kg" },
        { t: fits ? "能共速" : "会滑离木板", bg: fits ? "#e6f6ec" : "#fdecec", fg: fits ? "#157347" : C.red, border: "transparent" },
        { t: modeText },
      ]);
      text(ctx, "光滑地面：系统动量守恒；Q = μmg·Δs相对 = ½mv₀² − ½(m+M)v共²", 16, H - 18, { size: 12, color: C.muted });
    },
    readouts(st, p) {
      const vc = (BP_M * p.v0) / (BP_M + p.M);
      const dRel = (p.v0 * p.v0 * p.M) / (2 * p.mu * G * (p.M + BP_M));
      const tCommon = (p.v0 * p.M) / (p.mu * G * (p.M + BP_M));
      const fits = dRel <= BP_L + 1e-9;
      const slid = Math.min(st.s, BP_L);
      const heat = p.mu * BP_M * G * slid;
      const state =
        st.mode === "sliding" ? "相对滑动中" : st.mode === "together" ? "共速后一起匀速" : st.mode === "separated" ? "物块从右端滑离" : "物块已滑离木板";
      return [
        { k: "共速速度 v共", v: (fits ? fmt(vc, 2) : "—") + " m/s", hl: true },
        { k: "共速所需时间 t共", v: fmt(tCommon, 2) + " s" },
        { k: "共速需相对位移 d_rel", v: fmt(dRel, 2) + " m", hl: !fits },
        { k: "木板长度 L", v: "3.00 m" },
        { k: "物块速度 v物", v: fmt(st.v1, 2) + " m/s" },
        { k: "木板速度 v板", v: fmt(st.v2, 2) + " m/s" },
        { k: "已发生相对位移 s", v: fmt(slid, 2) + " m" },
        { k: "摩擦生热 Q", v: fmt(heat, 2) + " J", hl: true },
        { k: "状态", v: state },
      ];
    },
  });

  // =====================================================================
  // 8. 电场中的加速与偏转
  // =====================================================================
  const QE = 1.602e-19;
  const PM = 1.673e-27;
  const EF_L = 0.08; // 极板长度 m
  const EF_D = 0.03; // 极板间距 m
  const EF_DRIFT = 0.15; // 出场后到荧光屏距离 m
  const EF_TIME = 1.8e-7; // 每 1 秒动画对应的真实时间（s）

  function efieldCalc(p) {
    const v0 = Math.sqrt((2 * QE * p.U1) / PM);
    const a = (QE * p.U2) / (PM * EF_D);
    const tf = EF_L / v0;
    const yExit = 0.5 * a * tf * tf;
    const vyExit = a * tf;
    const tan = vyExit / v0;
    const hit = yExit >= EF_D / 2 - 1e-12;
    const tHit = a > 0 ? Math.sqrt(EF_D / a) : Infinity;
    const tDrift = EF_DRIFT / v0;
    return {
      v0,
      a,
      tf,
      yExit,
      vyExit,
      tan,
      hit,
      tHit: hit ? tHit : Infinity,
      tEnd: hit ? tHit : tf + tDrift,
      yScreen: yExit + tan * EF_DRIFT,
      U2c: (2 * p.U1 * EF_D * EF_D) / (EF_L * EF_L),
    };
  }
  sims.register("efield", {
    title: "电场偏转：加速 → 类平抛 → 匀速出场",
    modelId: "efield-deflection",
    desc: "正电荷经电压 U₁ 加速后，以 v₀ = √(2qU₁/m) 沿中线进入长 L = 8 cm、间距 d = 3 cm 的平行板，板间电压 U₂ 产生竖直向上的匀强电场（下极板为正）。出场后到荧光屏距离 D = 15 cm，粒子做匀速直线运动。",
    task: "保持 U₁ = 1000 V，把 U₂ 从 0 慢慢拖到 300 V：侧移 y 和偏角怎么变？U₂ 超过约 281 V 时会怎样？再把 U₁ 调大，看临界 U₂ 怎么变。",
    controls: [
      { key: "U1", label: "加速电压 U₁", min: 200, max: 2000, step: 100, value: 1000, unit: " V" },
      { key: "U2", label: "偏转电压 U₂", min: 0, max: 300, step: 10, value: 150, unit: " V" },
    ],
    init(p) {
      return { t: 0, phase: "field", hold: 0 };
    },
    step(st, p, dt) {
      if (st.hold > 0) {
        st.hold -= dt;
        if (st.hold <= 0) Object.assign(st, this.init(p, st._W, st._H));
        return;
      }
      const c = efieldCalc(p);
      st.t += dt * EF_TIME;
      if (c.hit) {
        if (st.t >= c.tHit) {
          st.t = c.tHit;
          st.phase = "hit";
          if (st.hold === 0) st.hold = 1.7;
        } else st.phase = "field";
      } else if (st.t >= c.tEnd) {
        st.t = c.tEnd;
        st.phase = "done";
        if (st.hold === 0) st.hold = 2.4;
      } else {
        st.phase = st.t < c.tf ? "field" : "drift";
      }
    },
    draw(ctx, Wd, H, st, p) {
      clear(ctx, Wd, H);
      const c = efieldCalc(p);
      const xPlateL = Wd * 0.25;
      const xPlateR = Wd * 0.66;
      const xScreen = Wd * 0.93;
      const cy = H * 0.5 - 4;
      const yScale = Math.min(2400, (H * 0.22) / (EF_D / 2));
      const halfGapPx = (EF_D / 2) * yScale;
      const yU = cy - halfGapPx;
      const yL = cy + halfGapPx;
      const tCur = Math.min(st.t, c.tEnd);
      const physAt = (t) => {
        const x = c.v0 * t;
        const y = t <= c.tf ? 0.5 * c.a * t * t : c.yExit + c.vyExit * (t - c.tf);
        return [x, y];
      };
      const toPx = (x, y) => {
        let px;
        if (x <= EF_L) px = xPlateL + (x / EF_L) * (xPlateR - xPlateL);
        else px = xPlateR + ((x - EF_L) / EF_DRIFT) * (xScreen - xPlateR);
        return [px, cy - y * yScale];
      };
      // 粒子源与加速电场示意
      const gx = Math.max(46, xPlateL * 0.25);
      dot(ctx, gx, cy, 13, "#e11d48", "#ffffff");
      text(ctx, "+", gx, cy + 0.5, { size: 17, bold: true, color: "#ffffff", align: "center" });
      text(ctx, "粒子源 +q", gx, cy + 30, { size: 11.5, color: C.muted, align: "center" });
      arrow(ctx, gx + 18, cy, xPlateL - 10, cy, C.blue, 2.6, 9);
      text(ctx, "加速电场 U₁ = " + p.U1 + " V", (gx + xPlateL) / 2, cy - 24, { size: 12, bold: true, color: C.blue, align: "center" });
      text(ctx, "v₀ = " + fmt(c.v0 / 1e5, 2) + "×10⁵ m/s", (gx + xPlateL) / 2, cy + 44, { size: 12, bold: true, color: "#0b3b8c", align: "center" });
      // 中线
      dash(ctx, xPlateL, cy, xScreen - 6, cy, "#cbd5e8", 1.2, [5, 6]);
      // 偏转极板
      ctx.strokeStyle = "#475569";
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(xPlateL, yU);
      ctx.lineTo(xPlateR, yU);
      ctx.moveTo(xPlateL, yL);
      ctx.lineTo(xPlateR, yL);
      ctx.stroke();
      text(ctx, "−", xPlateL + 16, yU + 17, { size: 18, bold: true, color: C.blue, align: "center" });
      text(ctx, "+", xPlateL + 16, yL - 17, { size: 18, bold: true, color: C.red, align: "center" });
      // 板间电场线（向上）
      ctx.save();
      ctx.globalAlpha = 0.5;
      for (let i = 0; i < 4; i++) {
        const ex = xPlateL + ((i + 0.5) / 4) * (xPlateR - xPlateL);
        arrow(ctx, ex, yL - 8, ex, yU + 8, "#f87171", 1.6, 7);
      }
      ctx.restore();
      text(ctx, "E", xPlateR - 18, cy - 14, { size: 12.5, bold: true, color: "#ef4444", align: "center" });
      pill(ctx, "U₂ = " + p.U2 + " V", (xPlateL + xPlateR) / 2, yU - 20, { size: 11.5, align: "center", bg: "#fff4df", fg: "#b45309", border: "transparent" });
      // 荧光屏
      ctx.strokeStyle = "#64748b";
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(xScreen, H * 0.09);
      ctx.lineTo(xScreen, H * 0.91);
      ctx.stroke();
      text(ctx, "荧光屏", xScreen, H * 0.09 - 15, { size: 12, bold: true, color: C.muted, align: "center" });
      // 轨迹（按时间采样）
      const N = 80;
      ctx.beginPath();
      for (let i = 0; i <= N; i++) {
        const [x, y] = physAt((tCur * i) / N);
        const [px, py] = toPx(Math.min(x, EF_L + EF_DRIFT), y);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = C.blue;
      ctx.lineWidth = 2.8;
      ctx.lineJoin = "round";
      ctx.stroke();
      // 粒子当前位置
      const [xc, yc] = physAt(tCur);
      const [px, py] = toPx(Math.min(xc, EF_L + EF_DRIFT), yc);
      const vyNow = tCur <= c.tf ? c.a * tCur : c.vyExit;
      const ang = Math.atan2(vyNow, c.v0);
      // 速度箭头
      const vLen = 36;
      arrow(ctx, px, py, px + Math.cos(ang) * vLen, py - Math.sin(ang) * vLen, C.amber, 2.4, 8);
      dot(ctx, px, py, 8.5, "#e11d48", "#ffffff");
      text(ctx, "+q", px - 14, py - 12, { size: 11.5, bold: true, color: "#be123c", align: "right" });
      // 到达 / 打板效果
      if (st.phase === "done") {
        ctx.save();
        ctx.strokeStyle = "rgba(37,87,214,0.45)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, 16, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        const labelY = clamp(py - 26, 58, H - 70);
        pill(ctx, "落点偏移 Y = " + fmt(c.yScreen * 100, 2) + " cm", xScreen - 12, labelY, { size: 11.5, align: "right", bg: "#eaf0ff", fg: C.blue, border: "transparent" });
      } else if (st.phase === "hit") {
        ctx.save();
        ctx.strokeStyle = "#f59e0b";
        ctx.lineWidth = 2.6;
        for (let i = 0; i < 8; i++) {
          const a2 = (i / 8) * Math.PI * 2 + 0.3;
          ctx.beginPath();
          ctx.moveTo(px + Math.cos(a2) * 11, py + Math.sin(a2) * 11);
          ctx.lineTo(px + Math.cos(a2) * 24, py + Math.sin(a2) * 24);
          ctx.stroke();
        }
        ctx.restore();
        pill(ctx, "打在极板上，未能射出", px, clamp(py + 36, 52, H - 74), { size: 11.5, align: "center", bg: "#fdecec", fg: C.red, border: "transparent" });
      }
      // 顶部信息
      const status =
        st.phase === "field"
          ? "极板间：类平抛偏转"
          : st.phase === "drift"
            ? "射出电场：匀速直线"
            : st.phase === "hit"
              ? "U₂ 过大：打在极板"
              : "到达荧光屏";
      topInfo(ctx, [
        { t: "U₁ = " + p.U1 + " V" },
        { t: "U₂ = " + p.U2 + " V" },
        { t: "U₂/U₁ = " + fmt(p.U2 / p.U1, 3) },
        {
          t: status,
          bg: st.phase === "hit" ? "#fdecec" : st.phase === "done" ? "#e6f6ec" : "#eaf0ff",
          fg: st.phase === "hit" ? C.red : st.phase === "done" ? "#157347" : C.blue,
          border: "transparent",
        },
      ]);
      text(ctx, "类平抛：v₀ = √(2qU₁/m)　y = ½at² = U₂L²/(4U₁d)　tanθ = vy/v₀ = U₂L/(2U₁d)", 16, H - 18, { size: 12, color: C.muted });
    },
    readouts(st, p) {
      const c = efieldCalc(p);
      const status =
        st.phase === "field"
          ? "极板间偏转中"
          : st.phase === "drift"
            ? "已射出电场，匀速飞向荧光屏"
            : st.phase === "hit"
              ? "打在极板上，未能射出（U₂ 过大）"
              : "已到达荧光屏";
      return [
        { k: "加速后速度 v₀", v: fmt(c.v0 / 1e5, 2) + "×10⁵ m/s", hl: true },
        { k: "板间飞行时间 t", v: fmt(c.tf * 1e9, 0) + " ns" },
        { k: "临界偏转电压 U₂c（y = d/2）", v: fmt(c.U2c, 0) + " V", hl: c.hit },
        { k: "射出侧移 y", v: c.hit ? "—（打在极板）" : fmt(c.yExit * 1000, 2) + " mm", hl: !c.hit },
        { k: "射出偏角 tanθ", v: c.hit ? "—" : fmt(c.tan, 2) + "（" + fmt((Math.atan(c.tan) * 180) / Math.PI, 1) + "°）" },
        { k: "荧光屏落点偏移 Y", v: c.hit ? "—" : fmt(c.yScreen * 100, 2) + " cm", hl: !c.hit },
        { k: "状态", v: status },
      ];
    },
  });

  // =====================================================================
  // 9. 磁场中的圆周运动
  // =====================================================================
  function bfieldGeom(Wd, H) {
    const W = Wd || 900;
    const Hh = H || 440;
    const fw = 0.12;
    const fh = 0.075;
    const S = Math.min((W * 0.64) / fw, (Hh * 0.76) / fh);
    const w = fw * S;
    const h = fh * S;
    const xL = (W - w) / 2 - W * 0.02;
    const yT = (Hh - h) / 2 - 4;
    return { W, H: Hh, S, fw, fh, xL, xR: xL + w, yT, yB: yT + h, cy: yT + h / 2 };
  }
  sims.register("bfield", {
    title: "磁场中的圆周运动：r 与 T 由什么决定？",
    modelId: "bfield-circle",
    desc: "质子（电荷 +q、质量 m）以速度 v（水平向右）从左侧射入垂直纸面向外的匀强磁场 B。洛伦兹力 qvB 始终垂直于速度、指向圆心，提供向心力：r = mv/(qB)，T = 2πm/(qB)。图中矩形区域宽 12 cm、高 7.5 cm。",
    task: "保持 v = 0.8×10⁶ m/s，把 B 从 0.2 T 慢慢增大：半径 r 和周期 T 怎么变？再固定 B、只增大 v：r 变吗？T 变吗？同时观察粒子从哪条边界射出。",
    controls: [
      { key: "v", label: "入射速度 v", min: 0.3, max: 2.0, step: 0.1, value: 0.8, unit: "×10⁶ m/s" },
      { key: "B", label: "磁感应强度 B（垂直纸面向外）", min: 0.2, max: 1.5, step: 0.1, value: 0.6, unit: " T" },
    ],
    init(p, Wd, H) {
      const g = bfieldGeom(Wd, H);
      const v = p.v * 1e6;
      const r = (PM * v) / (QE * p.B);
      const rpx = r * g.S;
      const omega = (QE * p.B) / PM;
      const T = (2 * Math.PI) / omega;
      const wAnim = omega * 3.0e-8;
      const vpx = rpx * wAnim;
      return { g, W: g.W, H: g.H, r, rpx, T, omega, wAnim, vpx, x: g.xL + 1, y: g.cy, theta: 0, t: 0, phase: "inside", exitSide: "", trail: [[g.xL, g.cy]], fade: 0 };
    },
    step(st, p, dt) {
      if (st.fade > 0) {
        st.fade -= dt;
        if (st.fade <= 0) Object.assign(st, this.init(p, st.W, st.H));
        return;
      }
      if (st.phase === "inside") st.theta += st.wAnim * dt;
      st.x += Math.cos(st.theta) * st.vpx * dt;
      st.y += Math.sin(st.theta) * st.vpx * dt;
      st.t += dt;
      st.trail.push([st.x, st.y]);
      if (st.trail.length > 1700) st.trail.shift();
      const g = st.g;
      const inField = st.x >= g.xL && st.x <= g.xR && st.y >= g.yT && st.y <= g.yB;
      if (st.phase === "inside" && !inField) {
        st.phase = "out";
        st.exitSide = st.x < g.xL ? "左边界" : st.x > g.xR ? "右边界" : st.y < g.yT ? "上边界" : "下边界";
      }
      if (st.phase === "out" && (st.x < -30 || st.x > st.W + 30 || st.y < -30 || st.y > st.H + 30 || st.t > 28)) {
        if (st.fade === 0) st.fade = 0.35;
      }
    },
    draw(ctx, Wd, H, st, p) {
      clear(ctx, Wd, H);
      const g = st.g;
      // 磁场区域与 ⊙ 符号
      box(ctx, g.xL, g.yT, g.xR - g.xL, g.yB - g.yT, 10, "rgba(37,87,214,0.045)", "#b9cdf3", 1.6);
      ctx.save();
      ctx.strokeStyle = "#a9bce0";
      ctx.fillStyle = "#8fa6cc";
      ctx.lineWidth = 1.2;
      for (let yy = g.yT + 24; yy < g.yB - 10; yy += 44) {
        for (let xx = g.xL + 24; xx < g.xR - 10; xx += 46) {
          ctx.beginPath();
          ctx.arc(xx, yy, 5.2, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(xx, yy, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
      pill(ctx, "B 垂直纸面向外 ⊙", g.xL + 10, g.yT + 21, { size: 11.5, bg: "#ffffff", fg: C.blue, border: "#d7e2fb" });
      // 入射点
      dot(ctx, g.xL, g.cy, 4, "#64708c");
      text(ctx, "入射点", g.xL + 9, g.cy + 15, { size: 11, color: C.muted });
      // 轨迹
      if (st.trail.length > 1) {
        ctx.beginPath();
        for (let i = 0; i < st.trail.length; i++) {
          const pt = st.trail[i];
          if (i === 0) ctx.moveTo(pt[0], pt[1]);
          else ctx.lineTo(pt[0], pt[1]);
        }
        ctx.strokeStyle = st.phase === "inside" ? "rgba(37,87,214,0.7)" : "rgba(100,116,139,0.55)";
        ctx.lineWidth = 2.6;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.stroke();
      }
      // 圆心与半径
      const ccx = g.xL;
      const ccy = g.cy + st.rpx;
      if (st.phase === "inside") {
        dash(ctx, ccx, ccy, st.x, st.y, "#93a9cf", 1.3, [4, 5]);
        dot(ctx, ccx, ccy, 4.5, "#64708c");
        const midx = (ccx + st.x) / 2;
        const midy = (ccy + st.y) / 2;
        if (st.y < ccy - 14) pill(ctx, "r = " + fmt(st.r * 100, 2) + " cm", midx, midy - 12, { size: 11, align: "center", bg: "#ffffff", fg: "#0b3b8c", border: "#d7e2fb" });
      }
      // 洛伦兹力与速度
      const vLen = 40;
      const dx = Math.cos(st.theta);
      const dy = Math.sin(st.theta);
      if (st.phase === "inside") {
        const ux = ccx - st.x;
        const uy = ccy - st.y;
        const um = Math.hypot(ux, uy) || 1;
        arrow(ctx, st.x, st.y, st.x + (ux / um) * 34, st.y + (uy / um) * 34, C.red, 2.6, 9);
      }
      arrow(ctx, st.x, st.y, st.x + dx * vLen, st.y + dy * vLen, C.amber, 2.6, 9);
      // 粒子
      dot(ctx, st.x, st.y, 9, "#e11d48", "#ffffff");
      text(ctx, "+q", st.x - 13, st.y - 12, { size: 11.5, bold: true, color: "#be123c", align: "right" });
      // 顶部信息
      const status = st.phase === "inside" ? "磁场内：匀速圆周运动" : st.exitSide ? "从" + st.exitSide + "射出，匀速直线" : "已射出磁场";
      topInfo(ctx, [
        { t: "v = " + fmt(p.v, 2) + "×10⁶ m/s" },
        { t: "B = " + fmt(p.B, 2) + " T ⊙" },
        { t: "r = " + fmt(st.r * 100, 2) + " cm", bg: "#eaf0ff", fg: C.blue, border: "transparent" },
        { t: "T = " + fmt(st.T * 1e9, 0) + " ns" },
        { t: status, bg: st.phase === "inside" ? "#e3f7f3" : "#e6f6ec", fg: st.phase === "inside" ? C.teal : "#157347", border: "transparent" },
      ]);
      text(ctx, "r = mv/(qB)　T = 2πm/(qB)（与 v 无关）　洛伦兹力 F = qvB 始终垂直速度：只改变方向，不改变速率", 16, H - 18, { size: 12, color: C.muted });
    },
    readouts(st, p) {
      const v = p.v * 1e6;
      const Ek = 0.5 * PM * v * v;
      const F = QE * v * p.B;
      return [
        { k: "轨道半径 r = mv/(qB)", v: fmt(st.r * 100, 2) + " cm", hl: true },
        { k: "周期 T = 2πm/(qB)", v: fmt(st.T * 1e9, 0) + " ns", hl: true },
        { k: "速度大小 v", v: fmt(p.v, 2) + "×10⁶ m/s" },
        { k: "动能 Ek（不变）", v: fmt(Ek / QE / 1000, 2) + " keV" },
        { k: "洛伦兹力 F = qvB", v: fmt(F * 1e14, 2) + "×10⁻¹⁴ N" },
        { k: "射出边界", v: st.exitSide || "尚未射出（磁场内）" },
        { k: "状态", v: st.phase === "inside" ? "磁场内：匀速圆周运动" : "已射出：匀速直线运动" },
      ];
    },
  });

  // =====================================================================
  // 10. 电磁感应：单杆在磁场中减速
  // =====================================================================
  const RL_L = 0.5; // 导轨间距 m
  const RL_M = 0.2; // 导体棒质量 kg
  function railCalc(p) {
    const k = (p.B * p.B * RL_L * RL_L) / (RL_M * p.R); // 1/tau
    const tau = 1 / k;
    const xTotal = p.v0 * tau;
    const tStop = Math.log(20) / k; // v 降到 5% v0
    return {
      tau,
      xTotal,
      tStop,
      qTotal: (RL_M * p.v0) / (p.B * RL_L),
      QTotal: 0.5 * RL_M * p.v0 * p.v0,
      Emax: p.B * RL_L * p.v0,
      Imax: (p.B * RL_L * p.v0) / p.R,
      Fmax: (p.B * p.B * RL_L * RL_L * p.v0) / p.R,
    };
  }
  sims.register("rail", {
    title: "电磁感应单杆：安培力如何让棒停下来",
    modelId: "rail-single",
    desc: "光滑水平平行导轨间距 L = 0.5 m，左端接电阻 R，处在垂直纸面向外的匀强磁场 B 中。导体棒质量 m = 0.2 kg，以初速度 v₀ 向右运动并接成闭合回路。棒切割磁感线产生电动势 E = BLv、电流 I = BLv/R，受到向左的安培力 F = B²L²v/R，做加速度减小的减速运动。",
    task: "固定 B 和 R，只改变 v₀：棒最终停下的总位移 x总 和总焦耳热 Q总 怎么变？再增大 B 或减小 R：棒减速得更快还是更慢？想一想为什么安培力方向向左。",
    controls: [
      { key: "v0", label: "导体棒初速度 v₀（向右）", min: 1, max: 8, step: 0.2, value: 4, unit: " m/s" },
      { key: "B", label: "磁感应强度 B（垂直纸面向外）", min: 0.8, max: 1.5, step: 0.1, value: 1.1, unit: " T" },
      { key: "R", label: "回路总电阻 R", min: 0.6, max: 1.8, step: 0.1, value: 1.0, unit: " Ω" },
    ],
    init(p, Wd, H) {
      const W = Wd || 900;
      const Hh = H || 440;
      const xL = Math.max(104, W * 0.12);
      const rodX0 = Math.max(xL + 74, W * 0.2);
      const rodXEnd = W - Math.max(64, W * 0.07);
      const c = railCalc(p);
      return {
        W,
        H: Hh,
        c,
        t: 0,
        v: p.v0,
        x: 0,
        done: false,
        xL,
        rodX0,
        rodXEnd,
        y1: Hh * 0.33,
        y2: Hh * 0.69,
      };
    },
    step(st, p, dt) {
      if (st.done) return;
      const c = st.c || railCalc(p);
      const decay = Math.exp(-dt / c.tau);
      st.x += st.v * c.tau * (1 - decay);
      st.v *= decay;
      st.t += dt;
      if (st.v <= 0.05 * p.v0) {
        st.t = c.tStop;
        st.v = 0.05 * p.v0;
        st.x = 0.95 * c.xTotal;
        st.done = true;
      }
    },
    draw(ctx, Wd, H, st, p) {
      clear(ctx, Wd, H);
      const c = st.c;
      const xL = st.xL;
      const y1 = st.y1;
      const y2 = st.y2;
      const yMid = (y1 + y2) / 2;
      // 磁场符号 ⊙
      ctx.save();
      ctx.strokeStyle = "#a9bce0";
      ctx.fillStyle = "#8fa6cc";
      ctx.lineWidth = 1.2;
      for (let yy = y1 + 26; yy < y2 - 10; yy += 44) {
        for (let xx = xL + 42; xx < Wd - 34; xx += 48) {
          ctx.beginPath();
          ctx.arc(xx, yy, 5.2, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(xx, yy, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
      // 导轨
      ctx.strokeStyle = "#64748b";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(xL, y1);
      ctx.lineTo(Wd - 40, y1);
      ctx.moveTo(xL, y2);
      ctx.lineTo(Wd - 40, y2);
      ctx.stroke();
      // 左端电阻支路
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(xL, y1);
      ctx.lineTo(xL, yMid - 28);
      ctx.moveTo(xL, yMid + 28);
      ctx.lineTo(xL, y2);
      ctx.stroke();
      box(ctx, xL - 15, yMid - 28, 30, 56, 7, "#ffffff", "#475569", 2.6);
      text(ctx, "R", xL, yMid + 1, { size: 15, bold: true, color: C.ink, align: "center" });
      pill(ctx, "R = " + fmt(p.R, 1) + " Ω", xL + 14, yMid + 50, { size: 11.5, bg: "#ffffff", fg: C.muted, border: "transparent" });
      // 磁场标注
      pill(ctx, "B 垂直纸面向外 ⊙", xL + 46, y1 + 22, { size: 11.5, bg: "#ffffff", fg: C.blue, border: "#d7e2fb" });
      // 导体棒位置
      const frac = clamp(st.x / c.xTotal, 0, 1);
      const rx = st.rodX0 + frac * (st.rodXEnd - st.rodX0);
      // 安培力（向左）
      const I = (p.B * RL_L * st.v) / p.R;
      if (I > 0.02) {
        const fLen = 62 * clamp(st.v / p.v0, 0.18, 1);
        arrow(ctx, rx - 8, yMid, rx - 8 - fLen, yMid, C.purple, 2.8, 9);
        text(ctx, "F安 = BIL", rx - 8 - fLen / 2, yMid - 15, { size: 12, bold: true, color: C.purple, align: "center" });
      }
      // 电流方向（俯视回路：棒中向下 → 下轨向左 → 电阻向上 → 上轨向右）
      if (I > 0.02) {
        arrow(ctx, rx + 16, y1 + 34, rx + 16, y2 - 34, C.red, 2.4, 9);
        text(ctx, "I", rx + 26, yMid, { size: 12.5, bold: true, color: C.red });
        if (rx - 96 > xL + 22) {
          arrow(ctx, rx - 44, y1, rx - 92, y1, C.red, 2.3, 8);
          arrow(ctx, rx - 92, y2, rx - 44, y2, C.red, 2.3, 8);
        }
        arrow(ctx, xL - 24, yMid + 18, xL - 24, yMid - 18, C.red, 2.3, 8);
      }
      // 导体棒
      ctx.strokeStyle = "#b45309";
      ctx.lineWidth = 8;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(rx, y1 - 15);
      ctx.lineTo(rx, y2 + 15);
      ctx.stroke();
      dot(ctx, rx, y1 - 15, 5, "#f59e0b", "#b45309");
      dot(ctx, rx, y2 + 15, 5, "#f59e0b", "#b45309");
      text(ctx, "导体棒 m", rx, y1 - 32, { size: 12, bold: true, color: "#92400e", align: "center" });
      // 速度箭头
      if (st.v > 0.03) {
        const vLen = 20 + clamp((st.v / p.v0) * 56, 12, 56);
        arrow(ctx, rx + 14, y1 - 64, rx + 14 + vLen, y1 - 64, C.amber, 2.6, 9);
        text(ctx, "v = " + fmt(st.v, 2) + " m/s", Math.min(rx + 14 + vLen + 8, Wd - 96), y1 - 64, { size: 12, bold: true, color: C.amber });
      }
      // 顶部信息
      topInfo(ctx, [
        { t: "v₀ = " + fmt(p.v0, 1) + " m/s" },
        { t: "B = " + fmt(p.B, 2) + " T ⊙" },
        { t: "R = " + fmt(p.R, 1) + " Ω" },
        { t: st.done ? "已近似停止" : "向右减速（a 逐渐减小）", bg: st.done ? "#e6f6ec" : "#fff4df", fg: st.done ? "#157347" : "#b45309", border: "transparent" },
      ]);
      text(ctx, "E = BLv　I = BLv/R　F安 = B²L²v/R（向左）　v = v₀e^(−t/τ)　x总 = mRv₀/(B²L²)　Q总 = ½mv₀²", 16, H - 18, { size: 12, color: C.muted });
    },
    readouts(st, p) {
      const c = railCalc(p);
      const E = p.B * RL_L * st.v;
      const I = E / p.R;
      const F = p.B * I * RL_L;
      return [
        { k: "感应电动势 E = BLv", v: fmt(E, 3) + " V", hl: true },
        { k: "感应电流 I = E/R", v: fmt(I, 3) + " A", hl: true },
        { k: "安培力 F安 = BIL（向左）", v: fmt(F, 3) + " N" },
        { k: "棒的速度 v", v: fmt(st.v, 2) + " m/s" },
        { k: "位移 x / 总位移 x总", v: fmt(st.x, 2) + " / " + fmt(c.xTotal, 2) + " m" },
        { k: "总电荷 q总 = mv₀/(BL)", v: fmt(c.qTotal, 3) + " C" },
        { k: "总焦耳热 Q总 = ½mv₀²", v: fmt(c.QTotal, 3) + " J", hl: true },
        { k: "状态", v: st.done ? "已近似停止（v < 5% v₀）" : "减速运动（安培力做负功）" },
      ];
    },
  });

  // =====================================================================
  // 演示引擎：DOM、控件、动画循环
  // =====================================================================
  const qs = (sel) => document.querySelector(sel);
  let currentKey = "";
  let def = null;
  let params = {};
  let st = null;
  let playing = true;
  let speed = 1;
  let lastTs = 0;
  let readoutHtml = "";
  let readoutAcc = 0;
  let canvasW = 900;
  let canvasH = 440;
  let dpr = 1;
  let dirty = true;

  function measureCanvas(force) {
    const canvas = qs("#sim-canvas");
    if (!canvas) return false;
    const rect = canvas.getBoundingClientRect();
    let W = Math.round(rect.width);
    let H = Math.round(rect.height);
    if (!W || !H) {
      W = 900;
      H = 440;
    }
    const newDpr = Math.min(window.devicePixelRatio || 1, 2);
    const changed = W !== canvasW || H !== canvasH || newDpr !== dpr;
    if (changed || force) {
      canvasW = W;
      canvasH = H;
      dpr = newDpr;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    return changed;
  }

  function drawNow() {
    if (!def || !st) return;
    const canvas = qs("#sim-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    def.draw(ctx, canvasW, canvasH, st, params);
    const stage = qs("#sim-stage");
    if (stage) stage.classList.toggle("paused", !playing);
  }

  function renderReadouts(force) {
    if (!def || !st) return;
    const list = def.readouts ? def.readouts(st, params) : [];
    const html = list
      .map(
        (r) =>
          `<div class="readout ${r.hl ? "hl" : ""}"><span class="k">${esc(r.k)}</span><span class="v">${esc(r.v)}</span></div>`,
      )
      .join("");
    if (force || html !== readoutHtml) {
      const box = qs("#sim-readouts");
      if (box) box.innerHTML = html;
      readoutHtml = html;
    }
  }

  function stepDecimals(step) {
    const s = String(step === undefined ? 1 : step);
    return s.includes(".") ? s.split(".")[1].length : 0;
  }
  function fmtControlValue(c, v) {
    return Number(v).toFixed(stepDecimals(c.step)) + (c.unit || "");
  }

  function updatePlayBtn() {
    const btn = qs("#sim-play");
    if (btn) btn.textContent = playing ? "⏸ 暂停" : "▶ 继续";
    const stage = qs("#sim-stage");
    if (stage) stage.classList.toggle("paused", !playing);
  }

  function resetSim() {
    if (!def) return;
    measureCanvas(false);
    st = def.init(params, canvasW, canvasH);
    st._W = canvasW;
    st._H = canvasH;
    readoutHtml = "";
    dirty = true;
    drawNow();
    renderReadouts(true);
  }

  function buildControls() {
    const wrap = qs("#sim-controls");
    if (!wrap || !def) return;
    wrap.innerHTML = def.controls
      .map((c) => {
        if (c.type === "choice") {
          return `<div class="control control-wide">
            <div class="control-top"><span>${esc(c.label)}</span></div>
            <div class="choice-group" data-key="${esc(c.key)}" role="group" aria-label="${esc(c.label)}">
              ${c.choices
                .map(
                  (ch) =>
                    `<button type="button" class="choice-btn ${String(params[c.key]) === String(ch.value) ? "active" : ""}" data-choice="${esc(ch.value)}">${esc(ch.label)}</button>`,
                )
                .join("")}
            </div>
          </div>`;
        }
        return `<div class="control">
          <div class="control-top"><span>${esc(c.label)}</span><span class="val" data-val="${esc(c.key)}">${esc(fmtControlValue(c, params[c.key]))}</span></div>
          <input type="range" min="${c.min}" max="${c.max}" step="${c.step}" value="${params[c.key]}" data-key="${esc(c.key)}" aria-label="${esc(c.label)}" />
        </div>`;
      })
      .join("");
  }

  function open(key) {
    if (!registry[key]) key = ORDER[0];
    if (!key) return;
    currentKey = key;
    def = registry[key];
    document.querySelectorAll("#sim-list [data-sim]").forEach((b) => b.classList.toggle("active", b.getAttribute("data-sim") === key));
    const titleEl = qs("#sim-title");
    if (titleEl) titleEl.textContent = def.title;
    const descEl = qs("#sim-desc");
    if (descEl) descEl.textContent = def.desc;
    const taskEl = qs("#sim-task");
    if (taskEl) taskEl.innerHTML = "<b>试一试：</b>" + esc(def.task);
    params = {};
    def.controls.forEach((c) => {
      params[c.key] = c.value;
    });
    playing = true;
    speed = 1;
    const speedSel = qs("#sim-speed");
    if (speedSel) speedSel.value = "1";
    updatePlayBtn();
    buildControls();
    measureCanvas(true);
    resetSim();
  }

  function onShow() {
    if (!def) {
      open(currentKey || ORDER[0]);
      return;
    }
    measureCanvas(true);
    playing = true;
    updatePlayBtn();
    resetSim();
  }

  function bindSimEvents() {
    const list = qs("#sim-list");
    if (list) {
      list.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-sim]");
        if (btn) open(btn.getAttribute("data-sim"));
      });
    }
    const controls = qs("#sim-controls");
    if (controls) {
      controls.addEventListener("input", (e) => {
        const input = e.target.closest('input[type="range"][data-key]');
        if (!input || !def) return;
        const key = input.getAttribute("data-key");
        const c = def.controls.find((x) => x.key === key);
        params[key] = Number(input.value);
        const val = controls.querySelector('[data-val="' + key + '"]');
        if (val && c) val.textContent = fmtControlValue(c, params[key]);
        resetSim();
      });
      controls.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-choice]");
        if (!btn || !def) return;
        const group = btn.closest(".choice-group");
        if (!group) return;
        const key = group.getAttribute("data-key");
        params[key] = btn.getAttribute("data-choice");
        group.querySelectorAll("[data-choice]").forEach((b) => b.classList.toggle("active", b === btn));
        resetSim();
      });
    }
    const playBtn = qs("#sim-play");
    if (playBtn) {
      playBtn.addEventListener("click", () => {
        playing = !playing;
        updatePlayBtn();
        dirty = true;
      });
    }
    const resetBtn = qs("#sim-reset");
    if (resetBtn) resetBtn.addEventListener("click", () => resetSim());
    const speedSel = qs("#sim-speed");
    if (speedSel) {
      speedSel.addEventListener("change", () => {
        speed = Number(speedSel.value) || 1;
      });
    }
    const linkBtn = qs("#sim-link");
    if (linkBtn) {
      linkBtn.addEventListener("click", () => {
        if (def && def.modelId) location.hash = "#models/" + def.modelId;
      });
    }
    let resizeTimer = null;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        const view = qs("#view-sims");
        if (view && view.classList.contains("active") && def) resetSim();
      }, 140);
    });
  }

  function frame(ts) {
    requestAnimationFrame(frame);
    const view = qs("#view-sims");
    if (!view || !view.classList.contains("active") || !def || !st) {
      lastTs = ts;
      return;
    }
    const rawDt = lastTs ? Math.min(0.05, Math.max(0, (ts - lastTs) / 1000)) : 0;
    lastTs = ts;
    if (playing) {
      let rem = rawDt * speed;
      let guard = 0;
      while (rem > 1e-6 && guard++ < 50) {
        const h = Math.min(rem, 1 / 120);
        def.step(st, params, h);
        rem -= h;
      }
      dirty = true;
    }
    if (dirty) {
      drawNow();
      dirty = false;
    }
    readoutAcc += rawDt;
    if (playing && readoutAcc >= 0.07) {
      readoutAcc = 0;
      renderReadouts(false);
    }
  }

  function init() {
    const list = qs("#sim-list");
    if (!list) return;
    list.innerHTML = ORDER.map((key, i) => {
      const d = registry[key];
      const m = W.byId && W.byId.get(d.modelId);
      const cat = m && W.catName ? W.catName(m.category).split(" ")[0] : "";
      const nm = (W.SIM_NAMES && W.SIM_NAMES[key]) || d.title;
      return `<button type="button" class="sim-item" data-sim="${esc(key)}">
        <span class="num">${String(i + 1).padStart(2, "0")}</span>
        <span><span class="name">${esc(nm)}</span><br><span class="cat">${esc(cat)}</span></span>
      </button>`;
    }).join("");
    bindSimEvents();
    open(ORDER[0]);
    requestAnimationFrame(frame);
  }

  sims.open = open;
  sims.onShow = onShow;
  sims.init = init;
  sims.keys = ORDER.slice();
  sims.current = function () {
    return currentKey;
  };
})();
