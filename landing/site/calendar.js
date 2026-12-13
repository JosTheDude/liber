const scene = document.querySelector(".scene");
const object = scene.querySelector(".object");
const sheet = scene.querySelector(".sheet");
const day = new Date();
for (let depth = 36; depth > 0; depth--) {
  const layer = document.createElement("div");
  layer.style.transform = `translateZ(-${depth}px)`;
  object.querySelector(".stack").append(layer);
}
function update() {
  document.querySelector("#weekday").textContent = day.toLocaleDateString("en-US", { weekday: "long" });
  document.querySelector("#number").textContent = day.getDate();
  document.querySelector("#stamp").textContent = day.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}
update();
function flip(delta) {
  const page = sheet.cloneNode(true);
  day.setDate(day.getDate() + delta);
  update();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  page.inert = true;
  for (const el of page.querySelectorAll("[id]")) el.removeAttribute("id");
  object.append(page);
  const animation = page.animate(
    [{ transform: "translateZ(2px)" }, { transform: "translateZ(5px) rotateX(" + delta * 105 + "deg)", opacity: 0 }],
    { duration: 480, easing: "ease-in" },
  );
  animation.onfinish = () => page.remove();
}
let start,
  dragged = false;
let x = -24,
  y = 15;
sheet.onpointerdown = (e) => {
  dragged = false;
  start = { x: e.clientX, y: e.clientY, rx: x, ry: y };
  sheet.setPointerCapture(e.pointerId);
  object.style.transition = "none";
};
sheet.onpointermove = (e) => {
  if (!start) return;
  const dx = e.clientX - start.x,
    dy = e.clientY - start.y;
  if (Math.hypot(dx, dy) < 4) return;
  dragged = true;
  x = Math.max(-65, Math.min(65, start.rx + dx * 0.44));
  y = Math.max(-45, Math.min(45, start.ry - dy * 0.35));
  object.style.setProperty("--x", x + "deg");
  object.style.setProperty("--y", y + "deg");
};
sheet.onlostpointercapture = () => {
  start = null;
};
sheet.onclick = (e) => {
  if (!dragged || !e.detail) flip(1);
};
scene.querySelector(".controls button:first-child").onclick = () => flip(-1);
scene.querySelector(".controls button:last-child").onclick = () => flip(1);
