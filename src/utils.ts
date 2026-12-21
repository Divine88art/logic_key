export function $<T extends HTMLElement = HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

export function esc(t: unknown): string {
  return String(t)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;");
}

export function clone<T>(o: T): T {
  return JSON.parse(JSON.stringify(o)) as T;
}

export function fh(x: number): string {
  const H = Math.floor(x);
  const M = Math.round((x - H) * 60);
  return H + "h" + (M ? (M < 10 ? "0" : "") + M : "");
}

export function dur(x: number): string {
  const m = Math.round(x * 60);
  const j = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const n = m % 60;
  return (
    ((j ? j + " j " : "") + (h ? h + " h " : "") + (n && !j ? n + " min" : "")).trim() ||
    "1 min"
  );
}

export function pad(n: number): string {
  return (n < 10 ? "0" : "") + n;
}

export function t2s(x: number): string {
  const h = Math.floor(x);
  const m = Math.round((x - h) * 60);
  return pad(h) + ":" + pad(m);
}

export function s2t(v: string): number {
  const p = String(v).split(":");
  return +p[0] + +p[1] / 60;
}

export function fgOf(c: string): "#1d2330" | "#fff" {
  const r = parseInt(c.slice(1, 3), 16);
  const g = parseInt(c.slice(3, 5), 16);
  const b = parseInt(c.slice(5, 7), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62 ? "#1d2330" : "#fff";
}

export function todayNum(): number {
  const d = new Date().getDay();
  return d === 0 ? 7 : d;
}

export function dateKey(dateObj?: Date): string {
  const d = dateObj || new Date();
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}

export function niceDate(date?: string | null): string {
  if (!date) return "Sans date";
  const p = date.split("-");
  return p.length !== 3 ? date : p[2] + "/" + p[1] + "/" + p[0];
}

export function localDateTime(date?: string | null, time?: string | null): Date | null {
  if (!date) return null;
  const p = date.split("-").map(Number);
  if (p.length !== 3 || !p[0] || !p[1] || !p[2]) return null;
  const q = (time || "23:59").split(":").map(Number);
  return new Date(p[0], p[1] - 1, p[2], q[0] || 0, q[1] || 0, 0, 0);
}

export function reportAppError(message?: unknown): void {
  const msg =
    "L’application a rencontré un problème : " +
    String(message || "erreur inconnue") +
    ". Les données enregistrées ne sont pas effacées.";
  const el = $("reminderStatus");
  if (el) el.textContent = msg;
  const st = $("islandStatus");
  if (st) st.textContent = "Erreur de chargement";
  const hero = $("hero");
  if (hero && !hero.innerHTML) {
    hero.innerHTML =
      "<div class='hero' style='background:var(--card);color:var(--tx)'><div class='big'>⚠️</div><div class='grow'><h2>Erreur de chargement</h2><p>" +
      esc(msg) +
      "</p></div></div>";
  }
}
