import { createGesture, wheelFactor } from "./gesture";

/** Manual frame / timer clocks. */
function clocks() {
  const frames = [];
  const timers = new Map();
  let id = 0;
  return {
    raf: (fn) => {
      frames.push(fn);
      return frames.length;
    },
    caf: (k) => {
      frames[k - 1] = null;
    },
    setTimer: (fn) => {
      id += 1;
      timers.set(id, fn);
      return id;
    },
    clearTimer: (k) => timers.delete(k),
    frame: () => {
      const run = frames.splice(0);
      run.forEach((f) => f && f());
    },
    idle: () => {
      const run = [...timers.values()];
      timers.clear();
      run.forEach((f) => f());
    },
  };
}

describe("smooth zoom gesture (brief 37)", () => {
  it("applies at most once per frame and commits on settle", () => {
    const c = clocks();
    const log = [];
    const g = createGesture({ ...c, onStart: () => log.push("start"), apply: (w) => log.push(`apply ${w}`), settle: (w) => log.push(`settle ${w}`) });
    g.push(1);
    g.push(2);
    g.push(3);
    expect(g.active()).toBe(true);
    expect(g.current(0)).toBe(3);
    c.frame();
    g.push(4);
    c.frame();
    expect(log).toEqual(["start", "apply 3", "apply 4"]);
    c.idle();
    expect(log).toEqual(["start", "apply 3", "apply 4", "settle 4"]);
    expect(g.active()).toBe(false);
    expect(g.current(0)).toBe(0);
    expect(g.applied()).toBe(2);
  });
  it("flush ends the gesture at once (mouse up) and cancel drops it", () => {
    const c = clocks();
    const log = [];
    const g = createGesture({ ...c, apply: (w) => log.push(`apply ${w}`), settle: (w) => log.push(`settle ${w}`) });
    g.push("a");
    g.flush();
    c.frame();
    expect(log).toEqual(["settle a"]);
    g.push("b");
    g.cancel();
    c.frame();
    c.idle();
    expect(log).toEqual(["settle a"]);
  });
  it("zooms in proportion to the wheel delta", () => {
    expect(wheelFactor({ deltaY: 100 })).toBeCloseTo(2 ** 0.2, 5);
    expect(wheelFactor({ deltaY: -100 })).toBeCloseTo(2 ** -0.2, 5);
    expect(wheelFactor({ deltaY: 8 })).toBeLessThan(1.02);
    expect(wheelFactor({ deltaY: 100000 })).toBe(2);
    expect(wheelFactor({ deltaY: 0 })).toBe(1);
    // 60 trackpad events of 8 px zoom ~2x, not 1.25^60
    let f = 1;
    for (let i = 0; i < 60; i += 1) f *= wheelFactor({ deltaY: 8 });
    expect(f).toBeGreaterThan(1.8);
    expect(f).toBeLessThan(2.1);
  });
});

describe("single-window zoom preview (brief 37)", () => {
  const { previewTransform } = require("./gesture");
  it("moves and stretches the drawn window onto the target window", () => {
    const base = [{ chrom: "9", start: 1000, end: 2000 }];
    const W = 500;
    const px = (w, x) => ((x - w.start) / (w.end - w.start)) * W;
    [[{ chrom: "9", start: 1200, end: 1700 }], [{ chrom: "9", start: 500, end: 2500 }], [{ chrom: "9", start: 1300, end: 2300 }]].forEach((next) => {
      const t = previewTransform(base, next, W);
      [1000, 1500, 1800].forEach((x) => expect(px(base[0], x) * t.scale + t.tx).toBeCloseTo(px(next[0], x), 6));
    });
    expect(previewTransform(base, base, W)).toMatchObject({ tx: 0, scale: 1 });
    expect(previewTransform(base, [{ chrom: "8", start: 1, end: 2 }], W)).toBeNull();
    expect(previewTransform([base[0], base[0]], [base[0], base[0]], W)).toBeNull();
  });
});
