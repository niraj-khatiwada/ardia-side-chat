export interface TextStreamer {
  push: (chunk: string) => void;
  flush: () => string;
  getText: () => string;
}

export function createTextStreamer(
  onRender: (partial: string) => void,
  onScroll?: () => void
): TextStreamer {
  let target = "";
  let shownLen = 0;
  let rafId: number | null = null;

  function tick() {
    rafId = null;
    if (shownLen >= target.length) return;
    const remaining = target.length - shownLen;
    const step = Math.max(8, Math.ceil(remaining * 0.16));
    shownLen = Math.min(target.length, shownLen + step);
    onRender(target.slice(0, shownLen));
    onScroll?.();
    if (shownLen < target.length) {
      rafId = requestAnimationFrame(tick);
    }
  }

  return {
    push(chunk: string) {
      target += chunk || "";
      if (!rafId && shownLen < target.length) {
        rafId = requestAnimationFrame(tick);
      }
    },
    flush() {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      shownLen = target.length;
      if (target) {
        onRender(target);
        onScroll?.();
      }
      return target;
    },
    getText() {
      return target;
    },
  };
}
