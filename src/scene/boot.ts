// Starts the background 3D scene only where it can run, and keeps three.js out of the first load.
const canvas = document.querySelector<HTMLCanvasElement>("#scene");
const loader = document.querySelector<HTMLElement>(".loader");
const fill = loader?.querySelector<HTMLElement>(".loader-fill");
const num = loader?.querySelector<HTMLElement>(".loader-num");

function webglAvailable(): boolean {
  try {
    const probe = document.createElement("canvas");
    return !!(probe.getContext("webgl2") ?? probe.getContext("webgl"));
  } catch {
    return false;
  }
}

const progress = (share: number) => {
  const k = Math.max(0, Math.min(1, share));
  if (fill) fill.style.transform = `scaleX(${k.toFixed(3)})`;
  if (num) num.textContent = `Scene ${Math.round(k * 100)}%`;
};
const done = () => loader?.classList.add("done");

if (canvas && webglAvailable()) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  loader?.classList.add("on");
  import("./world")
    .then(({ startWorld }) => startWorld(canvas, reduced, progress))
    .then(() => document.documentElement.classList.add("has-scene"))
    .catch(() => { /* the page reads fine without the scene */ })
    .finally(done);
} else {
  done();
}
