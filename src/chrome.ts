// The page chrome outside #app: the hero's proof figures, the live block chip, the progress rail
// and the Stack menu. Everything here is fixed markup from index.html filled with numbers only.
import { client } from "web3-agent-kit/chain";

interface Row { method?: unknown; attack?: unknown; cheater_share?: unknown; attacker_cost_usd?: unknown }
interface Snap { syncedBlock?: unknown; simulation?: { rows?: unknown } }

const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? true;
const finite = (x: unknown): number | null => {
  const n = Number(x);
  return Number.isFinite(n) ? n : null;
};

/** The figures the hero quotes, each one null when the snapshot does not have it. */
function figures(snap: Snap | null): Record<string, { value: number; format: (n: number) => string } | null> {
  const rows = Array.isArray(snap?.simulation?.rows) ? (snap.simulation.rows as Row[]).slice(0, 200) : [];
  const share = (attack: string, method: string) => {
    const n = finite(rows.find((r) => r?.attack === attack && r?.method === method)?.cheater_share);
    return n === null ? null : { value: Math.max(0, Math.min(1, n)) * 100, format: (x: number) => `${Math.round(x)}%` };
  };
  const costs = rows.filter((r) => r?.attack === "bought").map((r) => finite(r?.attacker_cost_usd)).filter((n): n is number => n !== null && n >= 0);
  const block = finite(snap?.syncedBlock);
  return {
    fakeNaive: share("fake", "naive"),
    fakeReceipts: share("fake", "receipts"),
    boughtCost: costs.length ? { value: Math.max(...costs), format: (x: number) => `$${x.toFixed(2)}` } : null,
    block: block !== null && Number.isInteger(block) && block >= 0
      ? { value: block, format: (x: number) => Math.round(x).toLocaleString("en-US") } : null,
  };
}

/** Rolls each figure up from zero once; with reduced motion it is simply set. */
function counters(snap: Snap | null) {
  const els = document.querySelectorAll<HTMLElement>("[data-count]");
  if (!els.length) return;
  const figs = figures(snap);
  const jobs: { el: HTMLElement; value: number; format: (n: number) => string }[] = [];
  for (const el of els) {
    const key = el.dataset.count ?? "";
    const fig = Object.hasOwn(figs, key) ? figs[key] : null;
    if (!fig) continue;
    el.textContent = fig.format(fig.value);
    if (key !== "block") jobs.push({ el, ...fig });
  }
  if (reduced() || !jobs.length) return;
  const start = performance.now();
  const step = (now: number) => {
    const k = Math.min(1, (now - start) / 1400);
    const eased = 1 - Math.pow(1 - k, 3);
    for (const j of jobs) j.el.textContent = j.format(j.value * eased);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** The chain head, read every 12 seconds while the tab is visible. */
function blockChip() {
  const out = document.querySelector<HTMLElement>("#head-block");
  const chip = out?.closest<HTMLElement>(".chip");
  if (!out || !chip) return;
  let timer = 0;
  const read = async () => {
    try {
      const head = await client.getBlockNumber();
      if (typeof head !== "bigint") throw new Error("no head");
      out.textContent = head.toLocaleString("en-US");
      chip.classList.add("live");
      chip.classList.remove("stale");
    } catch {
      chip.classList.add("stale");
    }
  };
  const run = () => {
    window.clearInterval(timer);
    if (document.hidden) return;
    void read();
    timer = window.setInterval(() => void read(), 12_000);
  };
  document.addEventListener("visibilitychange", run);
  run();
}

/** Marks the rail stop for the section in view. */
function rail() {
  const links = [...document.querySelectorAll<HTMLAnchorElement>(".rail a[href^='#']")];
  if (!links.length || !("IntersectionObserver" in window)) return;
  const byId = new Map(links.map((a) => [a.hash.slice(1), a]));
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      for (const a of links) a.removeAttribute("aria-current");
      byId.get(en.target.id)?.setAttribute("aria-current", "true");
    }
  }, { rootMargin: "-50% 0px -50% 0px" });
  for (const id of byId.keys()) {
    const el = document.getElementById(id);
    if (el) io.observe(el);
  }
}

/** The Stack menu closes on Escape, on a click outside it, and after a link is chosen. */
function stackMenu() {
  const menu = document.querySelector<HTMLDetailsElement>("details.stack");
  if (!menu) return;
  document.addEventListener("click", (ev) => {
    if (menu.open && !menu.contains(ev.target as Node)) menu.open = false;
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && menu.open) {
      menu.open = false;
      menu.querySelector("summary")?.focus();
    }
  });
}

export function startChrome(snap: unknown) {
  const s = snap && typeof snap === "object" ? (snap as Snap) : null;
  counters(s);
  blockChip();
  rail();
  stackMenu();
}
