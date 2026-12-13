(() => {
  const canvas = document.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const theme = document.querySelector("#theme");
  const cities = document.querySelectorAll(".cities button");
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let zone = local;
  let paper = false;
  let hour = 0;
  let phase = 0;
  let pointer = null;
  let width, height, cols, rows, dx, dy;
  function noise(x, y = 0) {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
  }
  function ridge(x, layer) {
    const t = x * 8 + layer * 11;
    let sum = 0;
    for (let f = 1; f <= 64; f *= 2) {
      const a = Math.floor(t * f);
      const p = t * f - a;
      sum += ((1 - p) * noise(a) + p * noise(a + 1) - 0.5) / f ** 0.8;
    }
    return sum;
  }
  function draw() {
    if (!cols) return;
    const dark = hour < 6 || hour >= 18;
    const colors = paper
      ? ["#bccae0", "#94add0", "#6888ba", "#476aaa", "#244888", "#162e65", "#132352", "#2056b3"]
      : ["#1b2b48", "#243e68", "#36598d", "#487aba", "#72a1e4", "#94c8fb", "#c7e6ff", "#fff0bc"];
    if (!dark && !paper) colors[7] = "#ffd08c";
    const horizon = Math.floor(rows * 0.69);
    const radius = Math.min(height * 0.129, width * 0.094);
    const sun = width * (0.5 + 0.14 * Math.sin(((hour - 12) * Math.PI) / 12));
    const top = height * (0.26 + 0.065 * Math.cos((hour * Math.PI) / 6));
    ctx.clearRect(0, 0, width, height);
    for (let c = 0; c < cols; c++) {
      const x = c / cols;
      const slope = Math.abs(x - 0.5) * 2;
      const parallax = pointer ? (pointer.x / width - 0.5) * 0.035 : 0;
      const peaks = [0, 1, 2].map(
        (k) => rows * (0.42 + k * 0.107 - slope * (0.235 - k * 0.043) + ridge(x + parallax * (k + 1), k) * 0.195),
      );
      const tree = Math.floor(c / 5);
      const pine = peaks[2] - noise(tree, 1) * rows * 0.14 + Math.abs((c % 5) - 2) * 1.5;
      for (let r = 0; r < rows; r++) {
        const px = c * dx,
          py = r * dy;
        const n = noise(c, r);
        let char = "",
          ink = 0;
        const u = (px - sun) / radius,
          v = (py - top) / radius;
        const disk = Math.hypot(u, v);
        if (disk < 1 && (!dark || Math.hypot(u - 0.47, v + 0.24) > 0.85)) {
          char = disk > 0.92 ? "+" : n > 0.55 ? "@" : "#";
          ink = 7;
        } else if (n > 0.986) {
          char = n > 0.998 ? "+" : ".";
          ink = dark ? 4 : 2;
        } else if (disk < 1.6 && n > 0.55) {
          char = ".";
          ink = 1;
        }
        for (let k = 0; k < 3; k++) {
          const depth = r - peaks[k];
          if (depth < 0) continue;
          const tone = Math.max(
            0,
            Math.min(5, Math.floor(3.6 + ridge(x + r * 0.004, k + 4) * 3 + n * 2 - depth * 0.24)),
          );
          char = ".:+=#@"[tone];
          ink = Math.min(6, k + Math.floor(tone * 0.7) + 1);
          if (depth < 1) {
            char = "^";
            ink = k + 4;
          }
        }
        if (r >= pine && r <= peaks[2] + 2 && pine < horizon - 1) {
          char = r - pine < 1 ? "^" : "A";
          ink = 6;
        }
        if (r >= horizon && peaks[2] > horizon) {
          const wave = Math.sin(c * 0.31 + r * 2 + phase);
          const reflection = Math.abs(u + wave * 0.22);
          char = n > 0.63 ? (wave > 0 ? "-" : "~") : ".";
          ink = reflection < 0.76 && wave > 0.15 ? 6 : n > 0.85 ? 3 : 1;
          if (r === horizon) {
            char = "=";
            ink = 4;
          }
        }
        if (pointer && !reduce.matches) {
          const d = Math.hypot(px - pointer.x, py - pointer.y);
          if (d < 48 && n > d / 52) {
            char = d < 18 ? "+" : "x";
            ink = 7;
          }
        }
        if (char) {
          ctx.fillStyle = colors[ink];
          ctx.fillText(char, px, py);
        }
      }
    }
  }
  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const scale = Math.min(devicePixelRatio, 2);
    canvas.width = width * scale;
    canvas.height = height * scale;
    ctx.scale(scale, scale);
    const size = Math.max(9, Math.min(14, width / 116));
    ctx.font = `${size}px DM,monospace`;
    ctx.textBaseline = "top";
    dx = size * 0.61;
    dy = size * 0.9;
    cols = Math.ceil(width / dx);
    rows = Math.ceil(height / dy);
    draw();
  }
  function tick() {
    const now = new Date();
    const label = now.toLocaleTimeString("en-GB", { timeZone: zone, hourCycle: "h23" });
    document.querySelector("time").textContent = label;
    document.querySelector("#place").textContent = zone.split("/").pop().replaceAll("_", " ");
    const next = Number(label.slice(0, 2)) + Number(label.slice(3, 5)) / 60;
    if (hour !== next || !reduce.matches) {
      hour = next;
      phase += 0.7;
      draw();
    }
  }
  for (const button of cities) {
    button.onclick = () => {
      zone = button.dataset.zone === "local" ? local : button.dataset.zone;
      for (const city of cities) city.setAttribute("aria-pressed", String(city === button));
      tick();
      draw();
    };
  }
  function setTheme(value) {
    paper = value;
    document.documentElement.classList.toggle("paper", paper);
    theme.textContent = paper ? "☾" : "☼";
    theme.setAttribute("aria-label", paper ? "Switch to dark mode" : "Switch to light mode");
    draw();
  }
  theme.onclick = () => {
    setTheme(!paper);
    try {
      localStorage.setItem("paper", String(paper));
    } catch {}
  };
  try {
    setTheme(localStorage.getItem("paper") === "true");
  } catch {}
  let frame;
  canvas.onpointermove = (e) => {
    if (reduce.matches) return;
    pointer = { x: e.offsetX, y: e.offsetY };
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = null;
        draw();
      });
  };
  canvas.onpointerleave = () => {
    pointer = null;
    draw();
  };
  new ResizeObserver(resize).observe(canvas);
  document.fonts.ready.then(resize);
  tick();
  setInterval(() => {
    if (!document.hidden && canvas.getBoundingClientRect().bottom > 0) tick();
  }, 1000);
})();
