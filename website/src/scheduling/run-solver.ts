/** Starts the solver's thread, waits for its answer, and always shuts it down again. */

import { SOLVER_TIME_LIMIT_SECONDS } from "../domain/rules";
import type { SchedulingProblem, SchedulingRules } from "../domain/types";
import type { SolverRequest, SolverResponse } from "./solver";
import type { WorkerReply } from "./solver.worker";

/** Time for loading the solver and reading the answer, on top of the solving itself. */
const GRACE_SECONDS = 45;

export function runSolver(
  problem: SchedulingProblem,
  rules: SchedulingRules,
): Promise<SolverResponse> {
  const request: SolverRequest = {
    students: problem.students,
    sessions: problem.sessions.map(({ seminarId, period, capacity }) => ({
      seminarId,
      period,
      capacity,
    })),
    rules,
  };
  const worker = new Worker(new URL("./solver.worker.ts", import.meta.url), { type: "module" });
  let timer: ReturnType<typeof setTimeout>;
  return new Promise<SolverResponse>((resolve, reject) => {
    const failed = () =>
      reject(new Error("The scheduler stopped working. Reload the page and try again."));
    timer = setTimeout(failed, (SOLVER_TIME_LIMIT_SECONDS + GRACE_SECONDS) * 1000);
    worker.onerror = failed;
    worker.onmessageerror = failed;
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (data.ok) resolve(data.response);
      else reject(new Error(data.error));
    };
    worker.postMessage(request);
  }).finally(() => {
    clearTimeout(timer);
    worker.terminate();
  });
}
