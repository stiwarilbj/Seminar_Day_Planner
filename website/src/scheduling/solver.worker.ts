/** Runs the solver on its own thread, so the page stays responsive. */

import loadHighs from "highs";
import wasmUrl from "highs/runtime?url";
import { errorMessage } from "../domain/text";
import { type SolverRequest, type SolverResponse, solveSchedule } from "./solver";

export type WorkerReply = { ok: true; response: SolverResponse } | { ok: false; error: string };

self.onmessage = async (event: MessageEvent<SolverRequest>) => {
  let reply: WorkerReply;
  try {
    const highs = await loadHighs({ locateFile: () => wasmUrl });
    reply = { ok: true, response: solveSchedule(highs, event.data) };
  } catch (error) {
    reply = { ok: false, error: errorMessage(error) };
  }
  self.postMessage(reply);
};
