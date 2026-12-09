const interval = 3000;

export function startCategoryCarousel(carousel, makeClones) {
  const track = carousel.querySelector('.carousel-track');
  const cards = [...track.children];
  const previous = carousel.querySelector('.carousel-prev');
  const next = carousel.querySelector('.carousel-next');
  const controls = carousel.querySelector('.carousel-controls');
  const pause = carousel.querySelector('.carousel-pause');
  const dots = [...carousel.querySelector('.carousel-dots').children];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const listeners = new AbortController();
  const { signal } = listeners;
  let timer;
  let settling;
  let stride = 0;
  let viewport = 0;
  let cloneCount = 0;
  let activeIndex = 0;
  let visible = false;
  let touched = false;
  let hovered = false;
  let paused = reducedMotion.matches;

  function stopTimer() {
    clearTimeout(timer);
    timer = undefined;
  }

  function syncTimer() {
    const focused = carousel.contains(document.activeElement) && document.activeElement.matches(':focus-visible');
    if (!cloneCount || !visible || document.hidden || touched || hovered || paused || focused) {
      stopTimer();
    } else if (timer === undefined) {
      timer = setTimeout(() => {
        timer = undefined;
        step(1);
        syncTimer();
      }, interval);
    }
  }

  function jump(left) {
    track.scrollTo({ left, behavior: 'instant' });
  }

  function step(direction) {
    if (!cloneCount) return;
    let index = Math.round(track.scrollLeft / stride);
    if (index >= cards.length) {
      index %= cards.length;
      jump(index * stride);
    }
    if (index === 0 && direction < 0) {
      index = cards.length;
      jump(index * stride);
    }
    track.scrollTo({ left: (index + direction) * stride, behavior: reducedMotion.matches ? 'instant' : 'smooth' });
  }

  function updateDots() {
    for (const [index, dot] of dots.entries()) dot.classList.toggle('is-active', index === activeIndex);
  }

  function settle() {
    if (!cloneCount || touched) return;
    const cycle = cards.length * stride;
    const left = track.scrollLeft;
    if (left >= cycle - 1) jump(Math.max(0, left - cycle));
    activeIndex = Math.round(left / stride) % cards.length;
    updateDots();
  }

  function layout() {
    if (track.clientWidth === viewport) return;
    viewport = track.clientWidth;
    const first = cards[0].getBoundingClientRect();
    const last = cards.at(-1).getBoundingClientRect();
    stride = cards.length > 1 ? cards[1].getBoundingClientRect().left - first.left : first.width;
    const count = stride && last.right - first.left > viewport + 1 ? Math.min(cards.length, Math.ceil(viewport / stride)) : 0;
    if (count !== cloneCount) {
      while (track.children.length > cards.length) track.lastElementChild.remove();
      cloneCount = count;
      if (count) track.append(makeClones(count));
    }
    previous.hidden = next.hidden = controls.hidden = !count;
    if (!count) activeIndex = 0;
    jump(activeIndex * stride);
    updateDots();
    syncTimer();
  }

  function setPaused(value) {
    paused = value;
    pause.setAttribute('aria-pressed', String(paused));
    syncTimer();
  }

  function moveManually(direction) {
    stopTimer();
    step(direction);
    syncTimer();
  }

  track.addEventListener('scroll', () => {
    clearTimeout(settling);
    settling = setTimeout(settle, 140);
  }, { passive: true, signal });
  carousel.addEventListener('touchstart', () => {
    touched = true;
    stopTimer();
    jump(track.scrollLeft);
  }, { passive: true, signal });
  const releaseTouch = event => {
    touched = event.touches.length > 0;
    if (!touched) settle();
    syncTimer();
  };
  carousel.addEventListener('touchend', releaseTouch, { passive: true, signal });
  carousel.addEventListener('touchcancel', releaseTouch, { passive: true, signal });
  track.addEventListener('wheel', event => {
    if (!event.deltaX && !event.shiftKey) return;
    stopTimer();
    syncTimer();
  }, { passive: true, signal });
  carousel.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse') hovered = true;
    syncTimer();
  }, { signal });
  carousel.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse') hovered = false;
    syncTimer();
  }, { signal });
  carousel.addEventListener('focusin', syncTimer, { signal });
  carousel.addEventListener('focusout', () => queueMicrotask(() => {
    if (!signal.aborted) syncTimer();
  }), { signal });
  previous.addEventListener('click', () => moveManually(-1), { signal });
  next.addEventListener('click', () => moveManually(1), { signal });
  pause.addEventListener('click', () => setPaused(!paused), { signal });
  document.addEventListener('visibilitychange', syncTimer, { signal });
  reducedMotion.addEventListener('change', event => setPaused(event.matches), { signal });

  const resize = new ResizeObserver(layout);
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.intersectionRatio >= 0.5;
    syncTimer();
  }, { threshold: 0.5 });
  setPaused(paused);
  layout();
  resize.observe(track);
  intersection.observe(track);

  return () => {
    listeners.abort();
    resize.disconnect();
    intersection.disconnect();
    stopTimer();
    clearTimeout(settling);
  };
}
