export function $(id) {
 return document.getElementById(id);
}

export function esc(t) {
 return String(t)
  .replace(/&/g, "&amp;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;")
  .replace(/</g, "&lt;");
}

export function clone(o) {
 return JSON.parse(JSON.stringify(o));
}

export function fh(x) {
 var H = Math.floor(x), M = Math.round((x - H) * 60);
 return H + "h" + (M ? (M < 10 ? "0" : "") + M : "");
}

export function dur(x) {
 var m = Math.round(x * 60), j = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), n = m % 60;
 return ((j ? j + " j " : "") + (h ? h + " h " : "") + (n && !j ? n + " min" : "")).trim() || "1 min";
}

export function pad(n) {
 return (n < 10 ? "0" : "") + n;
}

export function t2s(x) {
 var h = Math.floor(x), m = Math.round((x - h) * 60);
 return pad(h) + ":" + pad(m);
}

export function s2t(v) {
 var p = String(v).split(":");
 return (+p[0]) + (+p[1]) / 60;
}

export function fgOf(c) {
 var r = parseInt(c.substr(1, 2), 16), g = parseInt(c.substr(3, 2), 16), b = parseInt(c.substr(5, 2), 16);
 return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62 ? "#1d2330" : "#fff";
}

export function todayNum() {
 var d = new Date().getDay();
 return d === 0 ? 7 : d;
}

export function dateKey(dateObj) {
 var d = dateObj || new Date();
 return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}

export function niceDate(date) {
 if (!date) return "Sans date";
 var p = date.split("-");
 return p.length !== 3 ? date : p[2] + "/" + p[1] + "/" + p[0];
}

export function localDateTime(date, time) {
 if (!date) return null;
 var p = date.split("-").map(Number);
 if (p.length !== 3 || !p[0] || !p[1] || !p[2]) return null;
 var q = (time || "23:59").split(":").map(Number);
 return new Date(p[0], p[1] - 1, p[2], q[0] || 0, q[1] || 0, 0, 0);
}

export function reportAppError(message) {
 var msg = "L’application a rencontré un problème : " + String(message || "erreur inconnue") + ". Les données enregistrées ne sont pas effacées.";
 var el = $("reminderStatus");
 if (el) el.textContent = msg;
 var st = $("islandStatus");
 if (st) st.textContent = "Erreur de chargement";
 var hero = $("hero");
 if (hero && !hero.innerHTML) {
  hero.innerHTML = "<div class='hero' style='background:var(--card);color:var(--tx)'><div class='big'>⚠️</div><div class='grow'><h2>Erreur de chargement</h2><p>" + esc(msg) + "</p></div></div>";
 }
}
