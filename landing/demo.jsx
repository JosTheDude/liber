import { createRoot } from "react-dom/client";
import { BookingFlow } from "~/components/booking/booking-flow";

const data = {
  demo: true,
  owner: { name: "Alex Morgan", timezone: "Europe/London", timeFormat: "12h", weekStart: "monday", accent: "#7665ee" },
  eventType: {
    slug: "intro",
    title: "Intro call",
    description: "Let’s meet and talk about what you’re building.",
    durations: [15, 30, 60],
    defaultDuration: 30,
    locations: [{ kind: "google_meet", label: "Google Meet" }],
    questions: [],
    askNotes: true,
  },
};
const root = createRoot(document.getElementById("booking"));
let version = 0;
function reset() {
  root.render(<BookingFlow key={++version} data={data} />);
}
reset();
document.getElementById("reset").onclick = reset;
