// Scrolling helpers for the board. The board is a masonry layout, so the
// position of a card can move after it first mounts (images load, columns
// rebalance). A single `scrollIntoView` call therefore lands at a stale
// offset. This helper animates towards the card's live position, snaps to the
// measured start at the end, and keeps the card pinned while the layout
// settles.

const HEADER_SELECTOR = 'header.MuiAppBar-root';
// Breathing room between the sticky header and the top of the note.
const HEADER_GAP = 12;
// Used before the sticky header has been measured (SSR and first paint).
const FALLBACK_HEADER_HEIGHT = 96;

function headerOffset(): number {
  const header = document.querySelector<HTMLElement>(HEADER_SELECTOR);
  return (header?.getBoundingClientRect().height ?? FALLBACK_HEADER_HEIGHT) +
    HEADER_GAP;
}

/** Document offset that puts the element's top edge under the sticky header. */
function startOffsetFor(element: HTMLElement): number {
  const top = window.scrollY + element.getBoundingClientRect().top;
  return Math.max(0, top - headerOffset());
}

const easeOutCubic = (progress: number) => 1 - Math.pow(1 - progress, 3);

export interface ScrollToStartOptions {
  reducedMotion?: boolean;
  /** Length of the animated approach. */
  durationMs?: number;
  /** How long to keep correcting after the approach, in case of late layout. */
  settleMs?: number;
}

/**
 * Scrolls the element so its top edge sits just below the sticky header.
 *
 * Returns a cleanup function that stops the animation and corrections. The
 * animation is cancelled as soon as the user scrolls or presses a key, so the
 * correction loop never fights an intentional scroll.
 */
export function scrollElementToStart(
  element: HTMLElement,
  options: ScrollToStartOptions = {},
): () => void {
  const {
    reducedMotion = false,
    durationMs = 420,
    settleMs = 2400,
  } = options;

  let frame = 0;
  let settleTimer = 0;
  let stopped = false;
  let observer: ResizeObserver | null = null;

  const align = (behavior: ScrollBehavior) => {
    window.scrollTo({ top: startOffsetFor(element), behavior });
  };

  const removeIntentListeners = () => {
    window.removeEventListener('wheel', onUserIntent);
    window.removeEventListener('touchstart', onUserIntent);
    window.removeEventListener('keydown', onUserIntent);
  };

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (frame) cancelAnimationFrame(frame);
    if (settleTimer) window.clearTimeout(settleTimer);
    observer?.disconnect();
    document.removeEventListener('load', correct, true);
    window.removeEventListener('resize', correct);
    removeIntentListeners();
  };

  function onUserIntent() {
    stop();
  }

  function correct() {
    if (stopped) return;
    const delta = startOffsetFor(element) - window.scrollY;
    // Small differences are sub-pixel noise; larger ones mean the layout
    // shifted after we animated.
    if (Math.abs(delta) > 1) {
      window.scrollTo({ top: window.scrollY + delta, behavior: 'auto' });
    }
  }

  const settle = () => {
    if (stopped) return;
    // Snap to the final measured position. This is what guarantees the note
    // opens at its start even when the smooth animation was throttled or the
    // browser interrupted it.
    align('auto');
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(correct);
      observer.observe(element);
      observer.observe(document.body);
    }
    // Lazy images and fonts change the board height without resizing the
    // card itself, so also listen for loads and viewport changes.
    document.addEventListener('load', correct, true);
    window.addEventListener('resize', correct);
    settleTimer = window.setTimeout(() => {
      correct();
      stop();
    }, settleMs);
  };

  window.addEventListener('wheel', onUserIntent, { passive: true });
  window.addEventListener('touchstart', onUserIntent, { passive: true });
  window.addEventListener('keydown', onUserIntent);

  if (reducedMotion) {
    // Honour the preference: no animation, just land and keep it there.
    align('auto');
    settle();
    return stop;
  }

  // Wait two frames so React has committed the highlight and the masonry
  // grid has assigned its columns before we start measuring.
  frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      if (stopped) return;
      const fromY = window.scrollY;
      const startedAt = performance.now();
      const step = (now: number) => {
        if (stopped) return;
        const progress = Math.min(1, (now - startedAt) / durationMs);
        // Re-read the target each frame: cards above may grow while we move.
        const targetY = startOffsetFor(element);
        window.scrollTo({
          top: fromY + (targetY - fromY) * easeOutCubic(progress),
          behavior: 'auto',
        });
        if (progress < 1) {
          frame = requestAnimationFrame(step);
        } else {
          settle();
        }
      };
      frame = requestAnimationFrame(step);
    });
  });

  return stop;
}
