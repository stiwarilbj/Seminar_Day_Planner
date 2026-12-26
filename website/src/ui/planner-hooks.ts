import { useLayoutEffect, useReducer, useRef } from "preact/hooks";
import type { PlannerDatabase } from "../database/planner-database";
import { type PlannerStore, plannerStore } from "../storage/planner-store";

/** Draw the component again whenever the planner changes. */
export function usePlanner(): PlannerStore {
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  // Not useEffect: that starts listening a moment later and could miss the first change.
  useLayoutEffect(() => plannerStore.subscribe(() => redraw(undefined)), []);
  return plannerStore;
}

/** Read from the database once per change, not once per keystroke. */
export function usePlannerData<T>(read: (db: PlannerDatabase) => T): T {
  const { db, revision } = plannerStore;
  const last = useRef<{ db: PlannerDatabase; revision: number; value: T } | null>(null);
  if (last.current?.db !== db || last.current.revision !== revision) {
    last.current = { db, revision, value: read(db) };
  }
  return last.current.value;
}
