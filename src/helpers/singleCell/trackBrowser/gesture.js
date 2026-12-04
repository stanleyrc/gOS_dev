// Smooth zoom / pan of the track browser (brief 37). A wheel or drag gesture pushes target windows; they are applied at
// most once per animation frame (cheap canvas rows while the gesture runs), and once the gesture pauses for `idleMs`
// the final windows are committed (full genome-graph redraw, URL, locus text, heatmap locus). d3-free (jest).
import { wheelZoomFactor } from "../matrix";

/**
 * createGesture({ onStart, apply, settle, idleMs, raf, caf, setTimer, clearTimer }) -> { push, current, active, flush, cancel }
 * push(next): a new target (windows); onStart() is called on the first push of a gesture, apply(next) once per frame,
 * settle(next) after idleMs without a push. current(fallback): the latest pushed target (so successive wheel steps
 * accumulate) or fallback when idle.
 */
export function createGesture({
  onStart = () => {},
  apply,
  settle,
  idleMs = 180,
  raf = (fn) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(fn) : setTimeout(fn, 16)),
  caf = (id) => (typeof cancelAnimationFrame === "function" ? cancelAnimationFrame(id) : clearTimeout(id)),
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
}) {
  let pending = null;
  let frame = null;
  let timer = null;
  let active = false;
  let applied = 0;
  const finish = () => {
    timer = null;
    if (frame != null) {
      caf(frame);
      frame = null;
    }
    const last = pending;
    pending = null;
    active = false;
    settle(last);
  };
  return {
    push(next) {
      pending = next;
      if (!active) {
        active = true;
        onStart();
      }
      if (frame == null) {
        frame = raf(() => {
          frame = null;
          if (pending) {
            applied += 1;
            apply(pending);
          }
        });
      }
      if (timer != null) clearTimer(timer);
      timer = setTimer(finish, idleMs);
    },
    current: (fallback) => pending || fallback,
    active: () => active,
    applied: () => applied,
    /** End the gesture now (e.g. mouse up): commit the latest target. */
    flush() {
      if (!active) return;
      if (timer != null) clearTimer(timer);
      finish();
    },
    cancel() {
      if (timer != null) clearTimer(timer);
      if (frame != null) caf(frame);
      timer = null;
      frame = null;
      pending = null;
      active = false;
    },
  };
}

/**
 * Zoom factor of one wheel event, proportional to its delta (same response as the heatmap / genome plots):
 * a mouse notch (deltaY 100) zooms ~1.15x, a trackpad event (deltaY ~4-10) ~1.01x; clamped to [0.5, 2] per event.
 */
export function wheelFactor(event) {
  const f = wheelZoomFactor({ deltaY: event?.deltaY || event?.deltaX || 0, deltaMode: event?.deltaMode || 0, pinch: Boolean(event?.ctrlKey) });
  return Math.max(0.5, Math.min(2, Number.isFinite(f) ? f : 1));
}
