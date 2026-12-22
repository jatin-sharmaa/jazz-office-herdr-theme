// The office's name and tagline (brand popup), saved per person.
import { demoOn, look } from "../core/source.js";
import { appHome, readTextFile, setShared, shared, openOverlay, writeTextFile, notify } from "herdr";
import { TITLE, TAGLINE } from "../draw/header.js";

// The office's name as this person set it (header click), over the layout's.
const BRAND_FILE = () => `${appHome()}/data/jazz-office-brand.json`;
export async function loadBrand() {
  try {
    const t = await readTextFile(BRAND_FILE());
    setShared("office.brand", t ? JSON.parse(t) : null);
  } catch { setShared("office.brand", null); }
}
export function brandNow(given) {
  const b = look("office.brand") || {}, d = shared("office.brandDefault") || {};
  return { title: b.title || d.title || given.title || TITLE, tagline: b.tagline || d.tagline || given.tagline || TAGLINE };
}

export class Brand {
  openBrandEditor() {
    if (demoOn()) return;
    openOverlay({ mod: "jazz-office", props: { role: "brand", title: this.brand?.title, tagline: this.brand?.tagline }, kind: "popup", width: 340, frame: "none" });
  }

  // Saves the office's name for this person (data/jazz-office-brand.json);
  // empty fields fall back to the layout's props, then TITLE / TAGLINE.
  async saveBrand(title, tagline) {
    const next = { title: String(title || "").trim() || null, tagline: String(tagline || "").trim() || null };
    let before = null;
    try { before = await readTextFile(BRAND_FILE()); } catch {}
    try {
      await writeTextFile(BRAND_FILE(), `${JSON.stringify(next, null, 2)}\n`, before);
      setShared("office.brand", next);
      this.closePicker();
    } catch (e) {
      notify({ title: "Couldn't save the office name", body: String(e?.message || e), level: "warning" });
    }
  }
}
