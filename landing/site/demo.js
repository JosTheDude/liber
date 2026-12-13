const get = (id) => document.getElementById(id);
const today = new Date();
today.setHours(0, 0, 0, 0);
const month = new Date(today.getFullYear(), today.getMonth(), 1);
let selected;
let military = false;
const fmt = (date, options) => date.toLocaleDateString("en-US", options);
function button(label, action) {
  const el = document.createElement("button");
  el.type = "button";
  el.textContent = label;
  el.onclick = action;
  return el;
}
function render() {
  const days = get("days");
  days.replaceChildren();
  get("month").textContent = fmt(month, { month: "long", year: "numeric" });
  get("prev").disabled = month <= today;
  selected = undefined;
  for (const day of "Mo Tu We Th Fr Sa Su".split(" ")) {
    const el = document.createElement("span");
    el.textContent = day;
    days.append(el);
  }
  for (let n = 1; n <= 31; n++) {
    const d = new Date(month.getFullYear(), month.getMonth(), n);
    if (d.getMonth() !== month.getMonth()) break;
    const weekday = (d.getDay() + 6) % 7;
    const el = button(n, () => choose(d, el));
    if (n === 1) el.style.gridColumnStart = weekday + 1;
    days.append(el);
    if (d <= today || weekday >= 5) el.disabled = true;
    else {
      el.setAttribute("aria-pressed", "false");
      if (!selected) choose(d, el);
    }
  }
  if (!selected) {
    get("date").textContent = "No openings";
    get("slots").replaceChildren(button("Next month", () => move(1)));
  }
}
function choose(d, el) {
  get("days").querySelector("[aria-pressed=true]")?.setAttribute("aria-pressed", "false");
  el.setAttribute("aria-pressed", "true");
  selected = d;
  get("date").textContent = fmt(d, { weekday: "short", month: "short", day: "numeric" });
  times();
}
function times() {
  get("format").textContent = military ? "24h" : "12h";
  if (!selected) return;
  const slots = get("slots");
  slots.replaceChildren();
  const duration = Number(get("duration").value);
  for (const hour of [9, 10, 11, 13, 14, 16]) {
    const start = new Date(selected);
    start.setHours(hour, ((selected.getDate() + hour) % 2) * 30);
    const time = start.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: !military });
    const pick = button(time, () => {
      const description = document.createElement("p");
      description.textContent = get("date").textContent + " at " + time + " · " + duration + " minutes";
      const confirm = button("Confirm demo", () => {
        description.textContent = "Demo complete. No event was added to your calendar.";
        slots.replaceChildren(description, button("Try again", times));
        slots.lastChild.focus();
      });
      confirm.className = "primary";
      slots.replaceChildren(description, confirm, button("Back", times));
      confirm.focus();
    });
    slots.append(pick);
  }
}
function move(delta) {
  month.setMonth(month.getMonth() + delta);
  render();
}
get("prev").onclick = () => move(-1);
get("next").onclick = () => move(1);
get("format").onclick = () => {
  military = !military;
  times();
};
get("duration").onchange = times;
if (today.getDate() >= 26) month.setMonth(month.getMonth() + 1);
render();
