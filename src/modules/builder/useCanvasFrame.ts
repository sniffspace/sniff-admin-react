import { useLayoutEffect, useRef, useState } from 'react';

/**
 * Keeps the visitor's chosen breakpoint while fitting its scrollable window below the editor tools.
 *
 * @param width - The visitor's CSS viewport width, before scaling.
 * @param height - The device height used for a standalone preview or before the host is measured.
 * @param live - Whether to fit the height to the editing area.
 * @param border - The frame's combined left and right borders.
 * @param grow - Whether a wider area gives the visitor a wider window, as a larger computer screen does.
 * @returns The frame holder, its scale, and the unscaled width and height of the visitor's window.
 */
export function useCanvasFrame(width: number, height: number, live: boolean, border = 0, grow = false) {
  const holder = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const host = holder.current;
    if (!host) return;
    const stage = host.closest<HTMLElement>('[data-builder-canvas]');
    const measure = () => {
      const frame = host.querySelector('iframe');
      if (!frame || host.clientWidth <= border) return;

      // A stage that scrolls by itself has a fixed height, and limits the window.
      const fixedStage = stage && getComputedStyle(stage).overflowY === 'auto';
      const edge = fixedStage ? stage.getBoundingClientRect().bottom - (parseFloat(getComputedStyle(stage).paddingBottom) || 0) - 1
        : window.innerHeight - window.scrollY - 16;
      const top = frame.getBoundingClientRect().top + (stage?.scrollTop ?? 0);
      const available = Math.max(144, Math.floor(edge - top));
      const inner = host.clientWidth - border;
      setRoom(previous => previous.width === inner && previous.height === available ? previous : { width: inner, height: available });
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(host);
    if (stage) observer?.observe(stage);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [width, border, live]);

  const frameWidth = grow ? Math.max(width, room.width) : width;
  const scale = room.width ? Math.min(1, room.width / frameWidth) : 1;
  const frameHeight = live && room.height ? Math.ceil(room.height / scale) : height;
  return { holder, scale, frameWidth, frameHeight };
}
