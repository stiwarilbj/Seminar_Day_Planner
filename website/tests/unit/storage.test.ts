import { beforeEach, describe, expect, test, vi } from "vitest";
import { getCounts, getPlannerDetails, saveSeminar } from "../../src/database/repository";
import type { DeviceStore } from "../../src/storage/device-store";
import { PlannerStore } from "../../src/storage/planner-store";
import { Vault } from "../../src/storage/vault";
import { bytes, seminar } from "../helpers";

const PASSWORD = "correct horse battery";
const DETAILS = {
  schoolName: "Unmistakable High School",
  eventName: "Seminar Day",
  emailDomain: "",
  responsesClose: "",
};
const text = (value: Uint8Array | null) => Buffer.from(value ?? []).toString("latin1");

describe("the vault", () => {
  test("opens what it sealed, and only with the same password", async () => {
    const vault = await Vault.create(PASSWORD);
    const sealed = await vault.seal(bytes("Maya Anderson"));

    const { contents } = await Vault.open(sealed, PASSWORD);
    expect(text(contents)).toBe("Maya Anderson");
    await expect(Vault.open(sealed, `${PASSWORD}!`)).rejects.toThrow("did not match");
    expect(await vault.matches(PASSWORD)).toBe(true);
    expect(await vault.matches("Correct horse battery")).toBe(false);
  });

  test("hides the contents and never repeats itself", async () => {
    const vault = await Vault.create(PASSWORD);
    const [first, second] = await Promise.all([
      vault.seal(bytes("Maya Anderson")),
      vault.seal(bytes("Maya Anderson")),
    ]);
    expect(text(first)).not.toContain("Maya");
    expect(text(first).split("\n")[1]).not.toBe(text(second).split("\n")[1]);
    expect(JSON.parse(text(first).split("\n")[0] ?? "")).toMatchObject({ iterations: 600_000 });
  });

  test("notices any change to the file", async () => {
    const sealed = await (await Vault.create(PASSWORD)).seal(bytes("Maya Anderson"));
    const changedData = sealed.slice();
    changedData[sealed.length - 1] = (changedData[sealed.length - 1] ?? 0) ^ 1;
    await expect(Vault.open(changedData, PASSWORD)).rejects.toThrow("did not match");

    const header = text(sealed).split("\n")[0] ?? "";
    const withHeader = (changed: string) =>
      new Uint8Array(Buffer.from(text(sealed).replace(header, changed), "latin1"));
    for (const changed of [
      header.replace("600000", "1"),
      header.replace("600000", "99999999999"),
      header.replace('"salt":"', '"salt":"zz'),
    ]) {
      await expect(Vault.open(withHeader(changed), PASSWORD)).rejects.toThrow("is damaged");
    }
    const newer = withHeader(header.replace('"version":1', '"version":2'));
    await expect(Vault.open(newer, PASSWORD)).rejects.toThrow("newer version");
  });

  test.each(["", "\n", "not json\n", "null\n", '{"format":"other"}\n', "x".repeat(5000)])(
    "refuses other files: %j",
    async (content) => {
      await expect(Vault.open(bytes(content), PASSWORD)).rejects.toThrow("is not a Seminar Day");
    },
  );
});

describe("the planner store", () => {
  let saved: Uint8Array | null;
  let device: DeviceStore;
  let store: PlannerStore;

  /** What a visitor gets after reloading the page. */
  const reload = async () => {
    const next = new PlannerStore(device);
    await next.start();
    return next;
  };
  const addSeminar = (title: string) =>
    store.change((db) => saveSeminar(db, seminar({ title, presenter: title, room: title })));

  beforeEach(async () => {
    saved = null;
    device = {
      load: vi.fn(async () => saved),
      save: vi.fn(async (sealed) => {
        saved = sealed;
      }),
      remove: vi.fn(async () => {
        saved = null;
      }),
    };
    store = await reload();
  });

  test("saves nothing on the computer unless asked, and warns before work is lost", async () => {
    expect(store.phase).toBe("none");
    await store.create(DETAILS, PASSWORD, false);
    expect(store.hasUnsavedWork).toBe(false);
    addSeminar("Robotics Lab");
    expect(store.hasUnsavedWork).toBe(true);
    expect(device.save).not.toHaveBeenCalled();
    expect((await reload()).phase).toBe("none");
  });

  test("keeps an encrypted copy up to date once saving is on", async () => {
    await store.create(DETAILS, PASSWORD, true);
    addSeminar("Robotics Lab");
    addSeminar("Mock Trial");
    expect(store.saveState).toBe("saving");
    await store.save();
    expect(store.saveState).toBe("saved");
    expect(store.hasUnsavedWork).toBe(false);
    expect(text(saved)).not.toContain("Unmistakable");
    expect(text(saved)).not.toContain("Robotics");

    store = await reload();
    expect(store.phase).toBe("saved");
    await expect(store.signIn("wrong password")).rejects.toThrow("did not match");
    expect(store.phase).toBe("saved");
    await store.signIn(PASSWORD);
    expect(getCounts(store.db).seminars).toBe(2);
    addSeminar("Film Scoring");
    await store.save();

    store = await reload();
    await store.signIn(PASSWORD);
    expect(getCounts(store.db).seminars).toBe(3);
  });

  test("says so when a save fails, and recovers", async () => {
    await store.create(DETAILS, PASSWORD, true);
    vi.mocked(device.save).mockRejectedValueOnce(new Error("Disk full"));
    addSeminar("Robotics Lab");
    await vi.waitFor(() => expect(store.saveState).toBe("failed"));
    expect(store.hasUnsavedWork).toBe(true);
    await store.save();
    expect(store.saveState).toBe("saved");
    expect(store.hasUnsavedWork).toBe(false);
  });

  test("does not start saving when the browser cannot, or over another planner", async () => {
    vi.mocked(device.save).mockRejectedValueOnce(new Error("No storage"));
    await expect(store.create(DETAILS, PASSWORD, true)).rejects.toThrow("would not save");
    expect(store.phase).toBe("none");

    await store.create(DETAILS, PASSWORD, false);
    saved = bytes("someone else's planner");
    await expect(store.saveOnDevice()).rejects.toThrow("Another planner is already saved");
    expect(text(saved)).toBe("someone else's planner");
    expect(store.isSavedOnDevice).toBe(false);
  });

  test("works without any storage at all", async () => {
    vi.mocked(device.load).mockRejectedValue(new Error("Blocked"));
    vi.mocked(device.remove).mockRejectedValue(new Error("Blocked"));
    store = await reload();
    await store.create(DETAILS, PASSWORD, false);
    addSeminar("Robotics Lab");
    await store.deleteEverything();
    expect(store.phase).toBe("none");
  });

  test("stops saving, and then the tab holds the only copy", async () => {
    await store.create(DETAILS, PASSWORD, true);
    await store.stopSavingOnDevice();
    expect(saved).toBeNull();
    expect(store.isSavedOnDevice).toBe(false);
    expect(store.hasUnsavedWork).toBe(true);
  });

  test.each(["stopSavingOnDevice", "deleteEverything"] as const)(
    "a change made during %s does not write the copy back",
    async (erase) => {
      await store.create(DETAILS, PASSWORD, true);
      addSeminar("Robotics Lab"); // Its save is still running when the erasing starts.
      vi.mocked(device.remove).mockImplementationOnce(async () => {
        addSeminar("Film Scoring");
        saved = null;
      });
      const erasing = store[erase]();
      addSeminar("Mock Trial");
      await erasing;
      await new Promise((resolve) => setTimeout(resolve, 200)); // Time for a stray save to finish.
      expect(saved).toBeNull();
      expect(store.saveState).toBe("off");
    },
  );

  test("keeps saving when the copy cannot be erased", async () => {
    await store.create(DETAILS, PASSWORD, true);
    vi.mocked(device.remove).mockRejectedValueOnce(new Error("Blocked"));
    const erasing = store.stopSavingOnDevice();
    addSeminar("Robotics Lab");
    await expect(erasing).rejects.toThrow("Blocked");
    expect(store.saveState).toBe("saved");
    expect(store.hasUnsavedWork).toBe(false);
    store = await reload();
    await store.signIn(PASSWORD);
    expect(getCounts(store.db).seminars).toBe(1);
  });

  test("restores a backup file", async () => {
    await store.create(DETAILS, PASSWORD, false);
    addSeminar("Robotics Lab");
    const backup = await store.makeBackup();
    expect(backup.filename).toMatch(/^seminar-day-backup-\d{4}-\d\d-\d\d\.sdplanner$/);
    expect(store.hasUnsavedWork).toBe(false);

    store = await reload();
    await store.openBackup(backup.bytes, PASSWORD);
    expect(getPlannerDetails(store.db)).toEqual(DETAILS);
    expect(getCounts(store.db).seminars).toBe(1);
    expect(saved).toBeNull();
  });

  test("locks the staff pages until the password is typed again", async () => {
    await store.create(DETAILS, PASSWORD, false);
    store.lock();
    expect(store.phase).toBe("locked");
    addSeminar("Saved from the student form");
    await expect(store.signIn("wrong password")).rejects.toThrow("did not match");
    expect(store.phase).toBe("locked");
    await store.signIn(PASSWORD);
    expect(getCounts(store.db).seminars).toBe(1);
  });

  test("changes the password of the saved copy", async () => {
    const next = "another long password";
    await store.create(DETAILS, PASSWORD, true);
    await expect(store.changePassword("wrong password", next)).rejects.toThrow("did not match");
    await expect(store.changePassword(PASSWORD, "short")).rejects.toThrow("at least 10");
    await store.changePassword(PASSWORD, next);

    store = await reload();
    await expect(store.signIn(PASSWORD)).rejects.toThrow("did not match");
    await store.signIn(next);
    expect(store.phase).toBe("open");
  });

  test("refuses the public demo password for real data", async () => {
    await expect(store.create(DETAILS, "Seminar-Day", false)).rejects.toThrow("public demo");
  });

  test("never saves the demo", async () => {
    await store.openDemo(async (db) => {
      saveSeminar(db, seminar());
    });
    addSeminar("Mock Trial");
    expect(store.hasUnsavedWork).toBe(false);
    await expect(store.saveOnDevice()).rejects.toThrow("never saved");
    await store.closeDemo();
    expect(store.phase).toBe("none");
    expect(saved).toBeNull();
  });

  test("keeps the data when one part of a change fails", async () => {
    await store.create(DETAILS, PASSWORD, false);
    expect(() =>
      store.change((db) => {
        saveSeminar(db, seminar());
        throw new Error("Stopped halfway");
      }),
    ).toThrow("Stopped halfway");
    expect(getCounts(store.db).seminars).toBe(0);
    expect(store.hasUnsavedWork).toBe(false);
  });

  test("deletes everything", async () => {
    await store.create(DETAILS, PASSWORD, true);
    await store.deleteEverything();
    expect(saved).toBeNull();
    expect(store.phase).toBe("none");
    expect(() => store.db).toThrow("No planner is open");
  });
});
