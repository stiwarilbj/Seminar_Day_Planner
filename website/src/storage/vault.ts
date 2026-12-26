/**
 * Encrypts a planner with its password, using only the browser's own cryptography.
 *
 * The same sealed bytes are used for the copy saved on this computer and for backup files:
 * one line of JSON that says how the key was made, a line break, then the encrypted database.
 * There is no way to recover a planner without its password.
 */

import { PlannerError } from "../domain/types";

const FORMAT = "seminar-day-planner";
const VERSION = 1;
/** PBKDF2-SHA256 rounds, as OWASP recommends. They make guessing a password slow. */
const ITERATIONS = 600_000;
const LINE_BREAK = 10;
/** The header is about 160 bytes. Anything longer is not one of our files. */
const MAX_HEADER_BYTES = 1000;

type Bytes = Uint8Array<ArrayBuffer>;

interface Header {
  format: typeof FORMAT;
  version: typeof VERSION;
  iterations: number;
  salt: string;
  iv: string;
}

const encode = (text: string): Bytes => new TextEncoder().encode(text);

const toHex = (bytes: Uint8Array): string =>
  [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");

const fromHex = (text: string): Bytes =>
  Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));

async function deriveKey(password: string, salt: Bytes, iterations: number): Promise<CryptoKey> {
  // Without normalizing, "é" typed on a Mac and on Windows could make two different keys.
  const secret = encode(password.normalize("NFKC"));
  const material = await crypto.subtle.importKey("raw", secret, "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

function readHeader(sealed: Uint8Array): { header: Header; headerBytes: Bytes; data: Bytes } {
  const end = sealed.subarray(0, MAX_HEADER_BYTES).indexOf(LINE_BREAK);
  const headerBytes = new Uint8Array(sealed.subarray(0, Math.max(end, 0)));
  let header: Partial<Header> | null = null;
  try {
    header = JSON.parse(new TextDecoder().decode(headerBytes));
  } catch {
    // Reported below.
  }
  if (header?.format !== FORMAT) {
    throw new PlannerError("This is not a Seminar Day Planner backup.");
  }
  if (header.version !== VERSION) {
    throw new PlannerError("A newer version of this site made this backup. Reload and try again.");
  }
  const { iterations, salt, iv } = header;
  if (
    // The limits stop a tampered file from weakening the key or freezing the page.
    !(Number.isInteger(iterations) && Number(iterations) >= 100_000 && Number(iterations) <= 1e7) ||
    !/^[0-9a-f]{32}$/.test(String(salt)) ||
    !/^[0-9a-f]{24}$/.test(String(iv))
  ) {
    throw new PlannerError("This backup is damaged.");
  }
  return { header: header as Header, headerBytes, data: new Uint8Array(sealed.subarray(end + 1)) };
}

export class Vault {
  readonly #key: CryptoKey;
  readonly #salt: Bytes;
  readonly #iterations: number;

  private constructor(key: CryptoKey, salt: Bytes, iterations: number) {
    this.#key = key;
    this.#salt = salt;
    this.#iterations = iterations;
  }

  static async create(password: string): Promise<Vault> {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    return new Vault(await deriveKey(password, salt, ITERATIONS), salt, ITERATIONS);
  }

  /** Decrypt sealed bytes. A wrong password and a changed file both fail the same check. */
  static async open(
    sealed: Uint8Array,
    password: string,
  ): Promise<{ vault: Vault; contents: Uint8Array }> {
    const { header, headerBytes, data } = readHeader(sealed);
    const salt = fromHex(header.salt);
    const key = await deriveKey(password, salt, header.iterations);
    try {
      const contents = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: fromHex(header.iv), additionalData: headerBytes },
        key,
        data,
      );
      const vault = new Vault(key, salt, header.iterations);
      return { vault, contents: new Uint8Array(contents) };
    } catch {
      throw new PlannerError("That password did not match.");
    }
  }

  async seal(contents: Uint8Array): Promise<Uint8Array> {
    // AES-GCM is only safe when an IV is never used twice with the same key.
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const header: Header = {
      format: FORMAT,
      version: VERSION,
      iterations: this.#iterations,
      salt: toHex(this.#salt),
      iv: toHex(iv),
    };
    const headerBytes = encode(JSON.stringify(header));
    const data = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: headerBytes },
      this.#key,
      new Uint8Array(contents),
    );
    const sealed = new Uint8Array(headerBytes.length + 1 + data.byteLength);
    sealed.set(headerBytes);
    sealed[headerBytes.length] = LINE_BREAK;
    sealed.set(new Uint8Array(data), headerBytes.length + 1);
    return sealed;
  }

  /** Check a password without keeping it: only its key can open something this vault sealed. */
  async matches(password: string): Promise<boolean> {
    try {
      await Vault.open(await this.seal(new Uint8Array()), password);
      return true;
    } catch (error) {
      if (error instanceof PlannerError) return false;
      throw error;
    }
  }
}
