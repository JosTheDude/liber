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
  const options = React.useMemo(() => {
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
  }, [value]);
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
