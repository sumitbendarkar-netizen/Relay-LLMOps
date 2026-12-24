// Two silk-like surfaces made from cubic Bézier curves. Purely decorative.
export function waves() {
  let paths = "";
  for (let i = 0; i < 68; i++) {
    const t = i / 67;
    paths += `<path d="M-40 ${128 + t * 42} C 130 ${20 + 210 * t}, 228 ${196 - 175 * t}, 372 ${89 - 40 * t} S 540 ${168 + 48 * t}, 710 ${36 + t * 53} S 887 ${-12 + t * 144}, 1030 ${22 + t * 101}" stroke="url(#emerald)" opacity="${0.32 + 0.45 * (1 - t)}" stroke-width=".8"/>`;
  }
  for (let i = 0; i < 54; i++) {
    const t = i / 53;
    paths += `<path d="M30 ${92 + 105 * t} C215 ${38 + t * 110},307 ${220 - t * 210},500 ${134 - t * 63} S 688 ${-75 + t * 104}, 842 ${54 + t * 62} S 963 ${110 - t * 41} 1030 ${32 - t * 55}" stroke="url(#mint)" opacity="${0.23 + 0.52 * (1 - t)}" stroke-width=".85"/>`;
  }
  return `<svg class="waves" aria-hidden="true" viewBox="0 0 1000 200" preserveAspectRatio="none" fill="none">
  <defs>
   <linearGradient id="emerald"><stop stop-color="#43cdab" stop-opacity="0"/><stop offset=".57" stop-color="#2de2a1"/><stop offset="1" stop-color="#b5ffdd"/></linearGradient>
   <linearGradient id="mint"><stop stop-color="#47e5db" stop-opacity="0"/><stop offset=".48" stop-color="#47e5db"/><stop offset="1" stop-color="#49ff99"/></linearGradient>
  </defs>${paths}</svg>`;
}

function smooth(points) {
  let line = "M" + points[0].join(" ");
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i],
      [px, py] = points[i - 1];
    const d = (x - px) * 0.39;
    line += ` C${px + d} ${py},${x - d} ${y},${x} ${y}`;
  }
  return line;
}

export function spark(values, id) {
  const max = Math.max(...values),
    min = Math.min(...values);
  const points = values.map((v, i) => [
    (i * 103) / Math.max(1, values.length - 1),
    38 - ((v - min) / (max - min || 1)) * 31,
  ]);
  const line = smooth(points);
  return `<svg class="spark" aria-hidden="true" viewBox="-2 0 112 52">
   <defs><linearGradient id="${id}" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".24"/><stop offset="1" stop-color="currentColor" stop-opacity=".01"/></linearGradient></defs>
   <path fill="url(#${id})" d="${line} L103 52 H0Z"/>
   <path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="${line}"/>
   <circle cx="103" cy="${points.at(-1)[1]}" r="3.2" fill="currentColor" stroke="#fff" stroke-width="1"/>
  </svg>`;
}

export function drawChart(r, mode) {
  const root = document.querySelector(".plot");
  const w = root.clientWidth || 600,
    h = 212;
  const isLoss = mode === "loss";
  const series = r.trials.map((t) =>
    isLoss ? t.loss : t.history.map((s) => s[mode]),
  );
  const colors = ["#04a579", "#8654e9"];
  const max = isLoss ? Math.ceil(Math.max(...series.flat())) : 100;
  const count = series[0].length;
  const x = (i) => 37 + (i * (w - 52)) / Math.max(1, count - 1);
  const y = (v) => 10 + (1 - v / max) * (h - 40);
  const labels = Array.from({ length: 5 }, (_, i) => (max * i) / 4);
  const ticks = isLoss
    ? [
        0,
        ...Array.from(
          { length: 6 },
          (_, i) => Math.round((count * (i + 1)) / 6) - 1,
        ),
      ]
    : series[0].map((_, i) => i);
  const lines = series
    .map((data, i) => {
      const coords = data.map((v, j) => [x(j), y(v)]);
      const d = smooth(coords);
      const color = colors[i % 2];
      return `<defs><linearGradient x2="0" y2="1" id="fill${i}"><stop stop-color="${color}" stop-opacity=".16"/><stop offset="1" stop-color="${color}" stop-opacity=".01"/></linearGradient></defs>
      <path d="${d} V${y(0)} H${x(0)}Z" fill="url(#fill${i})"/>
      <path d="${d}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round"/>
      ${coords.map(([cx, cy], j) => (j === count - 1 || !isLoss ? `<circle cx="${cx}" cy="${cy}" r="3.5" stroke="white" stroke-width="1.5" fill="${color}"/>` : "")).join("")}`;
    })
    .join("");
  root.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${isLoss ? "Loss per batch" : "Validation scores per epoch"} for both trials">
    ${labels.map((v) => `<path stroke="#e4e8e8" stroke-dasharray="4 4" d="M${x(0)} ${y(v)}H${x(count - 1)}"/><text x="26" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join("")}
    ${ticks.map((i) => `<text x="${x(i)}" y="${h - 5}" text-anchor="middle">${i + 1}</text>`).join("")}
    ${lines}
    <g class="cursor" visibility="hidden"><path stroke="#95a29f" stroke-dasharray="3 3" d="M0 8V${y(0)}"/></g>
    </svg><div class="tip" hidden></div>`;
  const tip = root.querySelector(".tip"),
    cursor = root.querySelector(".cursor");
  root.onpointermove = (e) => {
    const pos = e.clientX - root.getBoundingClientRect().left;
    const i = Math.min(
      count - 1,
      Math.max(0, Math.round(((pos - 37) / (w - 52)) * (count - 1))),
    );
    cursor.setAttribute("visibility", "visible");
    cursor.setAttribute("transform", `translate(${x(i)} 0)`);
    tip.hidden = false;
    tip.innerHTML = `<b>${isLoss ? "Step" : "Epoch"} ${i + 1}</b>${series.map((s, j) => `<div>${r.trials[j].name} &nbsp; ${s[i].toFixed(isLoss ? 4 : 2)}</div>`).join("")}`;
    tip.style.left = (x(i) > w - 146 ? x(i) - 140 : x(i) + 10) + "px";
  };
  root.onpointerleave = () => {
    tip.hidden = true;
    cursor.setAttribute("visibility", "hidden");
  };
}
