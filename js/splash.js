import { $ } from "./utils.js";

export function playSplashScreen() {
 return new Promise(function (resolve) {
  var el = $("splashScreen"), skip = $("splashSkip");
  if (!el) { resolve(); return; }

  var done = false;
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var duration = reduced ? 900 : 5500;
  var timer = null;

  function finish() {
   if (done) return;
   done = true;
   if (timer) clearTimeout(timer);
   el.classList.add("out");
   setTimeout(function () {
    el.hidden = true;
    resolve();
   }, reduced ? 80 : 550);
  }

  el.hidden = false;
  requestAnimationFrame(function () {
   el.classList.add("run");
  });

  if (skip) skip.onclick = finish;
  timer = setTimeout(finish, duration);
 });
}
