import {
  createIcons,
  LayoutGrid,
  FlaskConical,
  ChartNoAxesCombined,
  SquareTerminal,
  BookOpen,
  Github,
  ArrowUpRight,
  GitBranch,
  GitCommitHorizontal,
  Clock3,
  Download,
  Play,
  Check,
  ChevronRight,
  ArrowRight,
  ArrowUpRight as Up,
  CircleCheck,
  Database,
  Cpu,
  Box,
  Gauge,
  Rocket,
  Target,
  AlignLeft,
  Crosshair,
  TrendingDown,
  Timer,
  X,
  ArrowDown,
  Search,
  Info,
  ChevronDown,
  ShieldCheck,
  Activity,
  Layers,
  Send,
  Copy,
  CircleX,
  CircleHelp,
  Trophy,
  Network,
  GitCompareArrows,
} from "lucide";
import { waves, spark, drawChart } from "./charts.js";

const icons = {
  LayoutGrid,
  FlaskConical,
  ChartNoAxesCombined,
  SquareTerminal,
  BookOpen,
  Github,
  ArrowUpRight,
  GitBranch,
  GitCommitHorizontal,
  Clock3,
  Download,
  Play,
  Check,
  ChevronRight,
  ArrowRight,
  Up,
  CircleCheck,
  Database,
  Cpu,
  Box,
  Gauge,
  Rocket,
  Target,
  AlignLeft,
  Crosshair,
  TrendingDown,
  Timer,
  X,
  ArrowDown,
  Search,
  Info,
  ChevronDown,
  ShieldCheck,
  Activity,
  Layers,
  Send,
  Copy,
  CircleX,
  CircleHelp,
  Trophy,
  Network,
  GitCompareArrows,
};
const paint = () => createIcons({ icons });
const $ = (sel) => document.querySelector(sel);
const icon = (name) => `<i data-lucide="${name}"></i>`;
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const fmt = (n) => Number(n.toFixed(2)).toString();
const main = $("#main"),
  dialog = $("#dialog");
let report,
  winning,
  resize,
  worker,
  busy = false;
const repo = "https://github.com/sumitbendarkar-netizen/Relay-LLMOps";
const labels = {
  accuracy: "Accuracy",
  bleu: "BLEU",
  rouge_l: "ROUGE-L",
  canary_accuracy: "Canary accuracy",
  canary_delta: "Canary vs. base",
};
const pct = (k) =>
  ["accuracy", "canary_accuracy"].includes(k)
    ? "%"
    : k === "canary_delta"
      ? " pp"
      : "";
const pretty = (s) =>
  `${Math.floor(s / 60)}m ${String(Math.floor(s % 60)).padStart(2, "0")}s`;
const check = () => `<span class="check">${icon("check")}</span>`;
const link = (path, label) =>
  `<a class="text-link" href="#${path}">${label} ${icon("arrow-right")}</a>`;
const badge = (text) =>
  `<span class="badge">${icon("circle-check")}${text}</span>`;
function modal(title, body) {
  dialog.innerHTML = `<div class="panel-title"><h2>${esc(title)}</h2><button type="button" class="close" aria-label="Close">${icon("x")}</button></div>${body}`;
  paint();
  dialog.querySelector("button.close").onclick = () => dialog.close();
  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close();
  };
  dialog.showModal();
}
function details(items) {
  return `<dl>${items.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join("")}</dl>`;
}
function heading(title, subtitle, actions = "") {
  return `<div class="heading"><div><h1>${title}</h1><div class="subtitle">${subtitle}</div></div><div class="actions">${actions}</div></div>`;
}
const exportLink = `<a class="button" href="report.json" download="relay-report.json">${icon("download")}Export report</a>`;
const playLink = `<a class="button primary" href="#playground">${icon("play")}Try model</a>`;

function stages() {
  const r = report;
  return [
    [
      "Data versioning",
      "database",
      "Git tracks four independent splits. The data fingerprint changes whenever a file changes.",
      [
        ...Object.entries(r.dataset.splits).map(([k, s]) => [
          k,
          s.rows + " queries",
        ]),
        ["Data SHA-256", r.dataset.version],
      ],
    ],
    [
      "Fine-tuning",
      "cpu",
      "Each trial starts from the same FLAN-T5 checkpoint and updates its parameters using the training questions.",
      [
        ["Model", r.model.name],
        ["Optimizer", "Adafactor"],
        ["Learning rates", r.training.learning_rates.join(", ")],
        ["Epochs per trial", r.training.epochs],
        ["Batch size", r.training.batch_size],
      ],
    ],
    [
      "Model selection",
      "trophy",
      "The best validation accuracy wins. ROUGE-L and BLEU break ties, then the earliest checkpoint wins.",
      [
        ["Selected trial", winning.name],
        ["Epoch", r.best.epoch],
        ["Validation accuracy", fmt(r.best.validation.accuracy) + "%"],
        ["MLflow run", winning.run],
      ],
    ],
    [
      "Evaluation",
      "gauge",
      "The selected checkpoint answers previously unseen test questions. A second set of queries checks for regressions against the base model.",
      [
        ["Test queries", r.examples.length],
        ["Canary queries", r.probes.length],
        ["Canary accuracy", fmt(r.canary.accuracy) + "%"],
        ["Release gates", r.decision.checks.length + " passed"],
      ],
    ],
    [
      "Deployment",
      "rocket",
      "The browser runs quantized ONNX weights. A separate FastAPI bundle serves the full checkpoint.",
      [
        ["Browser format", "ONNX · INT8"],
        ["Browser test accuracy", fmt(r.browser.test.accuracy) + "%"],
        ["Model files", (r.browser.bytes / 1e6).toFixed(1) + " MB"],
        ["PyTorch checkpoint", r.files["model.safetensors"]],
      ],
    ],
  ];
}

function hero() {
  const r = report;
  return `<section class="hero">
    <div class="art">${waves()}</div>
    <div class="model">
      <div class="eyebrow"><span class="beacon"></span>Run successful</div>
      <h2>FLAN-T5 Small</h2>
      <div class="context"><span>${icon("layers")}Support Desk</span><b>·</b><span>${(r.parameters / 1e6).toFixed(1)}M parameters</span><b>·</b><span>${icon("timer")}${pretty(r.seconds)}</span></div>
    </div>
    <div class="stages">${stages()
      .map(
        ([name], i) =>
          `<button data-stage="${i}">${check()}${name}${icon("chevron-right")}</button>`,
      )
      .join('<span class="dash"></span>')}</div>
  </section>`;
}

function metrics() {
  const r = report;
  return `<div class="metrics">${[
    ["accuracy", "target", "green"],
    ["bleu", "align-left", "blue"],
    ["rouge_l", "crosshair", "purple"],
    ["loss", "trending-down", "orange"],
  ]
    .map(([key, symbol, color]) => {
      const loss = key === "loss";
      const vals = loss ? winning.loss : winning.history.map((h) => h[key]);
      const n = winning.loss.length / r.training.epochs;
      const mean = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
      const value = loss
        ? mean(vals.slice((r.best.epoch - 1) * n, r.best.epoch * n))
        : r.metrics[key];
      const base = loss ? mean(vals.slice(0, n)) : r.baseline.test[key];
      const diff = value - base;
      const caption = loss
        ? `Epoch ${r.best.epoch} average`
        : `${diff >= 0 ? "+" : ""}${fmt(diff)}${key === "accuracy" ? " pp" : ""} <span>vs. base</span>`;
      const series = loss
        ? vals.slice(0, n * r.best.epoch).filter((_, i) => i % 3 === 0)
        : vals;
      return `<button class="card metric ${color}" data-metric="${key}">
     <span class="label"><span class="tile">${icon(symbol)}</span>${loss ? "Training loss" : labels[key]}${icon("info")}</span>
     <strong>${value.toFixed(loss ? 3 : 2)}${pct(key)}</strong>
     <span class="delta ${loss ? "neutral" : ""}">${caption}</span>
     ${spark(series, key)}
    </button>`;
    })
    .join("")}</div>`;
}

function metricInfo(key) {
  const r = report;
  const explanation = {
    accuracy:
      "The fraction of test answers that matched the reference after ignoring case and extra whitespace. Punctuation still counts.",
    bleu: "SacreBLEU compares short word sequences across the full test set and penalizes overly short answers. Higher is better.",
    rouge_l:
      "ROUGE-L measures the longest ordered sequence of shared words. This is the mean stemmed F1 score, scaled to 100.",
    loss: "Average cross-entropy over training batches at the selected epoch. Lower loss means the model assigned more probability to the expected next tokens.",
  };
  const info =
    key === "loss"
      ? [
          ["Trial", winning.name],
          ["Epoch", r.best.epoch],
          ["Learning rate", winning.lr],
        ]
      : [
          ["Test queries", r.examples.length],
          ["Base model", fmt(r.baseline.test[key]) + pct(key)],
          ["Selected model", fmt(r.metrics[key]) + pct(key)],
          ["Browser model", fmt(r.browser.test[key]) + pct(key)],
        ];
  modal(
    labels[key] || "Training loss",
    `<p>${explanation[key]}</p>${details(info)}<p class="muted">The small chart shows ${key === "loss" ? "sampled training steps up to the selected epoch" : "validation results by epoch for the selected trial"}. Full precision is available in the exported report.</p>`,
  );
}

function chart() {
  return `<section class="card chart">
  <div class="panel-title"><h2>Training history</h2>
    <label class="select"><select id="series" aria-label="Chart metric"><option value="loss">Training loss</option><option value="accuracy">Val. accuracy</option><option value="bleu">Val. BLEU</option><option value="rouge_l">Val. ROUGE-L</option></select>${icon("chevron-down")}</label>
  </div>
  <div class="legend">${report.trials.map((trial, i) => `<span><i class="key c${i}"></i>${trial.name} <small>lr ${trial.lr}</small></span>`).join("")}</div>
  <div class="plot"></div>
  <div class="axis">Training step</div></section>`;
}
function gates() {
  const entries = report.decision.checks;
  return `<section class="card gates">
  <div class="panel-title"><h2>Release gates</h2>${badge(`${entries.filter((c) => c.pass).length}/${entries.length} passed`)}</div>
  <div class="gate-list">${entries.map((c) => `<div>${check()}<span>${labels[c.metric]}</span><small>≥ ${c.minimum}${pct(c.metric)}</small><strong>${fmt(c.value)}${pct(c.metric)}</strong></div>`).join("")}</div>
  ${link("evaluation", "View evaluation")}</section>`;
}

function sampleTable(rows) {
  return `<div class="table-wrap"><table class="predictions"><thead><tr><th>Customer query</th><th>Model response</th><th>ROUGE-L</th><th>Match</th></tr></thead><tbody>${rows.map((row) => `<tr><td>${esc(row.query)}</td><td>${esc(row.prediction) || "—"}${row.correct ? "" : `<small class="expected">Expected · ${esc(row.answer)}</small>`}</td><td>${fmt(row.rouge_l)}</td><td>${row.correct ? badge("Exact") : '<span class="badge warn">Miss</span>'}</td></tr>`).join("")}</tbody></table></div>`;
}
function overview() {
  const r = report;
  const run = r.number ? "Run #" + r.number : "Local run";
  const when = new Date(r.finished).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  });
  const meta = `<span>${icon("git-branch")}main</span><b>/</b><a href="${repo}/commit/${r.commit}" target="_blank" rel="noopener">${icon("git-commit-horizontal")}${r.commit.slice(0, 7)}</a><b>·</b>${run}<b>·</b><span>${when} UTC</span>`;
  main.innerHTML =
    heading("Pipeline overview", meta, exportLink + playLink) +
    hero() +
    metrics() +
    `<div class="grid">${chart()}${gates()}</div>
  <section class="card samples"><div class="panel-title"><h2>Test predictions</h2>${link("evaluation", "View all " + r.examples.length)}</div>${sampleTable(r.examples.slice(0, 4))}</section>`;
  document.querySelectorAll("[data-stage]").forEach(
    (el) =>
      (el.onclick = () => {
        const [heading, , explanation, items] = stages()[el.dataset.stage];
        modal(heading, `<p>${explanation}</p>${details(items)}`);
      }),
  );
  document
    .querySelectorAll("[data-metric]")
    .forEach((el) => (el.onclick = () => metricInfo(el.dataset.metric)));
}

function experiments() {
  const r = report;
  main.innerHTML =
    heading(
      "Experiments",
      "MLflow trials · Same training questions, two learning rates",
      exportLink,
    ) +
    `<div class="grid">${chart()}<section class="card winner">
      <div class="panel-title"><h2>Selected checkpoint</h2>${badge(winning.name)}</div>
      ${details([
        ["Learning rate", winning.lr],
        ["Epoch", r.best.epoch + " of " + r.training.epochs],
        ["Validation accuracy", fmt(r.best.validation.accuracy) + "%"],
        ["Training queries", r.dataset.splits.train.rows],
        ["Data version", r.dataset.version.slice(0, 12)],
      ])}
      <p class="muted">Ties use ROUGE-L, then BLEU, then the first checkpoint encountered.</p>
    </section></div>
    <section class="card samples"><div class="panel-title"><h2>Validation by epoch</h2>${link("evaluation", "See test results")}</div>
    <div class="table-wrap"><table><thead><tr><th>Trial</th><th>Learning rate</th><th>Epoch</th><th>Accuracy</th><th>BLEU</th><th>ROUGE-L</th></tr></thead><tbody>
    ${r.trials.map((t, j) => t.history.map((s, i) => `<tr><td>${t.name} ${j === r.best.index && i + 1 === r.best.epoch ? badge("Selected") : ""}</td><td>${t.lr}</td><td>${i + 1}</td><td>${fmt(s.accuracy)}%</td><td>${fmt(s.bleu)}</td><td>${fmt(s.rouge_l)}</td></tr>`).join("")).join("")}
    </tbody></table></div></section>`;
}

function evaluation() {
  const r = report;
  main.innerHTML =
    heading(
      "Evaluation",
      "Compare the original model, selected checkpoint and browser release.",
      exportLink,
    ) +
    `<div class="grid"><section class="card compare"><h2>Model comparison</h2>
    <div class="legend"><span><i class="key base"></i>Base</span><span><i class="key c0"></i>Fine-tuned</span><span><i class="key c1"></i>Browser</span></div>
    ${["accuracy", "bleu", "rouge_l", "canary_accuracy"]
      .map((k) => {
        const values =
          k === "canary_accuracy"
            ? [
                r.baseline.canary.accuracy,
                r.canary.accuracy,
                r.browser.canary.accuracy,
              ]
            : [r.baseline.test[k], r.metrics[k], r.browser.test[k]];
        return `<div class="compare-line"><b>${labels[k]}</b><div>${values.map((v, i) => `<div class="track"><i class="${["base", "c0", "c1"][i]}" style="width:${v}%"></i></div>`).join("")}</div><span>${values.map((v) => fmt(v) + pct(k)).join(" / ")}</span></div>`;
      })
      .join("")}</section>${gates()}</div>
    <section class="card samples"><div class="panel-title"><h2>Predictions</h2><span id="count"></span></div>
    <div class="filters">
      <label class="search">${icon("search")}<input type="search" placeholder="Search questions" aria-label="Search questions"></label>
      <select aria-label="Split" id="split"><option value="test">Test queries</option><option value="canary">Canary queries</option></select>
      <select aria-label="Model" id="variant"><option>Fine-tuned</option><option>Browser</option><option>Base</option></select>
      <select aria-label="Match status" id="status"><option>All results</option><option>Exact</option><option>Miss</option></select>
    </div>
    <div id="results"></div></section>`;
  $(".gates a").remove();
  const update = () => {
    const set = $("#split").value;
    const source = [r, r.browser, r.baseline][$("#variant").selectedIndex];
    const rows =
      source[
        source === r.baseline
          ? set + "_rows"
          : set === "test"
            ? "examples"
            : "probes"
      ];
    const status = $("#status").selectedIndex;
    const search = $(".search input").value.trim().toLowerCase();
    const filtered = rows.filter(
      (x) =>
        x.query.toLowerCase().includes(search) &&
        (!status || x.correct === (status === 1)),
    );
    $("#count").textContent = filtered.length + " of " + rows.length;
    $("#results").innerHTML = filtered.length
      ? sampleTable(filtered)
      : '<p class="empty">No matching questions. Change the search or filters.</p>';
    labelCells();
    paint();
  };
  $(".filters").oninput = update;
  update();
}

let answer = "",
  question = "Where is my order?",
  status = "",
  received = 0,
  loaded = false;
function playground() {
  const r = report;
  const examples = [
    "Where is my order?",
    "I forgot my password",
    "Can I get a refund?",
    "How do I find my invoice?",
  ];
  main.innerHTML =
    heading(
      "Playground",
      "Ask the fine-tuned model a question about the fictional store.",
    ) +
    `<div class="grid">
    <section class="card form">
      <div class="panel-title"><h2>Support Desk</h2><span class="badge">${icon("cpu")}Browser · INT8</span></div>
      <form><label for="question">Customer question</label>
        <textarea id="question" maxlength="300" rows="4" required>${esc(question)}</textarea>
        <div class="chips">${examples.map((t) => `<button type="button" class="chip">${t}</button>`).join("")}</div>
        <div class="panel-title"><small id="download"></small>
          <button class="button primary" type="submit">${icon("play")}Run model</button>
        </div>
      </form>
      <div class="output" aria-live="polite"><strong>Model response</strong><p id="answer"></p><small id="timing"></small></div>
    </section>
    <section class="card about"><h2>How it works</h2>
      <p>FLAN-T5 Small runs locally in this tab using WebAssembly. Your question stays in your browser.</p>
      <p>Try orders, returns, passwords, invoices, cards, subscriptions, addresses or live support. Other topics can produce incorrect answers.</p>
      ${details([
        ["Base model", "FLAN-T5 Small"],
        ["Selected trial", winning.name],
        ["Browser accuracy", fmt(r.browser.test.accuracy) + "%"],
        ["Test questions", r.examples.length],
      ])}
      ${link("evaluation", "Inspect predictions")}
    </section></div>`;
  const input = $("#question");
  input.oninput = () => {
    question = input.value;
    $("#main form [type=submit]").disabled = busy || !question.trim();
  };
  document.querySelectorAll(".chip").forEach(
    (el) =>
      (el.onclick = () => {
        input.value = el.textContent;
        input.oninput();
        input.focus();
      }),
  );
  $("form").onsubmit = (e) => {
    e.preventDefault();
    if (busy || !question.trim()) return;
    busy = true;
    answer = "";
    status = loaded ? "Generating…" : "Loading model…";
    updateResult();
    if (!worker) {
      worker = new Worker(new URL("worker.js", location.href), {
        type: "module",
      });
      worker.onerror = () => {
        busy = false;
        worker.terminate();
        worker = null;
        status =
          "Could not start the browser model. Refresh and try a recent browser.";
        updateResult();
      };
      worker.onmessage = ({ data }) => {
        if (data.error) {
          busy = false;
          received = 0;
          loaded = false;
          status =
            "Could not run the model. Check your connection and try again. " +
            data.error;
        } else if (data.bytes) {
          received += data.bytes;
          status = `Loading model · ${Math.min(99, Math.round((received * 100) / r.browser.bytes))}%`;
        } else if (data.ready) {
          loaded = true;
          status = "Generating…";
        } else {
          busy = false;
          answer = data.answer || "No text generated.";
          status = `${data.ms} ms · Generated on this device`;
        }
        updateResult();
      };
    }
    worker.postMessage(question);
  };
  updateResult();
}
function updateResult() {
  if (!$("#answer")) return;
  $("#answer").textContent =
    answer ||
    (busy ? "Running FLAN-T5 Small…" : "Your answer will appear here.");
  $("#timing").textContent = status;
  $("#question").disabled = busy;
  document.querySelectorAll(".chip").forEach((el) => (el.disabled = busy));
  $("#main form [type=submit]").disabled = busy || !question.trim();
  $("#download").textContent = loaded
    ? "Model loaded"
    : `First run downloads ~${Math.ceil(report.browser.bytes / 1e6 + 13)} MB`;
}

function labelCells() {
  for (const table of main.querySelectorAll("table")) {
    const headers = Array.from(
      table.querySelectorAll("th"),
      (th) => th.textContent,
    );
    for (const cell of table.querySelectorAll("td"))
      cell.dataset.label = headers[cell.cellIndex];
  }
}

function render() {
  const views = { overview, experiments, evaluation, playground };
  const key = location.hash.slice(1);
  const page = Object.hasOwn(views, key) ? key : "overview";
  resize?.disconnect();
  dialog.close();
  document
    .querySelectorAll("nav a")
    .forEach((a) =>
      a.hash === "#" + page
        ? a.setAttribute("aria-current", "page")
        : a.removeAttribute("aria-current"),
    );
  views[page]();
  labelCells();
  paint();
  if ($("#series")) {
    const update = () => {
      drawChart(report, $("#series").value);
      $(".axis").textContent =
        $("#series").value === "loss" ? "Training step" : "Epoch";
    };
    $("#series").onchange = update;
    resize = new ResizeObserver(update);
    resize.observe($(".plot"));
    update();
  }
  window.scrollTo(0, 0);
  document.title = `${$("h1").textContent} · Relay LLMOps`;
}
try {
  const response = await fetch("report.json", { cache: "no-cache" });
  if (!response.ok) throw Error("Missing evaluation report");
  report = await response.json();
  winning = report.trials[report.best.index];
  window.onhashchange = render;
  render();
} catch (error) {
  console.error(error);
  main.innerHTML =
    '<section class="card empty"><h1>Report unavailable</h1><p>Reload the page to try again or inspect the latest workflow on GitHub.</p></section>';
}
