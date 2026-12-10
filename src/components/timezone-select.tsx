"use client";

import { Globe } from "lucide-react";
import * as React from "react";
import { Combobox } from "~/components/ui/combobox";
import { allTimeZones, tzCity, tzOffsetLabel } from "~/lib/format";

export function TimezoneSelect({
  value,
  onChange,
  className,
}: {
  value: string;
  onChange: (tz: string) => void;
  className?: string;
}) {
  // Intl's zone list and offset names differ between the server (Node) and
  // browsers, so the first render shows only the city name. That keeps
  // hydration exact; the full list is built once mounted.
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  const options = React.useMemo(() => {
    if (!mounted) return [{ value, label: tzCity(value), icon: <Globe /> }];
    const now = Date.now();
    const zones = allTimeZones();
    if (!zones.includes(value)) zones.unshift(value);
    return zones.map((tz) => ({
      value: tz,
      label: `${tzCity(tz)} · ${tzOffsetLabel(tz, now)}`,
      description: tz.includes("/") ? tz.split("/")[0]?.replace(/_/g, " ") : undefined,
      keywords: [tz, tz.replace(/_/g, " ")],
      icon: <Globe />,
    }));
  }, [value, mounted]);
  return (
    <Combobox
      aria-label="Time zone"
      options={options}
      value={value}
      onValueChange={(v) => v && onChange(v)}
      searchPlaceholder="Search city or region…"
      emptyText="No matching time zone"
      className={className}
    />
  );
}
