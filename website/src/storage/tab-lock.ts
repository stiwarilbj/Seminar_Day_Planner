/** Two tabs saving the same planner would overwrite each other, so only one tab may open it. */

const NAME = "seminar-day-planner";

/** Returns a function that lets other tabs in again, or null when another tab is using it. */
export function claimTab(): Promise<(() => void) | null> {
  if (!("locks" in navigator)) return Promise.resolve(() => undefined);
  return new Promise((resolve, reject) => {
    navigator.locks
      .request(NAME, { ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve(null);
          return undefined;
        }
        // The browser holds the lock until this promise settles, or until the tab closes.
        return new Promise<void>((release) => resolve(release));
      })
      .catch(reject);
  });
}
