/* 模型识别训练：先判断用哪个模型，再看题眼讲评 */
(function () {
  "use strict";

  const W = (window.WULI = window.WULI || {});
  const $ = (sel) => document.querySelector(sel);
  const esc = (s) => W.esc(s);

  function shuffle(items) {
    const a = items.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  }
  function optionName(id) {
    const m = W.byId.get(id);
    return m ? m.name : id;
  }

  const state = {
    phase: "idle", // idle | playing | done
    category: "all",
    count: 5,
    queue: [],
    index: 0,
    answered: false,
    chosen: null,
    correctCount: 0,
    streak: 0,
    maxStreak: 0,
    wrong: [],
  };

  function poolFor(category) {
    const all = W.data.identify || [];
    return category === "all" ? all : all.filter((q) => (W.byId.get(q.model) || {}).category === category);
  }

  function setupCounts() {
    const total = (W.data.identify || []).length;
    const res = { all: total };
    for (const c of W.data.categories) res[c.id] = poolFor(c.id).length;
    return res;
  }

  function renderSetup() {
    const root = $("#quiz-root");
    if (!root) return;
    const counts = setupCounts();
    const p = W.progress.identify;
    const acc = p.attempts ? Math.round((p.correct / p.attempts) * 100) + "%" : "—";
    const catOptions = [{ id: "all", icon: "🧠", name: "全部模型", desc: `混合抽取 · ${counts.all} 道题` }].concat(
      W.data.categories.map((c) => ({ id: c.id, icon: c.icon, name: c.name, desc: `${counts[c.id]} 道题` })),
    );
    root.innerHTML = `
      <div class="panel quiz-card">
        <div class="section-title" style="margin-top:0"><span class="ico">🎯</span>选择训练范围<span class="hint">题目会随机抽取，选项顺序也会打乱</span></div>
        <p class="small muted">每道题只问一件事：这道题该用哪个模型？先识别，再动笔——这是解物理题最关键的第一步。</p>
        <div class="setup-grid">
          ${catOptions
            .map(
              (c) => `<button type="button" class="setup-option ${state.category === c.id ? "active" : ""}" data-action="category" data-cat="${esc(c.id)}">
                <b>${esc(c.icon)} ${esc(c.name)}</b><span>${esc(c.desc)}</span>
              </button>`,
            )
            .join("")}
        </div>
        <div class="section-title"><span class="ico">🔢</span>本组题量</div>
        <div class="btn-row">
          ${[5, 10]
            .map((n) => `<button type="button" class="btn ${state.count === n ? "primary" : ""}" data-action="count" data-count="${n}">${n} 题</button>`)
            .join("")}
          <span class="small muted">当前范围可用 ${counts[state.category] || 0} 道题</span>
        </div>
        <div class="btn-row" style="margin-top:18px">
          <button type="button" class="btn primary" data-action="start" ${(counts[state.category] || 0) === 0 ? "disabled" : ""}>开始识别训练 →</button>
        </div>
        <div class="stats-row" style="margin:18px 0 0;grid-template-columns:repeat(3,1fr)">
          <div class="result-cell"><span class="tiny muted">累计答题</span><b>${p.attempts}</b></div>
          <div class="result-cell"><span class="tiny muted">累计答对</span><b>${p.correct}</b></div>
          <div class="result-cell"><span class="tiny muted">累计正确率</span><b>${acc}</b></div>
        </div>
      </div>
      <div class="panel quiz-card" style="margin-top:16px">
        <div class="section-title" style="margin-top:0"><span class="ico">💡</span>识别小技巧</div>
        <ul class="bullet-list">
          <li>先找「研究对象和过程」：是单个物体、两个物体，还是场中的带电粒子？</li>
          <li>再找「关键词」：恰好、缓慢、足够长、共速、垂直射入、接电源/断开电源……每个词都指向一个临界或约束。</li>
          <li>最后问「用哪条规律最省事」：牛顿定律、能量、动量、还是几何关系？</li>
        </ul>
      </div>
    `;
  }

  function startRound() {
    const pool = poolFor(state.category);
    const n = Math.min(state.count, pool.length);
    state.queue = shuffle(pool).slice(0, n);
    state.index = 0;
    state.answered = false;
    state.chosen = null;
    state.correctCount = 0;
    state.streak = 0;
    state.maxStreak = 0;
    state.wrong = [];
    state.phase = "playing";
    W.updateIdBadges();
    renderQuestion();
  }

  function renderQuestion() {
    const root = $("#quiz-root");
    const q = state.queue[state.index];
    if (!q) return renderResult();
    const letters = ["A", "B", "C", "D", "E", "F"];
    const answered = state.answered;
    const correctName = optionName(q.model);
    let optionsHtml = "";
    q.options.forEach((optId, i) => {
      let cls = "";
      if (answered) {
        if (optId === q.model) cls = "correct";
        else if (optId === state.chosen) cls = "wrong";
      }
      optionsHtml += `<button type="button" class="option-btn ${cls}" data-action="answer" data-opt="${esc(optId)}" ${answered ? "disabled" : ""}>
        <span class="letter">${letters[i]}</span><span>${esc(optionName(optId))}</span>
      </button>`;
    });
    const p = W.progress.identify;
    const acc = p.attempts ? Math.round((p.correct / p.attempts) * 100) + "%" : "—";
    const isCorrect = answered && state.chosen === q.model;
    const feedback = answered
      ? `<div class="feedback ${isCorrect ? "ok" : "bad"}" aria-live="polite">
          <h4>${isCorrect ? "✅ 识别正确！" : "❌ 再想想题眼"}　<span class="small" style="font-weight:600">正确答案：${esc(correctName)}${isCorrect ? "" : "（你选了：" + esc(optionName(state.chosen)) + "）"}</span></h4>
          <div class="small" style="font-weight:700;margin-top:6px">题眼</div>
          <ul class="cues small">${(q.cues || []).map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
          <div class="small" style="margin-top:8px"><b>为什么不是别的：</b>${esc(q.explanation)}</div>
        </div>
        <div class="btn-row" style="margin-top:14px;justify-content:flex-end">
          <button type="button" class="btn primary" data-action="next">${state.index + 1 >= state.queue.length ? "查看本组结果 →" : "下一题 →"}</button>
        </div>`
      : "";
    root.innerHTML = `
      <div class="quiz-top">
        <span class="badge blue">第 ${state.index + 1} / ${state.queue.length} 题</span>
        <div class="progress-bar" aria-hidden="true"><i style="width:${((state.index + (answered ? 1 : 0)) / state.queue.length) * 100}%"></i></div>
        <span class="badge green">本组答对 ${state.correctCount}</span>
        <span class="badge amber">连击 ${state.streak}</span>
        <span class="badge">累计正确率 ${acc}</span>
      </div>
      <div class="panel quiz-card">
        <div class="small muted" style="font-weight:700;letter-spacing:0.04em">这主要是什么模型？</div>
        <div class="quiz-scenario">${esc(q.scenario)}</div>
        <div class="quiz-options" role="group" aria-label="选项">${optionsHtml}</div>
        ${feedback}
        ${answered ? "" : `<p class="tiny muted" style="margin-top:12px">先识别模型，再想方程——选完后会给出题眼和解析。</p>`}
      </div>
    `;
  }

  function answer(optId) {
    if (state.phase !== "playing" || state.answered) return;
    const q = state.queue[state.index];
    const correct = optId === q.model;
    state.answered = true;
    state.chosen = optId;
    if (correct) {
      state.correctCount += 1;
      state.streak += 1;
      state.maxStreak = Math.max(state.maxStreak, state.streak);
    } else {
      state.streak = 0;
      state.wrong.push({ q, chosen: optId });
    }
    W.captureQuizResult(q, optId, correct);
    W.updateIdBadges();
    renderQuestion();
  }

  function next() {
    if (!state.answered) return;
    state.index += 1;
    state.answered = false;
    state.chosen = null;
    if (state.index >= state.queue.length) {
      state.phase = "done";
      renderResult();
    } else {
      renderQuestion();
    }
  }

  function renderResult() {
    const root = $("#quiz-root");
    const total = state.queue.length;
    const wrongCount = state.wrong.length;
    const acc = total ? Math.round((state.correctCount / total) * 100) : 0;
    const verdict =
      acc === 100 ? "满分！识别模型已经形成条件反射了。" : acc >= 80 ? "很棒！个别题眼再补一下就更稳。" : acc >= 60 ? "基础不错，把错题的题眼抄进笔记再练一组。" : "别急，先读错题题眼，再回到模型卡片对照「识别特征」。";
    const review = state.wrong.length
      ? state.wrong
          .map(({ q, chosen }) => {
            const m = W.byId.get(q.model);
            return `<div class="review-item">
              <div><span class="badge red">错选 ${esc(optionName(chosen))}</span> <span class="badge green">正确 ${esc(optionName(q.model))}</span></div>
              <div class="small" style="margin-top:6px"><b>题眼：</b>${(q.cues || []).map((c) => esc(c)).join("；")}</div>
              ${m ? `<button type="button" class="related-btn" style="margin-top:7px" data-action="open-model" data-model="${esc(m.id)}">📖 打开「${esc(m.name)}」卡片</button>` : ""}
            </div>`;
          })
          .join("")
      : `<p class="small muted">本组没有错题 🎉 可以试试更大的题量或换个分类。</p>`;
    root.innerHTML = `
      <div class="panel quiz-result">
        <div class="badge blue">本组结果</div>
        <div class="score">${state.correctCount} / ${total}</div>
        <p class="small" style="font-weight:600">${verdict}</p>
        <div class="result-grid">
          <div class="result-cell"><span class="tiny muted">答对</span><b>${state.correctCount}</b></div>
          <div class="result-cell"><span class="tiny muted">答错</span><b>${wrongCount}</b></div>
          <div class="result-cell"><span class="tiny muted">正确率</span><b>${acc}%</b></div>
          <div class="result-cell"><span class="tiny muted">最高连击</span><b>${state.maxStreak}</b></div>
        </div>
        <div class="btn-row" style="justify-content:center">
          <button type="button" class="btn primary" data-action="again">再来一组（同范围）</button>
          <button type="button" class="btn" data-action="home">换范围 / 看统计</button>
        </div>
        <div class="section-title" style="margin-top:24px"><span class="ico">📋</span>错题题眼回顾</div>
        <div class="review-list">${review}</div>
      </div>
    `;
  }

  function handleClick(e) {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.getAttribute("data-action");
    if (action === "category") {
      state.category = btn.getAttribute("data-cat") || "all";
      renderSetup();
    } else if (action === "count") {
      state.count = Number(btn.getAttribute("data-count")) || 5;
      renderSetup();
    } else if (action === "start" || action === "again") {
      startRound();
    } else if (action === "answer") {
      answer(btn.getAttribute("data-opt"));
    } else if (action === "next") {
      next();
    } else if (action === "home") {
      state.phase = "idle";
      renderSetup();
    } else if (action === "open-model") {
      const id = btn.getAttribute("data-model");
      location.hash = "#models/" + encodeURIComponent(id);
    }
  }

  W.identify = {
    init() {
      const root = $("#quiz-root");
      if (!root) return;
      root.addEventListener("click", handleClick);
      renderSetup();
    },
    onShow() {
      if (state.phase === "idle") renderSetup();
      else if (state.phase === "playing") renderQuestion();
      else renderResult();
      W.updateIdBadges();
    },
    getStreak() {
      return state.streak;
    },
    refreshBadges() {
      W.updateIdBadges();
      if (state.phase === "idle") renderSetup();
    },
  };
})();
