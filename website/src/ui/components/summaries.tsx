/** Small pictures of the planner's data, shared by several staff pages. */

import {
  mdiAccountGroup,
  mdiBookOpenVariant,
  mdiCheckCircle,
  mdiClockOutline,
  mdiSilverwareForkKnife,
} from "@mdi/js";
import type { Counts } from "../../database/repository";
import { PERIODS } from "../../domain/rules";
import type { Satisfaction } from "../../domain/types";
import { Icon } from "./icon";

export function MetricStrip({ counts }: { counts: Counts }) {
  const metrics = [
    {
      icon: mdiAccountGroup,
      value: `${counts.students} students`,
      label: counts.students ? "Preferences saved" : "Import responses next",
      isReady: counts.students > 0,
    },
    {
      icon: mdiBookOpenVariant,
      value: `${counts.seminars} seminars`,
      label: counts.seminars ? "Capacities set" : "Import seminars first",
      isReady: counts.seminars > 0,
    },
    {
      icon: mdiClockOutline,
      value: `${PERIODS.length} periods`,
      label: "Periods configured",
      isReady: true,
    },
    {
      icon: mdiSilverwareForkKnife,
      value: "Lunch enabled",
      label: "Lunch pattern set",
      isReady: true,
    },
  ];
  return (
    <ul class="metric-strip surface">
      {metrics.map((metric) => (
        <li key={metric.icon}>
          <Icon path={metric.icon} size={32} class="metric-icon" />
          <div>
            <strong>{metric.value}</strong>
            <span class="hint">{metric.label}</span>
          </div>
          {metric.isReady && <Icon path={mdiCheckCircle} size={16} class="ok" />}
        </li>
      ))}
    </ul>
  );
}

export function SatisfactionBar({ satisfaction }: { satisfaction: Satisfaction | null }) {
  const total = Math.max(1, satisfaction?.studentsTotal ?? 0);
  const parts = [
    { key: "first", label: "1st choice", count: satisfaction?.firstChoice ?? 0 },
    { key: "second", label: "2nd choice", count: satisfaction?.secondChoice ?? 0 },
    { key: "third", label: "3rd choice", count: satisfaction?.thirdChoice ?? 0 },
    {
      key: "lower",
      label: "4th+ / unranked",
      count: (satisfaction?.fourthOrLower ?? 0) + (satisfaction?.unranked ?? 0),
    },
  ];
  return (
    <div class="satisfaction">
      <div class="track" aria-hidden="true">
        {parts.map((part) => (
          <div
            key={part.key}
            class={part.key}
            style={{ width: `${(100 * part.count) / total}%` }}
          />
        ))}
      </div>
      <ul class="legend">
        {parts.map((part) => (
          <li key={part.key}>
            <span class={`dot ${part.key}`} />
            {part.label} {Math.round((100 * part.count) / total)}% ({part.count})
          </li>
        ))}
      </ul>
    </div>
  );
}
