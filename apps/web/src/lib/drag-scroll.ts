'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Press-and-drag horizontal scrolling with a mouse (touch keeps native swipe). Pauses
 * scroll-snap while dragging, glides with the release velocity, then lets snap settle.
 * A drag never counts as a click, so links and buttons inside don't fire by accident.
 * Returns a callback ref, so it works on lists that mount after loading.
 */
export function useDragScroll<T extends HTMLElement>(onRelease?: (el: T) => void) {
  const [el, setEl] = useState<T | null>(null);
  const release = useRef(onRelease);
  release.current = onRelease;

  useEffect(() => {
    if (!el) return;
    let startX = 0;
    let startLeft = 0;
    let lastX = 0;
    let lastT = 0;
    let velocity = 0;
    let pointer: number | null = null;
    let dragging = false;
    let suppressClick = false;
    let snapTimer = 0;

    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      pointer = e.pointerId;
      startX = lastX = e.clientX;
      startLeft = el.scrollLeft;
      lastT = performance.now();
      velocity = 0;
      dragging = false;
      window.clearTimeout(snapTimer);
    };
    const move = (e: PointerEvent) => {
      if (pointer !== e.pointerId) return;
      const dx = e.clientX - startX;
      if (!dragging) {
        if (Math.abs(dx) < 5) return;
        dragging = true;
        el.style.scrollSnapType = 'none';
        el.style.scrollBehavior = 'auto';
        el.style.cursor = 'grabbing';
        el.style.userSelect = 'none';
        el.setPointerCapture(e.pointerId);
      }
      const now = performance.now();
      // Smoothed px/ms, so one jittery sample doesn't decide the glide.
      velocity = velocity * 0.6 + ((e.clientX - lastX) / Math.max(1, now - lastT)) * 0.4;
      lastX = e.clientX;
      lastT = now;
      el.scrollLeft = startLeft - dx;
    };
    const up = (e: PointerEvent) => {
      if (pointer !== e.pointerId) return;
      pointer = null;
      if (!dragging) return;
      dragging = false;
      suppressClick = true;
      el.style.cursor = '';
      el.style.userSelect = '';
      el.style.scrollBehavior = '';
      if (release.current) {
        el.style.scrollSnapType = '';
        release.current(el);
        return;
      }
      const glide = Math.max(-1.5, Math.min(1.5, velocity)) * -260;
      el.scrollBy({ left: glide, behavior: 'smooth' });
      snapTimer = window.setTimeout(() => (el.style.scrollSnapType = ''), 380);
    };
    const click = (e: MouseEvent) => {
      if (!suppressClick) return;
      suppressClick = false;
      e.preventDefault();
      e.stopPropagation();
    };
    // A click only follows a drag on the same press; clear the flag on the next press.
    const reset = () => (suppressClick = false);
    const dragstart = (e: DragEvent) => e.preventDefault();

    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('click', click, true);
    el.addEventListener('mousedown', reset, true);
    el.addEventListener('dragstart', dragstart);
    return () => {
      window.clearTimeout(snapTimer);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('click', click, true);
      el.removeEventListener('mousedown', reset, true);
      el.removeEventListener('dragstart', dragstart);
    };
  }, [el]);

  return useCallback((node: T | null) => setEl(node), []);
}
