// 把一道题的解答渲染成「交互式解题网页」：纯静态单文件 HTML（内联 CSS + JS，无外部依赖，离线可用）
// 交互：分步解锁、先给提示再看、每步可选自测题、完成全部步骤后解锁最终答案 / 检验 / 易错点；进度存 localStorage

export interface SolutionQuiz {
  question: string
  options: string[]
  /** 与 options 中某一项完全一致的文本 */
  answer: string
  explanation?: string
}

export interface SolutionStep {
  title: string
  body: string
  formula?: string
  hint?: string
  quiz?: SolutionQuiz
}

export interface SolutionModelLink {
  name: string
  href?: string
}

export interface SolutionFigure {
  /** 内联后的图片地址：data:image/...（由 solutions.ts 从 PNG/SVG 等转换而来，离线可用） */
  src: string
  /** 图片替代文字（默认用图注或「题图」） */
  alt?: string
  /** 图注，如「图甲」「图乙」 */
  caption?: string
}

export interface SolutionData {
  title: string
  problem: string
  /** 题图列表：涉及图示的题目必须带图；每张图已内联为 data URI */
  figures: SolutionFigure[]
  given: string[]
  models: SolutionModelLink[]
  steps: SolutionStep[]
  answer: string
  verify?: string
  pitfalls: string[]
  next?: string
}

export interface SolutionPageOptions {
  /** 页面唯一 id（用于 localStorage 键，刷新后恢复进度） */
  pageId: string
  /** 生成时间文本（显示在页脚） */
  generatedAt?: string
}

function escHtml(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

/** 极简行内标记：**粗体**、`代码`、换行；先转义再替换，安全。 */
function rich(text: string): string {
  return escHtml(text)
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/\r?\n/g, "<br>")
}

const LETTERS = "ABCDEFGH"

const PAGE_CSS = `
:root{--ink:#18213a;--muted:#64708c;--line:#dfe6f3;--bg:#f2f5fb;--card:#fff;--brand:#2557d6;--teal:#0e9384;--amber:#d97706;--red:#dc2626;--green:#15803d;--purple:#7c3aed}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.75 "Segoe UI","PingFang SC","Microsoft YaHei",system-ui,-apple-system,sans-serif;-webkit-font-smoothing:antialiased}
a{color:var(--brand);text-decoration:none}
button{font:inherit;cursor:pointer}
.wrap{max-width:900px;margin:0 auto;padding:0 18px}
.top{background:#fff;border-bottom:1px solid var(--line)}
.top-inner{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0}
.brand{display:flex;align-items:center;gap:10px}
.logo{display:grid;place-items:center;width:38px;height:38px;border-radius:11px;color:#fff;font-weight:800;font-size:19px;background:linear-gradient(135deg,#2557d6,#0e9384);box-shadow:0 6px 14px rgba(37,87,214,.25)}
.brand b{display:block;font-size:16px;line-height:1.25}
.brand small{display:block;color:var(--muted);font-size:11.5px;letter-spacing:.03em}
.top-meta{color:var(--muted);font-size:12.5px;background:#f2f5fb;border:1px solid var(--line);padding:5px 11px;border-radius:999px;white-space:nowrap}
main{padding:24px 18px 34px}
.hero{margin-bottom:16px}
.kicker{display:inline-flex;align-items:center;gap:6px;color:var(--brand);background:#e9efff;border-radius:999px;padding:4px 12px;font-size:12.5px;font-weight:700}
h1{font-size:clamp(22px,3.2vw,30px);line-height:1.3;margin:10px 0 10px;letter-spacing:-.01em}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chip{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;font-weight:700;color:var(--teal);background:#e5f6f3;border:1px solid #c6ebe4;border-radius:999px;padding:4px 12px}
a.chip:hover{background:#d5f0eb}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;box-shadow:0 8px 24px rgba(24,33,58,.05);padding:20px 22px;margin-bottom:16px}
.card h2{font-size:16.5px;margin:0 0 10px;display:flex;align-items:center;gap:6px}
.problem-text{font-size:15.5px;line-height:1.9;overflow-wrap:anywhere}
.figures{display:grid;gap:12px;margin-top:14px}
.figures.multi{grid-template-columns:repeat(auto-fit,minmax(240px,1fr))}
.problem-figure{margin:0;padding:10px;border:1px solid var(--line);border-radius:13px;background:#fbfcff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px}
.problem-figure img{display:block;max-width:100%;height:auto;max-height:440px;border-radius:8px;background:#fff}
.figures.single .problem-figure img{max-height:480px}
.problem-figure figcaption{font-size:13px;font-weight:700;color:var(--muted);text-align:center;line-height:1.6;overflow-wrap:anywhere}
.given{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px;padding-top:13px;border-top:1px dashed var(--line)}
.given-chip{font-size:13px;font-weight:700;color:#0b3b8c;background:#eef3ff;border:1px solid #d6e1fb;border-radius:9px;padding:3px 10px}
.progress-card{position:sticky;top:8px;z-index:5;padding:15px 20px;box-shadow:0 10px 26px rgba(24,33,58,.08)}
.progress-top{display:flex;align-items:center;justify-content:space-between;font-size:13.5px;font-weight:700;margin-bottom:8px}
.progress-top span{color:var(--muted)}
.bar{height:10px;background:#e7edf8;border-radius:999px;overflow:hidden}
.bar i{display:block;height:100%;width:0;border-radius:999px;background:linear-gradient(90deg,#2557d6,#0e9384);transition:width .35s ease}
.actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.btn{border:1.5px solid var(--line);background:#fff;color:var(--ink);border-radius:11px;padding:8px 15px;font-size:13.5px;font-weight:700;transition:all .15s ease}
.btn:hover{border-color:#b9c9ee;transform:translateY(-1px)}
.btn.primary{background:var(--brand);border-color:var(--brand);color:#fff;box-shadow:0 6px 14px rgba(37,87,214,.24)}
.btn.primary:hover{background:#1d47b8}
.btn.ghost{color:var(--muted);background:transparent}
.btn.tiny{padding:4px 11px;font-size:12.5px;border-radius:9px}
.steps{list-style:none;margin:0;padding:0}
.step,#final{scroll-margin-top:96px}
.step{padding:0;overflow:hidden;transition:opacity .2s ease,box-shadow .2s ease,border-color .2s ease}
.step-head{display:flex;align-items:center;gap:12px;padding:16px 20px}
.step-no{flex:none;display:grid;place-items:center;width:32px;height:32px;border-radius:10px;font-weight:800;font-size:14.5px;background:#eef3ff;color:var(--brand)}
.step-head h3{flex:1;margin:0;font-size:15.5px;line-height:1.45;overflow-wrap:anywhere}
.step-state{flex:none;font-size:12px;font-weight:700;color:var(--muted);white-space:nowrap}
.step-state span{display:none}
.step.locked{opacity:.62;background:#fbfcfe}
.step.locked .step-head{cursor:default}
.step.locked .step-body{display:none}
.step.locked .s-locked{display:inline}
.step.current{border-color:#b9cdfb;box-shadow:0 12px 28px rgba(37,87,214,.11)}
.step.current .step-no{background:var(--brand);color:#fff}
.step.current .s-current{display:inline;color:var(--brand)}
.step.done .s-done{display:inline;color:var(--green)}
.step.done .step-no{background:#e3f5ea;color:var(--green)}
.step.revealed .step-head{cursor:pointer}
.step.revealed .s-done::after{content:" ▾";font-size:10px;color:#9aa8c4}
.step.collapsed .s-done::after{content:" ▸"}
.step.collapsed .step-body{display:none}
.step-body{padding:0 20px 20px 64px}
.step.locked .step-body{display:none}
.step.revealed .reveal-row{display:none}
.sol{display:none}
.step.revealed .sol{display:block}
.sol-text{font-size:15px;line-height:1.95;overflow-wrap:anywhere}
.formula{margin-top:12px;padding:13px 16px;border-radius:12px;background:linear-gradient(135deg,#f3f6ff,#eef8f6);border:1px solid #d9e4fb;font-size:15.5px;font-weight:700;line-height:1.7;overflow-wrap:anywhere;color:#10306e;white-space:pre-wrap}
.f-tag{display:inline-block;font-size:11.5px;font-weight:800;color:var(--teal);background:#fff;border:1px solid #c6ebe4;border-radius:7px;padding:1px 7px;margin-right:8px;vertical-align:2px}
.hint-row{margin-bottom:10px}
.hint{margin-bottom:12px;padding:10px 14px;border-left:4px solid #f0b429;background:#fff9e8;border-radius:0 10px 10px 0;font-size:14px;line-height:1.8;overflow-wrap:anywhere}
.quiz{margin-bottom:14px;padding:14px 16px;border-radius:13px;background:#faf8ff;border:1px solid #e6defb}
.quiz-q{font-size:14.5px;font-weight:700;line-height:1.7;margin-bottom:10px;overflow-wrap:anywhere}
.tag{display:inline-block;font-size:11.5px;font-weight:800;border-radius:7px;padding:1px 8px;margin-right:7px;vertical-align:2px}
.tag.purple{color:#6d28d9;background:#efe7ff}
.opts{display:grid;gap:8px}
.opt{display:flex;align-items:flex-start;gap:9px;width:100%;text-align:left;border:1.5px solid #e1daf5;background:#fff;color:var(--ink);border-radius:11px;padding:9px 12px;font-size:14px;font-weight:600;line-height:1.6;transition:all .13s ease}
.opt:hover:not(:disabled){border-color:#b9a6ef;transform:translateY(-1px)}
.opt:disabled{cursor:default}
.opt-letter{flex:none;display:grid;place-items:center;width:22px;height:22px;border-radius:7px;background:#f0ecfb;color:#6d28d9;font-size:12px;font-weight:800;margin-top:1px}
.opt.correct{border-color:#34a56f;background:#eefaf2}
.opt.correct .opt-letter{background:#34a56f;color:#fff}
.opt.wrong{border-color:#e35d5d;background:#fdf0f0}
.opt.wrong .opt-letter{background:#e35d5d;color:#fff}
.quiz-fb{margin-top:10px;font-size:13.5px;line-height:1.75;overflow-wrap:anywhere}
.fb-title{font-weight:800;margin-bottom:2px}
.fb-title.ok{color:var(--green)}
.fb-title.bad{color:var(--red)}
.fb-exp{color:#3f4a66}
.reveal-row{margin-top:4px}
.flash{animation:flash 1.1s ease}
@keyframes flash{0%{box-shadow:0 0 0 0 rgba(37,87,214,.45)}100%{box-shadow:0 0 0 16px rgba(37,87,214,0)}}
.final{transition:opacity .25s ease}
.final .final-locked{display:none;color:var(--muted);font-size:14px;background:#f7f9fd;border:1px dashed var(--line);border-radius:12px;padding:14px 16px;text-align:center}
.final.locked .final-locked{display:block}
.final.locked .final-body{display:none}
.final:not(.locked) .final-locked{display:none}
.answer{padding:16px 18px;border-radius:13px;background:linear-gradient(135deg,#eafaf4,#eef8ff);border:1px solid #bfe8da;font-size:16px;font-weight:700;line-height:1.85;color:#0c4a3d;overflow-wrap:anywhere}
.block{margin-top:16px}
.block h4{margin:0 0 6px;font-size:14.5px}
.block p,.block li{font-size:14.5px;line-height:1.85;overflow-wrap:anywhere}
.block ul{margin:0;padding-left:20px}
.block li{margin-bottom:4px}
.foot-note{margin-top:16px;padding-top:13px;border-top:1px dashed var(--line);color:var(--muted);font-size:13px;line-height:1.8}
.page-foot{color:var(--muted);font-size:12.5px;text-align:center;padding:6px 0 0;line-height:1.9}
@media (max-width:640px){
  .card{padding:16px 15px;border-radius:14px}
  .progress-card{padding:11px 13px;top:4px}
  .step,#final{scroll-margin-top:108px}
  .step-head{padding:14px;gap:9px}
  .step-head h3{font-size:14.5px}
  .step-state{font-size:11px}
  .step-body{padding:0 14px 16px 14px}
  .top-meta{display:none}
  .actions{gap:6px;margin-top:8px}
  .actions .btn{flex:0 1 auto;text-align:center;padding:6px 10px;font-size:12.5px;border-radius:9px}
  .figures.multi{grid-template-columns:1fr}
  .problem-figure img,.figures.single .problem-figure img{max-height:320px}
}
@media print{
  body{background:#fff}
  .top,.progress-card,.reveal-row,.hint-row,.actions{display:none!important}
  .step.locked{opacity:1}
  .step.locked .step-body,.step.collapsed .step-body,.step .sol,.final .final-body{display:block!important}
  .final .final-locked{display:none!important}
  .card{box-shadow:none;break-inside:avoid}
  .problem-figure{break-inside:avoid}
}
`

// 页面内联脚本：纯 ES5 写法，不依赖任何库（注意：不要在这段字符串里使用反引号和模板插值）
const PAGE_JS = `
(function () {
  var steps = Array.prototype.slice.call(document.querySelectorAll('.step'));
  var total = steps.length;
  var finalCard = document.getElementById('final');
  var KEY = 'wuli.solve.' + (document.documentElement.getAttribute('data-page-id') || 'page');
  var state = { count: 0, quiz: {} };

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return;
      var data = JSON.parse(raw);
      if (data && typeof data.count === 'number') state.count = Math.max(0, Math.min(total, Math.floor(data.count)));
      if (data && data.quiz && typeof data.quiz === 'object') state.quiz = data.quiz;
    } catch (e) {}
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }

  function markQuiz(box, opt, silent) {
    var opts = Array.prototype.slice.call(box.querySelectorAll('.opt'));
    var picked = opts[opt];
    if (!picked) return;
    var ok = picked.getAttribute('data-ok') === '1';
    opts.forEach(function (b, j) {
      b.disabled = true;
      if (b.getAttribute('data-ok') === '1') b.classList.add('correct');
      if (j === opt && !ok) b.classList.add('wrong');
    });
    var fb = box.querySelector('.quiz-fb');
    if (!fb) return;
    var title = fb.querySelector('.fb-title');
    if (title) {
      title.textContent = ok ? '✅ 答对了！继续看看完整推导吧。' : '❌ 不对哦，看看解析再继续：';
      title.className = 'fb-title ' + (ok ? 'ok' : 'bad');
    }
    fb.hidden = false;
    if (!silent) {
      var qi = box.getAttribute('data-quiz');
      state.quiz[qi] = opt;
      save();
    }
  }

  function resetQuiz() {
    Array.prototype.forEach.call(document.querySelectorAll('.quiz'), function (box) {
      Array.prototype.forEach.call(box.querySelectorAll('.opt'), function (b) {
        b.disabled = false;
        b.classList.remove('correct', 'wrong');
      });
      var fb = box.querySelector('.quiz-fb');
      if (fb) fb.hidden = true;
    });
    Array.prototype.forEach.call(document.querySelectorAll('.hint'), function (h) { h.hidden = true; });
    Array.prototype.forEach.call(document.querySelectorAll('.hint-btn'), function (b) { b.textContent = '💡 先给点提示'; });
  }

  function render() {
    steps.forEach(function (s, i) {
      var done = i < state.count;
      var unlocked = i <= state.count;
      s.classList.toggle('revealed', done);
      s.classList.toggle('locked', !unlocked);
      s.classList.toggle('current', unlocked && !done);
      s.classList.toggle('done', done);
    });
    var all = state.count >= total;
    finalCard.classList.toggle('locked', !all);
    var pct = total ? Math.round((state.count / total) * 100) : 0;
    document.getElementById('progress-text').textContent = state.count + ' / ' + total + ' 步';
    document.getElementById('progress-bar').style.width = pct + '%';
    var next = document.getElementById('btn-next');
    if (all) next.textContent = '🎉 查看最终答案';
    else if (state.count === 0) next.textContent = '▶ 开始解题';
    else next.textContent = '下一步：第 ' + (state.count + 1) + ' 步 →';
  }

  function revealStep(i) {
    if (i !== state.count) return;
    state.count += 1;
    save();
    render();
    var cur = steps[i];
    if (state.count >= total && finalCard) {
      finalCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (cur) {
      cur.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  document.addEventListener('click', function (ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('button, .step-head') : null;
    if (!t) return;
    if (t.classList.contains('reveal')) {
      revealStep(Number(t.getAttribute('data-reveal')));
      return;
    }
    if (t.classList.contains('opt')) {
      if (t.disabled) return;
      var box = t.closest('.quiz');
      if (box) markQuiz(box, Number(t.getAttribute('data-opt')), false);
      return;
    }
    if (t.classList.contains('hint-btn')) {
      var hint = t.closest('.step-body').querySelector('.hint');
      if (!hint) return;
      hint.hidden = !hint.hidden;
      t.textContent = hint.hidden ? '💡 先给点提示' : '💡 收起提示';
      return;
    }
    if (t.classList.contains('step-head')) {
      var step = t.parentElement;
      if (step && step.classList.contains('revealed')) step.classList.toggle('collapsed');
      return;
    }
    if (t.id === 'btn-next') {
      if (state.count >= total) {
        finalCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      var s = steps[state.count];
      if (!s) return;
      s.scrollIntoView({ behavior: 'smooth', block: 'center' });
      s.classList.remove('flash');
      void s.offsetWidth;
      s.classList.add('flash');
      window.setTimeout(function () { s.classList.remove('flash'); }, 1150);
      var rb = s.querySelector('.reveal');
      if (rb) { try { rb.focus({ preventScroll: true }); } catch (e) { rb.focus(); } }
      return;
    }
    if (t.id === 'btn-all') {
      state.count = total;
      save();
      render();
      finalCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (t.id === 'btn-reset') {
      state = { count: 0, quiz: {} };
      save();
      resetQuiz();
      steps.forEach(function (s) { s.classList.remove('collapsed'); });
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
  });

  load();
  render();
  Array.prototype.forEach.call(document.querySelectorAll('.quiz'), function (box) {
    var qi = box.getAttribute('data-quiz');
    if (Object.prototype.hasOwnProperty.call(state.quiz, qi)) markQuiz(box, Number(state.quiz[qi]), true);
  });
})();
`

function modelChips(models: SolutionModelLink[]): string {
  if (!models.length) return ""
  return models
    .map((m) =>
      m.href
        ? `<a class="chip" href="${escHtml(m.href)}" title="打开模型卡片">📖 ${escHtml(m.name)}</a>`
        : `<span class="chip">📖 ${escHtml(m.name)}</span>`,
    )
    .join("")
}

function figureHtml(fig: SolutionFigure): string {
  const alt = fig.alt || fig.caption || "题图"
  const caption = fig.caption ? `<figcaption>${rich(fig.caption)}</figcaption>` : ""
  return `<figure class="problem-figure"><img src="${escHtml(fig.src)}" alt="${escHtml(alt)}" loading="eager">${caption}</figure>`
}

function stepHtml(step: SolutionStep, i: number): string {
  const hint = step.hint
    ? `<div class="hint-row"><button type="button" class="btn tiny hint-btn">💡 先给点提示</button></div>\n<div class="hint" hidden>${rich(step.hint)}</div>`
    : ""
  const quiz = step.quiz
    ? `<div class="quiz" data-quiz="${i}">
          <div class="quiz-q"><span class="tag purple">自测</span>${rich(step.quiz.question)}</div>
          <div class="opts">
            ${step.quiz.options
              .map(
                (o, j) =>
                  `<button type="button" class="opt" data-opt="${j}" data-ok="${o === step.quiz!.answer ? "1" : "0"}"><span class="opt-letter">${LETTERS[j] ?? j + 1}</span><span>${rich(o)}</span></button>`,
              )
              .join("\n            ")}
          </div>
          <div class="quiz-fb" hidden><div class="fb-title"></div>${step.quiz.explanation ? `<div class="fb-exp">${rich(step.quiz.explanation)}</div>` : ""}</div>
        </div>`
    : ""
  const formula = step.formula ? `<div class="formula"><span class="f-tag">核心方程</span>${rich(step.formula)}</div>` : ""
  return `<li class="step card locked" id="step-${i}" data-step="${i}">
      <div class="step-head">
        <span class="step-no">${i + 1}</span>
        <h3>${rich(step.title)}</h3>
        <span class="step-state"><span class="s-locked">🔒 待解锁</span><span class="s-current">✏️ 当前步骤</span><span class="s-done">✅ 已完成</span></span>
      </div>
      <div class="step-body">
        ${hint}
        ${quiz}
        <div class="reveal-row"><button type="button" class="btn primary reveal" data-reveal="${i}">我算出来了，查看这一步 →</button></div>
        <div class="sol">
          <div class="sol-text">${rich(step.body)}</div>
          ${formula}
        </div>
      </div>
    </li>`
}

/** 生成完整的交互式解题网页 HTML。 */
export function renderSolutionPage(data: SolutionData, options: SolutionPageOptions): string {
  const figures = data.figures ?? []
  const figuresHtml = figures.length
    ? `\n      <div class="figures${figures.length === 1 ? " single" : " multi"}">${figures.map(figureHtml).join("")}</div>`
    : ""
  const given = data.given.length
    ? `\n      <div class="given">${data.given.map((g) => `<span class="given-chip">${escHtml(g)}</span>`).join("")}</div>`
    : ""
  const verify = data.verify ? `\n        <div class="block"><h4>🔍 检验</h4><p>${rich(data.verify)}</p></div>` : ""
  const pitfalls = data.pitfalls.length
    ? `\n        <div class="block"><h4>⚠️ 易错点</h4><ul>${data.pitfalls.map((p) => `<li>${rich(p)}</li>`).join("")}</ul></div>`
    : ""
  const next = data.next ? `\n        <div class="block"><h4>🚀 下一步</h4><p>${rich(data.next)}</p></div>` : ""
  const hasModelLinks = data.models.some((m) => m.href)
  const footNote = hasModelLinks
    ? `\n        <div class="foot-note">想复习这个模型？点上方带 📖 的模型标签，可以打开本地离线网页里的完整模型卡片与互动演示。</div>`
    : ""
  const stamp = options.generatedAt ? `生成时间：${escHtml(options.generatedAt)} · ` : ""

  return `<!doctype html>
<html lang="zh-CN" data-page-id="${escHtml(options.pageId)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(data.title)} · 交互式解题 · 物理模型教练</title>
<style>${PAGE_CSS}</style>
</head>
<body>
<header class="top">
  <div class="wrap top-inner">
    <div class="brand"><span class="logo">物</span><div><b>物理模型教练</b><small>交互式解题 · WULI</small></div></div>
    <div class="top-meta">分步解锁 · 先想后看 · 自测巩固</div>
  </div>
</header>
<main class="wrap">
  <section class="hero">
    <span class="kicker">🧩 交互解题</span>
    <h1>${rich(data.title)}</h1>
    ${data.models.length ? `<div class="chips">${modelChips(data.models)}</div>` : ""}
  </section>

  <section class="card problem">
    <h2>📋 题目</h2>
    <div class="problem-text">${rich(data.problem)}</div>${figuresHtml}${given}
  </section>

  <section class="card progress-card" aria-label="解题进度">
    <div class="progress-top"><span>解题进度</span><b id="progress-text">0 / ${data.steps.length} 步</b></div>
    <div class="bar"><i id="progress-bar"></i></div>
    <div class="actions">
      <button type="button" class="btn primary" id="btn-next">▶ 开始解题</button>
      <button type="button" class="btn" id="btn-all">全部展开</button>
      <button type="button" class="btn ghost" id="btn-reset">↺ 重新开始</button>
    </div>
  </section>

  <ol class="steps" id="steps">
    ${data.steps.map((s, i) => stepHtml(s, i)).join("\n    ")}
  </ol>

  <section class="card final locked" id="final">
    <h2>🎯 最终答案</h2>
    <div class="final-locked">完成上面全部 ${data.steps.length} 个步骤后解锁最终答案、检验与易错点（也可以点「全部展开」直接看）。</div>
    <div class="final-body">
      <div class="answer">${rich(data.answer)}</div>${verify}${pitfalls}${next}${footNote}
    </div>
  </section>

  <div class="page-foot">${stamp}由「物理模型教练」根据题目解答生成 · 本页离线可用，进度只保存在当前浏览器</div>
</main>
<script>${PAGE_JS}</script>
</body>
</html>
`
}
