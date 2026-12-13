import { useMemo } from "react";

function useQuery({ from, to, duration }, { enabled }) {
  return useMemo(() => {
    if (!enabled) return {};
    const slots = [];
    const hour = 3600000;
    for (let t = Math.ceil(from / hour) * hour; t < to; t += hour) {
      const d = new Date(t);
      if (d.getUTCDay() % 6 && [9, 10, 11, 13, 14, 15, 16, 17].includes(d.getUTCHours())) {
        slots.push(t);
        if (duration <= 30 && t + hour / 2 < to) slots.push(t + hour / 2);
      }
    }
    return { data: { slots } };
  }, [from, to, duration, enabled]);
}
export const api = {
  useUtils: () => ({ public: { slots: { prefetch() {}, invalidate() {} } } }),
  public: {
    slots: { useQuery },
    reschedule: { useMutation: () => ({}) },
    book: {
      useMutation: () => ({
        mutateAsync: async ({ start, duration }) => ({ status: "confirmed", start, end: start + duration * 60000 }),
      }),
    },
  },
};
