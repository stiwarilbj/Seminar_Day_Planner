/**
 * The planner that is open in this tab. Pages read from it, change it, and are told when it
 * changes.
 *
 * Everything lives in this tab's memory. It is written to this computer only after staff turn on
 * "Save on this computer", and then only in encrypted form. Nothing is ever sent anywhere.
 */

import { PlannerDatabase } from "../database/planner-database";
import { savePlannerDetails } from "../database/repository";
import { DEFAULT_EVENT, DEFAULT_SCHOOL, DEMO_PASSWORD } from "../domain/rules";
import { type PlannerDetails, PlannerError } from "../domain/types";
import { checkNewPassword } from "../domain/validation";
import { type DeviceStore, deviceStore } from "./device-store";
import { claimTab } from "./tab-lock";
import { Vault } from "./vault";

/**
 * - none: nothing is open and nothing is saved on this computer.
 * - saved: a planner is saved here and needs its password.
 * - locked: a planner is open, but the staff pages need the password again.
 * - open: staff are signed in.
 */
export type Phase = "loading" | "none" | "saved" | "locked" | "open";
export type SaveState = "off" | "saving" | "saved" | "failed";

interface OpenPlanner {
  db: PlannerDatabase;
  vault: Vault;
  isDemo: boolean;
  /** Counts changes, so we know which ones have been saved. */
  revision: number;
  deviceRevision: number;
  backupRevision: number;
}

export interface Backup {
  filename: string;
  bytes: Uint8Array;
}

function requireUsablePassword(password: string): void {
  const problem = checkNewPassword(password);
  if (problem) throw new PlannerError(problem);
}

export class PlannerStore {
  phase: Phase = "loading";
  saveState: SaveState = "off";

  readonly #device: DeviceStore;
  readonly #listeners = new Set<() => void>();
  #planner: OpenPlanner | null = null;
  #releaseTab: (() => void) | null = null;
  #saving: Promise<void> = Promise.resolve();

  constructor(device: DeviceStore = deviceStore) {
    this.#device = device;
  }

  // Reading

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  get #open(): OpenPlanner {
    if (!this.#planner) throw new PlannerError("No planner is open.");
    return this.#planner;
  }

  get db(): PlannerDatabase {
    return this.#open.db;
  }

  get isDemo(): boolean {
    return this.#planner?.isDemo ?? false;
  }

  get isSavedOnDevice(): boolean {
    return this.saveState !== "off";
  }

  get revision(): number {
    return this.#planner?.revision ?? 0;
  }

  /** True when closing the tab now would lose changes. */
  get hasUnsavedWork(): boolean {
    const planner = this.#planner;
    if (!planner || planner.isDemo) return false;
    return planner.revision > Math.max(planner.deviceRevision, planner.backupRevision);
  }

  // Opening and closing

  /** Look for a planner saved on this computer. */
  async start(): Promise<void> {
    let saved: Uint8Array | null = null;
    try {
      saved = await this.#device.load();
    } catch {
      // Some private windows have no storage. The planner still works without it.
    }
    this.phase = saved ? "saved" : "none";
    this.#notify();
  }

  async create(details: PlannerDetails, password: string, saveOnDevice: boolean): Promise<void> {
    requireUsablePassword(password);
    const db = await PlannerDatabase.create();
    db.transaction(() => savePlannerDetails(db, details));
    this.#hold(db, await Vault.create(password));
    if (saveOnDevice) {
      try {
        await this.saveOnDevice();
      } catch (error) {
        this.#letGo();
        await this.start();
        throw error;
      }
    }
    this.#enter("open");
  }

  /** `fill` adds the fictional data. The demo is never saved. */
  async openDemo(fill: (db: PlannerDatabase) => Promise<void>): Promise<void> {
    const db = await PlannerDatabase.create();
    db.transaction(() =>
      savePlannerDetails(db, {
        schoolName: DEFAULT_SCHOOL,
        eventName: DEFAULT_EVENT,
        emailDomain: "",
        responsesClose: "",
      }),
    );
    await fill(db);
    this.#hold(db, await Vault.create(DEMO_PASSWORD), true);
    this.#enter("open");
  }

  async openBackup(sealed: Uint8Array, password: string): Promise<void> {
    await this.#unseal(sealed, password);
    this.#enter("open");
  }

  /** Sign in to the open planner, or to the one saved on this computer. */
  async signIn(password: string): Promise<void> {
    if (this.#planner) {
      if (!(await this.#planner.vault.matches(password))) {
        throw new PlannerError("That password did not match.");
      }
    } else {
      await this.#claimTab();
      try {
        const sealed = await this.#device.load();
        if (!sealed) throw new PlannerError("The saved planner is gone. Reload this page.");
        await this.#unseal(sealed, password);
        this.saveState = "saved";
      } catch (error) {
        this.#freeTab();
        throw error;
      }
    }
    this.#enter("open");
  }

  /** Close the staff pages. The student form keeps working. */
  lock(): void {
    if (this.phase === "open") this.#enter("locked");
  }

  async closeDemo(): Promise<void> {
    if (this.isDemo) this.#letGo();
    await this.start();
  }

  /** Erase the open planner and the copy saved on this computer. */
  async deleteEverything(): Promise<void> {
    if (this.phase === "saved") await this.#claimTab();
    if (this.phase === "saved" || this.isSavedOnDevice) await this.#eraseFromDevice();
    this.#letGo();
    await this.start();
  }

  // Changing

  /** Make a change. If any part of it fails, none of it happens. */
  change<T>(work: (db: PlannerDatabase) => T): T {
    const planner = this.#open;
    const result = planner.db.transaction(() => work(planner.db));
    planner.revision += 1;
    if (this.isSavedOnDevice) void this.save();
    this.#notify();
    return result;
  }

  async changePassword(current: string, next: string): Promise<void> {
    const planner = this.#open;
    if (!(await planner.vault.matches(current))) {
      throw new PlannerError("The current password did not match.");
    }
    requireUsablePassword(next);
    planner.vault = await Vault.create(next);
    planner.revision += 1;
    if (this.isSavedOnDevice) await this.save();
    this.#notify();
  }

  // Saving

  async saveOnDevice(): Promise<void> {
    if (this.isDemo) throw new PlannerError("The demo is never saved.");
    if (this.isSavedOnDevice) return;
    await this.#claimTab();
    try {
      if (await this.#device.load()) {
        throw new PlannerError(
          "Another planner is already saved on this computer. Reload this page to open it.",
        );
      }
      await this.save();
      if ((this.saveState as SaveState) === "failed") {
        throw new PlannerError("This browser would not save the planner. Download a backup.");
      }
    } catch (error) {
      this.saveState = "off";
      this.#freeTab();
      this.#notify();
      throw error;
    }
    // Ask the browser not to clear the planner when the disk is nearly full.
    void navigator.storage?.persist?.().catch(() => undefined);
  }

  async stopSavingOnDevice(): Promise<void> {
    const planner = this.#open;
    await this.#eraseFromDevice();
    planner.deviceRevision = 0;
    planner.revision += 1; // The only copy is in this tab again, so closing it needs a warning.
    this.#freeTab();
    this.#notify();
  }

  /** Save now. Changes made while a save is running are picked up by the next one. */
  save(): Promise<void> {
    const planner = this.#open;
    this.saveState = "saving";
    this.#notify();
    this.#saving = this.#saving.then(async () => {
      const isStopped = () => this.#planner !== planner || !this.isSavedOnDevice;
      if (isStopped()) return;
      const { revision } = planner;
      let state: SaveState = "saved";
      if (planner.deviceRevision < revision || revision === 0) {
        try {
          await this.#device.save(await planner.vault.seal(planner.db.export()));
          planner.deviceRevision = revision;
        } catch {
          state = "failed";
        }
      }
      if (planner.revision !== revision || isStopped()) return;
      this.saveState = state;
      this.#notify();
    });
    return this.#saving;
  }

  async makeBackup(): Promise<Backup> {
    const planner = this.#open;
    const { revision } = planner;
    const bytes = await planner.vault.seal(planner.db.export());
    planner.backupRevision = revision;
    this.#notify();
    const now = new Date();
    const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
      .map((part) => String(part).padStart(2, "0"))
      .join("-");
    return { filename: `seminar-day-backup-${date}.sdplanner`, bytes };
  }

  // Internals

  /** Erase the saved copy once any running save is done, so that no save can write it back. */
  async #eraseFromDevice(): Promise<void> {
    this.saveState = "off";
    const erasing = this.#saving.then(() => this.#device.remove());
    this.#saving = erasing.catch(() => undefined);
    try {
      await erasing;
    } catch (error) {
      // The copy is still there, so keep it up to date.
      if (this.#planner) await this.save();
      else this.#freeTab();
      throw error;
    }
  }

  async #unseal(sealed: Uint8Array, password: string): Promise<void> {
    const { vault, contents } = await Vault.open(sealed, password);
    this.#hold(await PlannerDatabase.open(contents), vault);
  }

  #hold(db: PlannerDatabase, vault: Vault, isDemo = false): void {
    this.#planner?.db.close();
    this.#planner = { db, vault, isDemo, revision: 0, deviceRevision: 0, backupRevision: 0 };
  }

  #letGo(): void {
    this.#planner?.db.close();
    this.#planner = null;
    this.phase = "loading";
    this.saveState = "off";
    this.#freeTab();
  }

  #enter(phase: Phase): void {
    this.phase = phase;
    this.#notify();
  }

  async #claimTab(): Promise<void> {
    this.#releaseTab = await claimTab();
    if (!this.#releaseTab) {
      throw new PlannerError(
        "This planner is open in another tab. Close that tab, then try again.",
      );
    }
  }

  #freeTab(): void {
    this.#releaseTab?.();
    this.#releaseTab = null;
  }

  #notify(): void {
    for (const listener of this.#listeners) listener();
  }
}

export const plannerStore = new PlannerStore();
