/* 物理模型教练 · 主程序：路由、模型卡片库、进度、AI 教练提示词 */
(function () {
  "use strict";

  const W = (window.WULI = window.WULI || {});
  const DATA = window.WULI_DATA || { generatedAt: "", categories: [], models: [], identify: [] };
  W.data = DATA;

  const SIM_NAMES = {
    incline: "斜面下滑",
    projectile: "平抛运动",
    turntable: "水平转盘",
    "vertical-circle": "竖直圆周（轻绳）",
    collision: "一维碰撞",
    conveyor: "传送带",
    "block-plank": "板块相对滑动",
    efield: "电场加速与偏转",
    bfield: "磁场中的圆周运动",
    rail: "电磁感应单杆",
  };
  W.SIM_NAMES = SIM_NAMES;

  W.byId = new Map(DATA.models.map((m) => [m.id, m]));
  W.catById = new Map(DATA.categories.map((c) => [c.id, c]));

  // ---------- 小工具 ----------
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const esc = (s) =>
    String(s === undefined || s === null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const norm = (s) => String(s || "").toLowerCase().replace(/[\s·・\-_—()（）【】\[\]「」《》"'“”‘’]/g, "");
  const stars = (n) => "★".repeat(n) + "☆".repeat(Math.max(0, 3 - n));
  W.esc = esc;

  function catName(id) {
    const c = W.catById.get(id);
    return c ? c.name : id;
  }
  W.catName = catName;

  const LEVEL_TEXT = { 1: "L1 认得出来", 2: "L2 会套用", 3: "L3 能讲清" };
  W.LEVEL_TEXT = LEVEL_TEXT;

  let toastTimer = null;
  W.toast = function (msg) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
  };

  // ---------- 本地进度 ----------
  const STORAGE_KEY = "wuli.web.progress.v1";
  let memoryProgress = null;

  function freshProgress() {
    return { learned: {}, identify: { attempts: 0, correct: 0, wrongModels: {}, history: [] }, updatedAt: new Date().toISOString() };
  }
  function normalizeProgress(raw) {
    const p = freshProgress();
    if (!raw || typeof raw !== "object") return p;
    if (raw.learned && typeof raw.learned === "object") {
      for (const [id, v] of Object.entries(raw.learned)) {
        if (!W.byId.has(id) || !v) continue;
        const level = Number(v.level);
        if ([1, 2, 3].includes(level)) p.learned[id] = { level, note: typeof v.note === "string" ? v.note : "", at: v.at || new Date().toISOString() };
      }
    }
    if (raw.identify && typeof raw.identify === "object") {
      p.identify.attempts = Math.max(0, Number(raw.identify.attempts) || 0);
      p.identify.correct = Math.max(0, Math.min(p.identify.attempts, Number(raw.identify.correct) || 0));
      if (raw.identify.wrongModels && typeof raw.identify.wrongModels === "object") {
        for (const [id, n] of Object.entries(raw.identify.wrongModels)) if (W.byId.has(id) && Number(n) > 0) p.identify.wrongModels[id] = Number(n);
      }
      if (Array.isArray(raw.identify.history)) p.identify.history = raw.identify.history.slice(-30);
    }
    if (raw.updatedAt) p.updatedAt = raw.updatedAt;
    return p;
  }
  function loadProgress() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      return raw ? normalizeProgress(JSON.parse(raw)) : freshProgress();
    } catch (e) {
      return memoryProgress || freshProgress();
    }
  }
  W.progress = loadProgress();
  W.saveProgress = function () {
    W.progress.updatedAt = new Date().toISOString();
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(W.progress));
    } catch (e) {
      memoryProgress = JSON.parse(JSON.stringify(W.progress));
    }
  };
  W.reloadProgress = function () {
    W.progress = loadProgress();
  };
  W.markLearned = function (id, level) {
    if (!W.byId.has(id)) return;
    const cur = W.progress.learned[id];
    if (cur && cur.level === level) {
      delete W.progress.learned[id];
      W.toast("已取消「" + W.byId.get(id).name + "」的掌握标记");
    } else {
      W.progress.learned[id] = { level, note: cur ? cur.note || "" : "", at: new Date().toISOString() };
      W.toast("已标记：" + W.byId.get(id).name + " → " + LEVEL_TEXT[level]);
    }
    W.saveProgress();
    renderSidebar();
    renderDetail(W.state.selectedModel);
    updateProgressBadges();
    if (W.state.tab === "progress") renderProgress();
  };
  W.captureQuizResult = function (question, chosenId, correct) {
    const id = W.progress.identify;
    id.attempts += 1;
    if (correct) {
      id.correct += 1;
      id.wrongModels[question.model] = Math.max(0, (id.wrongModels[question.model] || 0) - 1);
      if (id.wrongModels[question.model] === 0) delete id.wrongModels[question.model];
    } else {
      id.wrongModels[question.model] = (id.wrongModels[question.model] || 0) + 1;
    }
    id.history.push({ qid: question.id, model: question.model, chosen: chosenId, correct, at: new Date().toISOString() });
    if (id.history.length > 30) id.history = id.history.slice(-30);
    W.saveProgress();
    W.updateIdBadges();
  };

  // ---------- 状态与路由 ----------
  const state = (W.state = { tab: "models", category: "all", query: "", selectedModel: null });
  const TABS = ["models", "identify", "sims", "progress", "ai"];

  function selectModel(id, opts) {
    if (!W.byId.has(id)) return;
    state.selectedModel = id;
    if (opts && opts.updateHash) history.replaceState(null, "", "#models/" + encodeURIComponent(id));
    renderSidebar();
    renderDetail(id);
    const detail = $("#model-detail");
    if (detail && opts && opts.scroll) detail.scrollIntoView({ block: "start", behavior: "smooth" });
  }
  W.selectModel = selectModel;

  function showTab(tab) {
    if (!TABS.includes(tab)) tab = "models";
    state.tab = tab;
    $$(".tab").forEach((a) => a.classList.toggle("active", a.dataset.tab === tab));
    $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + tab));
    if (tab === "models") {
      if (!state.selectedModel) state.selectedModel = DATA.models[0] ? DATA.models[0].id : null;
      renderSidebar();
      renderDetail(state.selectedModel);
    } else if (tab === "identify") {
      if (W.identify) W.identify.onShow();
    } else if (tab === "sims") {
      if (W.sims) W.sims.onShow();
    } else if (tab === "progress") {
      W.reloadProgress();
      renderProgress();
    } else if (tab === "ai") {
      updatePromptPreview();
    }
  }
  W.showTab = showTab;

  function routeFromHash() {
    const raw = (location.hash || "").replace(/^#/, "");
    const parts = raw.split("/");
    const tab = TABS.includes(parts[0]) ? parts[0] : "models";
    const arg = parts[1] ? decodeURIComponent(parts.slice(1).join("/")) : "";
    if (!raw || !TABS.includes(parts[0])) {
      history.replaceState(null, "", "#models" + (state.selectedModel ? "/" + state.selectedModel : ""));
    }
    if (tab === "models") {
      if (arg && W.byId.has(arg)) state.selectedModel = arg;
      if (!state.selectedModel && DATA.models[0]) state.selectedModel = DATA.models[0].id;
      showTab("models");
    } else if (tab === "sims") {
      showTab("sims");
      if (arg && W.sims) W.sims.open(arg);
    } else {
      showTab(tab);
    }
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  // ---------- 模型库 ----------
  function filteredModels() {
    const q = norm(state.query);
    return DATA.models.filter((m) => {
      if (state.category !== "all" && m.category !== state.category) return false;
      if (!q) return true;
      const hay = [m.id, m.name, m.en || "", ...(m.aliases || []), ...(m.tags || []), m.summary, m.chapter, ...(m.recognize || [])];
      return hay.some((t) => norm(t).includes(q));
    });
  }

  function renderChips() {
    const wrap = $("#category-chips");
    if (!wrap) return;
    const counts = {};
    DATA.models.forEach((m) => (counts[m.category] = (counts[m.category] || 0) + 1));
    wrap.innerHTML =
      `<button class="chip ${state.category === "all" ? "active" : ""}" data-cat="all" type="button">全部 ${DATA.models.length}</button>` +
      DATA.categories
        .map(
          (c) =>
            `<button class="chip ${state.category === c.id ? "active" : ""}" data-cat="${esc(c.id)}" type="button">${esc(c.icon)} ${esc(c.name.split(" ")[0])} ${counts[c.id] || 0}</button>`,
        )
        .join("");
  }

  function renderSidebar() {
    const list = $("#model-list");
    const countEl = $("#model-count");
    if (!list) return;
    const listModels = filteredModels();
    if (!listModels.length) {
      list.innerHTML = `<div class="empty"><div class="big">🔎</div>没有匹配的模型<br><span class="small">试试「斜面」「动量」「洛伦兹力」或清空搜索</span></div>`;
    } else {
      list.innerHTML = listModels
        .map((m) => {
          const learned = W.progress.learned[m.id];
          return `<button type="button" class="model-item ${state.selectedModel === m.id ? "active" : ""}" data-model="${esc(m.id)}">
            <span class="model-item-top">
              <span class="model-item-name">${esc(m.name)}</span>
              ${learned ? `<span class="badge teal" title="已标记 ${LEVEL_TEXT[learned.level]}">L${learned.level}</span>` : ""}
              <span class="dots" title="难度 ${m.difficulty}/3">${stars(m.difficulty)}</span>
            </span>
            <span class="model-item-sum">${esc(m.summary)}</span>
          </button>`;
        })
        .join("");
    }
    if (countEl) countEl.textContent = `显示 ${listModels.length} / ${DATA.models.length} 个模型 · 已学 ${Object.keys(W.progress.learned).length} 个`;
  }

  function renderDetail(id) {
    const el = $("#model-detail");
    if (!el) return;
    const m = id ? W.byId.get(id) : null;
    if (!m) {
      el.innerHTML = `<div class="empty"><div class="big">👈</div>从左侧选择一个模型开始学习</div>`;
      return;
    }
    const learned = W.progress.learned[m.id];
    const simName = m.sim ? SIM_NAMES[m.sim] || m.sim : "";
    const meta = [
      `<span class="badge blue">${esc((W.catById.get(m.category) || {}).icon || "")} ${esc(catName(m.category))}</span>`,
      `<span class="badge">${esc(m.chapter)}</span>`,
      `<span class="badge amber" title="难度">${stars(m.difficulty)}</span>`,
      ...(m.tags || []).map((t) => `<span class="badge">#${esc(t)}</span>`),
    ].join("");

    const eqs = (m.equations || [])
      .map(
        (eq) => `<div class="eq-item">
          <div class="eq-label">${esc(eq.label)}</div>
          <div><div class="eq-formula">${esc(eq.formula)}</div>${eq.note ? `<div class="eq-note">${esc(eq.note)}</div>` : ""}</div>
        </div>`,
      )
      .join("");
    const variants = (m.variants || []).map((v) => `<div class="variant-item"><b>${esc(v.name)}</b>：<span>${esc(v.note)}</span></div>`).join("");
    const related = (m.related || [])
      .filter((rid) => W.byId.has(rid))
      .map((rid) => `<button type="button" class="related-btn" data-goto-model="${esc(rid)}">🔗 ${esc(W.byId.get(rid).name)}</button>`)
      .join("");

    el.innerHTML = `
      <div class="card-head">
        <div class="card-title">
          <h2>${esc(m.name)}</h2>
          <div class="en">${esc(m.en || "")}${m.en ? " · " : ""}<code class="inline">${esc(m.id)}</code></div>
          <div class="card-meta">${meta}</div>
        </div>
        <div class="btn-row">
          ${m.sim ? `<button type="button" class="btn teal" data-open-sim="${esc(m.sim)}">🎬 打开演示：${esc(simName)}</button>` : ""}
        </div>
      </div>
      <div class="summary-box"><span class="label">一句话本质</span>${esc(m.summary)}</div>
      <div class="card-actions">
        <span class="small muted">我的掌握程度：</span>
        ${[1, 2, 3]
          .map(
            (lv) =>
              `<button type="button" class="btn sm level-btn ${learned && learned.level === lv ? "on" : ""}" data-level="${lv}" title="${
                learned && learned.level === lv ? "再点一次取消标记" : "点击标记"
              }">${LEVEL_TEXT[lv]}</button>`,
          )
          .join("")}
        ${learned ? `<span class="badge green">已记录 · ${new Date(learned.at).toLocaleDateString("zh-CN")}</span>` : `<span class="tiny muted">进度只保存在本浏览器，可随时修改</span>`}
      </div>

      <div class="section">
        <div class="section-title"><span class="ico">🎯</span>识别特征（题眼）<span class="hint">题目里出现这些信号，就该想到它</span></div>
        <ul class="bullet-list">${(m.recognize || []).map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
      </div>

      <div class="section">
        <div class="section-title"><span class="ico">💡</span>物理本质</div>
        <p class="essence-text">${esc(m.essence)}</p>
      </div>

      <div class="section">
        <div class="section-title"><span class="ico">📐</span>核心规律</div>
        <ul class="bullet-list law">${(m.laws || []).map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
      </div>

      <div class="section">
        <div class="section-title"><span class="ico">🧮</span>核心方程<span class="hint">先理解每个符号和适用条件，再记公式</span></div>
        <div class="eq-list">${eqs}</div>
      </div>

      <div class="section">
        <div class="section-title"><span class="ico">🪜</span>标准解题步骤</div>
        <ol class="steps">${(m.steps || []).map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
      </div>

      <div class="section">
        <div class="section-title"><span class="ico">🔀</span>变式与易错点</div>
        <div class="two-col">
          <div class="mini-panel">
            <h4>🔀 常见变式</h4>
            <div class="variant-list">${variants}</div>
          </div>
          <div class="mini-panel">
            <h4>⚠️ 易错点</h4>
            <ul class="bullet-list warn">${(m.pitfalls || []).map((p) => `<li>${esc(p)}</li>`).join("")}</ul>
          </div>
        </div>
      </div>

      <div class="section">
        <div class="section-title"><span class="ico">📝</span>典型例题<span class="hint">先自己列式，再看解析</span></div>
        <div class="example-box">
          <div class="example-q"><span class="tag">题目</span>${esc(m.example.question)}</div>
          <div class="example-body" id="example-body">
            <div class="small muted" style="font-weight:700;margin-bottom:4px">解析</div>
            <div>${esc(m.example.solution)}</div>
            <div class="example-answer">答案：${esc(m.example.answer)}</div>
          </div>
          <div style="padding:10px 16px;border-top:1px solid var(--line)">
            <button type="button" class="btn sm" data-toggle-example>👀 显示解析与答案</button>
          </div>
        </div>
      </div>

      ${related ? `<div class="section"><div class="section-title"><span class="ico">🔗</span>关联模型<span class="hint">对比着学，识别更准</span></div><div class="related-row">${related}</div></div>` : ""}
    `;
  }

  // ---------- 进度页 ----------
  function renderProgress() {
    const root = $("#progress-root");
    if (!root) return;
    const p = W.progress;
    const learnedIds = Object.keys(p.learned).filter((id) => W.byId.has(id));
    const l2plus = learnedIds.filter((id) => p.learned[id].level >= 2).length;
    const l3 = learnedIds.filter((id) => p.learned[id].level === 3).length;
    const attempts = p.identify.attempts;
    const acc = attempts ? Math.round((p.identify.correct / attempts) * 100) : 0;
    const weak = Object.entries(p.identify.wrongModels)
      .filter(([id]) => W.byId.has(id))
      .sort((a, b) => b[1] - a[1]);
    const hist = [...p.identify.history].reverse().slice(0, 8);

    let learnedHtml = "";
    for (const c of DATA.categories) {
      const own = learnedIds.filter((id) => W.byId.get(id).category === c.id);
      if (!own.length) continue;
      learnedHtml += `<div class="small muted" style="font-weight:700;margin:12px 0 6px">${esc(c.icon)} ${esc(c.name)}</div>`;
      for (const id of own.sort((a, b) => p.learned[b].level - p.learned[a].level)) {
        const m = W.byId.get(id);
        const lv = p.learned[id].level;
        learnedHtml += `<div class="progress-item">
          <span class="nm">${esc(m.name)}</span>
          <span class="badge ${lv >= 3 ? "teal" : lv === 2 ? "blue" : ""}">${LEVEL_TEXT[lv]}</span>
          <span class="lvls" title="掌握等级">${[1, 2, 3].map((n) => `<i class="lvl-dot ${n <= lv ? "on" : ""}"></i>`).join("")}</span>
          <button type="button" class="btn sm" data-goto-model="${esc(id)}">复习</button>
        </div>`;
      }
    }
    if (!learnedHtml) {
      learnedHtml = `<div class="empty"><div class="big">📚</div>还没有标记已学模型<br><span class="small">到「模型卡片」页点 L1 / L2 / L3 标记，或让 AI 教练讲完后自动记录。</span></div>`;
    }

    let weakHtml = weak.length
      ? weak
          .map(
            ([id, n]) =>
              `<div class="weak-row"><button type="button" class="related-btn" data-goto-model="${esc(id)}">${esc(W.byId.get(id).name)}</button><span class="badge red">答错相关 ${n} 次</span></div>`,
          )
          .join("")
      : `<p class="small muted">还没有识别错题记录。去「识别训练」做一组题，系统会自动统计你的易混模型。</p>`;

    const histHtml = hist.length
      ? hist
          .map((h) => {
            const m = W.byId.get(h.model);
            return `<div class="weak-row"><span>${h.correct ? "✅" : "❌"} ${esc(m ? m.name : h.model)}</span><span class="tiny muted">${new Date(h.at).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span></div>`;
          })
          .join("")
      : `<p class="small muted">暂无答题记录。</p>`;

    root.innerHTML = `
      <div class="stats-row">
        <div class="panel stat-card"><div class="k">已标记模型</div><div class="v">${learnedIds.length}<small> / ${DATA.models.length}</small></div></div>
        <div class="panel stat-card"><div class="k">会套用及以上（L2+）</div><div class="v">${l2plus}<small> 个</small></div></div>
        <div class="panel stat-card"><div class="k">识别训练正确率</div><div class="v">${attempts ? acc + "<small>%</small>" : "—"}</div></div>
        <div class="panel stat-card"><div class="k">识别训练次数</div><div class="v">${attempts}<small> 题</small></div></div>
      </div>
      <div class="progress-grid">
        <div class="panel panel-pad">
          <div class="section-title" style="margin-top:0"><span class="ico">🗂️</span>模型掌握清单<span class="hint">L1 认得出来 · L2 会套用 · L3 能讲清</span></div>
          ${learnedHtml}
          <div class="legend"><span>小圆点：● 达到的等级</span><span>共 ${l3} 个模型达到 L3</span></div>
        </div>
        <div style="display:grid;gap:16px">
          <div class="panel panel-pad">
            <div class="section-title" style="margin-top:0"><span class="ico">🎯</span>识别薄弱模型</div>
            ${weakHtml}
          </div>
          <div class="panel panel-pad">
            <div class="section-title" style="margin-top:0"><span class="ico">🕘</span>最近识别记录</div>
            ${histHtml}
          </div>
          <div class="sim-task" style="margin-top:0"><b>建议：</b>先到「识别训练」把答错题目的题眼读一遍，再回到卡片页对照模型卡，最后用「互动演示」亲手拖一拖参数。</div>
        </div>
      </div>
    `;
  }

  function updateProgressBadges() {
    const p = W.progress;
    const attempts = p.identify.attempts;
    const accEl = $("#id-badge-acc");
    if (accEl) accEl.textContent = attempts ? `正确率 ${Math.round((p.identify.correct / attempts) * 100)}%` : "正确率 —";
  }
  W.updateIdBadges = function () {
    updateProgressBadges();
    const el = $("#id-badge-streak");
    if (el && W.identify && typeof W.identify.getStreak === "function") el.textContent = `连击 ${W.identify.getStreak()}`;
  };

  // ---------- AI 教练页 ----------
  function fillPromptModels() {
    const modeSel = $("#prompt-mode");
    const modelSel = $("#prompt-model");
    if (!modeSel || !modelSel) return;
    const mode = modeSel.value;
    if (mode === "identify") {
      modelSel.innerHTML =
        `<option value="all">全部模型（随机混合）</option>` +
        DATA.categories.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("");
    } else if (mode === "progress") {
      modelSel.innerHTML = `<option value="all">全部模型</option>`;
      modelSel.disabled = true;
    } else if (mode === "solve") {
      modelSel.innerHTML = `<option value="all">不需要选择（把题目截图一起发来即可）</option>`;
      modelSel.disabled = true;
    } else {
      modelSel.disabled = false;
      modelSel.innerHTML = DATA.models.map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join("");
    }
    updatePromptPreview();
  }
  function buildPrompt() {
    const mode = ($("#prompt-mode") || {}).value || "teach";
    const val = ($("#prompt-model") || {}).value || DATA.models[0]?.id || "";
    const m = W.byId.get(val);
    if (mode === "identify") {
      const scope = val === "all" ? "" : `（分类：${(W.catById.get(val) || {}).name || val}）`;
      return `我想做高中物理「模型识别训练」${scope}，共 5 题。请用 wuli_identify 取题并用 quiz 一次出一道，我答完后讲评题眼，并用 wuli_progress 记录结果。`;
    }
    if (mode === "progress") {
      return `请调用 wuli_progress（action: get）查看我的高中物理模型学习进度，告诉我哪些模型已掌握、哪些识别薄弱，并给出下一步学习建议。`;
    }
    if (mode === "solve") {
      return `我在这条消息里附了一道物理题的截图，请按「题目截图解题」流程帮我解：先逐字转录题干（看不清的地方先说明），再用 wuli_catalog 定位模型并调用对应的 wuli_card，然后按卡片的标准步骤和核心方程规范解答、检验结果；最后调用 wuli_solution 把解题过程生成为交互式解题网页并在浏览器打开，把网页链接（或文件路径）和简短导读发给我。如果你看不到图片，请先告诉我。`;
    }
    const name = m ? m.name : val;
    if (mode === "example") {
      return `请用 wuli_card 读取「${name}」的模型卡片，把里面的典型例题先只给我题目（不要泄露解析和答案）；如果这道题涉及图示（如图、图甲、装置图、电路图、图像等），先用 wuli_question 生成带图的题目卡（figures 传内联 SVG 或图片路径）并把题目卡链接发给我，不能只写「如图所示」。我作答后，先批改、讲评并记录进度，再调用 wuli_solution 把这道典型例题生成交互式解题网页作为解答（figures 带上同一组题图），把链接（或文件路径）和简短导读发给我。`;
    }
    return `请用物理模型教练的方式教我「${name}」：先用 wuli_progress 看我的历史进度，再用 quiz 探测我的水平；然后按模型卡片一步步讲解（识别特征 → 为什么 → 标准步骤 → 例题 → 变式与易错点），每步用 quiz 检查，最后记录掌握等级。讲解中出的典型例题、变式题和随堂计算题，在我作答或表示不会后，请调用 wuli_solution 生成交互式解题网页作为解答；出的题如果涉及图示（如图、图甲、装置图、电路图、图像等），必须先用 wuli_question 生成带图的题目卡再出题，解答网页也要用 figures 带同一组题图，不能只写「如图所示」。`;
  }
  function updatePromptPreview() {
    const el = $("#prompt-preview");
    if (el) el.textContent = buildPrompt();
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    }
    return Promise.resolve(fallbackCopy(text));
  }
  function fallbackCopy(text) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
    } catch (e) {
      /* ignore */
    }
    document.body.removeChild(ta);
  }

  // ---------- 事件绑定与启动 ----------
  function bindEvents() {
    // 顶栏导航交给 hashchange；但点击当前 tab 时强制重新路由
    $$(".tab").forEach((a) => {
      a.addEventListener("click", (e) => {
        if (location.hash === a.getAttribute("href")) {
          e.preventDefault();
          routeFromHash();
        }
      });
    });

    // 模型列表
    $("#model-list").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-model]");
      if (btn) selectModel(btn.dataset.model, { updateHash: true });
    });
    $("#category-chips").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-cat]");
      if (!btn) return;
      state.category = btn.dataset.cat;
      renderChips();
      renderSidebar();
      const list = filteredModels();
      if (list.length && !list.some((m) => m.id === state.selectedModel)) {
        selectModel(list[0].id, { updateHash: true });
      }
    });
    $("#model-search").addEventListener("input", (e) => {
      state.query = e.target.value.trim();
      renderSidebar();
      const list = filteredModels();
      if (list.length && !list.some((m) => m.id === state.selectedModel)) {
        selectModel(list[0].id, { updateHash: true });
      }
    });

    // 详情区事件委托
    $("#model-detail").addEventListener("click", (e) => {
      const rel = e.target.closest("[data-goto-model]");
      if (rel) {
        selectModel(rel.dataset.gotoModel, { updateHash: true, scroll: true });
        return;
      }
      const sim = e.target.closest("[data-open-sim]");
      if (sim) {
        location.hash = "#sims/" + sim.dataset.openSim;
        return;
      }
      const lvl = e.target.closest("[data-level]");
      if (lvl && state.selectedModel) {
        W.markLearned(state.selectedModel, Number(lvl.dataset.level));
        return;
      }
      const tog = e.target.closest("[data-toggle-example]");
      if (tog) {
        const body = $("#example-body");
        if (!body) return;
        const open = body.classList.toggle("open");
        tog.textContent = open ? "🙈 收起解析与答案" : "👀 显示解析与答案";
      }
    });

    // 进度页
    $("#progress-root").addEventListener("click", (e) => {
      const rel = e.target.closest("[data-goto-model]");
      if (rel) {
        state.selectedModel = rel.dataset.gotoModel;
        location.hash = "#models/" + rel.dataset.gotoModel;
      }
    });
    $("#progress-export").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(W.progress, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "wuli-progress-web.json";
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        URL.revokeObjectURL(a.href);
        a.remove();
      }, 500);
      W.toast("已导出网页学习进度");
    });
    $("#progress-reset").addEventListener("click", () => {
      if (!window.confirm("确定清空网页端的模型掌握标记和识别训练记录吗？（不会影响 AI 教练的进度文件）")) return;
      W.progress = freshProgress();
      W.saveProgress();
      renderSidebar();
      renderProgress();
      if (W.identify) W.identify.refreshBadges();
      if (state.tab === "models") renderDetail(state.selectedModel);
      W.toast("网页学习进度已清空");
    });

    // AI 页
    $("#prompt-mode").addEventListener("change", fillPromptModels);
    $("#prompt-model").addEventListener("change", updatePromptPreview);
    $("#prompt-copy").addEventListener("click", () => {
      copyText(buildPrompt()).then(() => W.toast("提示词已复制，去 OpenCode 粘贴给教练吧"));
    });
  }

  function init() {
    const counts = { m: DATA.models.length, q: DATA.identify.length, s: Object.keys(SIM_NAMES).length };
    const sm = $("#stat-models"), sq = $("#stat-questions"), ss = $("#stat-sims");
    if (sm) sm.textContent = counts.m + " 个模型";
    if (sq) sq.textContent = counts.q + " 道识别题";
    if (ss) ss.textContent = counts.s + " 个互动演示";
    const stamp = $("#footer-stamp");
    if (stamp && DATA.generatedAt) stamp.textContent = "模型库同步于 " + new Date(DATA.generatedAt).toLocaleString("zh-CN");
    renderChips();
    bindEvents();
    fillPromptModels();
    if (W.identify) W.identify.init();
    if (W.sims) W.sims.init();
    routeFromHash();
    window.addEventListener("hashchange", routeFromHash);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
