import { DOMParser } from "@xmldom/xmldom";

// Browsers have this built in. Node does not, and the Excel reader needs it.
Object.assign(globalThis, { DOMParser });
