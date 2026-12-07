import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui';
import { Modal } from './Modal';
import styles from './PhotoCropDialog.module.css';

export interface PhotoCropDialogProps {
  /** The picked picture; the dialog is open while one is given. */
  file: File | null;
  /** The app's words: "Crop photo", or "Crop dog photo" for a dog. */
  title?: string;
  /** Show the crop as a circle (a profile photo), as the app does. */
  round?: boolean;
  /** The side of the square picture produced, in pixels (the app makes 512). */
  outputSize?: number;
  onCancel: () => void;
  /** Called with the cropped square picture as a JPEG file. */
  onCrop: (file: File) => void;
}

type Size = { w: number; h: number };
type Point = { x: number; y: number };
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

/**
 * Keeps the picture covering the whole crop square: it can be moved and zoomed, never so far that an edge
 * shows inside the square.
 *
 * @param {Point} at - Where the picture's top-left corner would go, inside the square.
 * @param {Size} shown - The picture's drawn size.
 * @param {number} view - The crop square's side.
 * @returns {Point} The nearest allowed position.
 */
const keepCovered = (at: Point, shown: Size, view: number): Point => ({
  x: Math.min(0, Math.max(view - shown.w, at.x)),
  y: Math.min(0, Math.max(view - shown.h, at.y)),
});

/**
 * The app's photo cropper (sniff-react photo-cropper-modal: drag to move, slide to zoom, a round guide for a
 * profile photo, Reset, Cancel and Crop) for the admin. Keyboard: the arrow keys move the picture (Shift moves
 * further), + and - zoom. The result is a square JPEG of `outputSize` pixels.
 *
 * @param {PhotoCropDialogProps} props - The picture, the dialog's words and what to do with the result.
 * @returns {JSX.Element} The crop dialog (nothing while no picture is given).
 */
export function PhotoCropDialog({ file, title = 'Crop photo', round = false, outputSize = 512, onCancel, onCrop }: PhotoCropDialogProps) {
  const zoomId = useId();
  const stageRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const drag = useRef<{ pointer: Point; from: Point } | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [natural, setNatural] = useState<Size | null>(null);
  const [view, setView] = useState(300);
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [at, setAt] = useState<Point>({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!file) return;
    const next = URL.createObjectURL(file);
    setUrl(next);
    setNatural(null);
    setFailed(false);
    setBusy(false);
    return () => URL.revokeObjectURL(next);
  }, [file]);

  /* The square's side follows the dialog's width (a phone gets a smaller square), read from the page. */
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const read = () => setView(stage.clientWidth || 300);
    read();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read);
    observer?.observe(stage);
    return () => observer?.disconnect();
  }, [url]);

  const baseScale = natural ? Math.max(view / natural.w, view / natural.h) : 1;
  const scale = baseScale * zoom;
  const shown: Size = natural ? { w: natural.w * scale, h: natural.h * scale } : { w: view, h: view };

  /* Centred and fitted whenever a new picture or a new square size arrives. */
  const reset = () => {
    if (!natural) return;
    const fit = Math.max(view / natural.w, view / natural.h);
    setZoom(MIN_ZOOM);
    setAt({ x: (view - natural.w * fit) / 2, y: (view - natural.h * fit) / 2 });
  };
  useEffect(reset, [natural, view]);

  /**
   * Zooms around the middle of the square, so the part being looked at stays in view.
   *
   * @param {number} next - The new zoom (1 to 3).
   * @returns {void}
   */
  const zoomTo = (next: number) => {
    if (!natural) return;
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
    const centre = { x: (view / 2 - at.x) / scale, y: (view / 2 - at.y) / scale };
    const nextScale = baseScale * z;
    setZoom(z);
    setAt(keepCovered({ x: view / 2 - centre.x * nextScale, y: view / 2 - centre.y * nextScale }, { w: natural.w * nextScale, h: natural.h * nextScale }, view));
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!natural || busy) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointer: { x: event.clientX, y: event.clientY }, from: at };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const { pointer, from } = drag.current;
    setAt(keepCovered({ x: from.x + event.clientX - pointer.x, y: from.y + event.clientY - pointer.y }, shown, view));
  };
  const onPointerUp = () => {
    drag.current = null;
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 40 : 10;
    const moves: Record<string, Point> = { ArrowLeft: { x: step, y: 0 }, ArrowRight: { x: -step, y: 0 }, ArrowUp: { x: 0, y: step }, ArrowDown: { x: 0, y: -step } };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      setAt(keepCovered({ x: at.x + move.x, y: at.y + move.y }, shown, view));
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      zoomTo(zoom + 0.1);
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      zoomTo(zoom - 0.1);
    }
  };

  /** Draws the part inside the square onto a square canvas and hands it back as a JPEG file. */
  const crop = () => {
    const image = imageRef.current;
    if (!image || !natural || busy) return;
    setBusy(true);
    const canvas = document.createElement('canvas');
    canvas.width = outputSize;
    canvas.height = outputSize;
    const context = canvas.getContext('2d');
    if (!context) {
      setBusy(false);
      setFailed(true);
      return;
    }
    // JPEG has no transparency: a white ground, so a transparent PNG does not turn black.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, outputSize, outputSize);
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, -at.x / scale, -at.y / scale, view / scale, view / scale, 0, 0, outputSize, outputSize);
    canvas.toBlob((blob) => {
      setBusy(false);
      if (!blob) {
        setFailed(true);
        return;
      }
      const stem = (file?.name || 'photo').replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 60) || 'photo';
      onCrop(new File([blob], `${stem}.jpg`, { type: 'image/jpeg' }));
    }, 'image/jpeg', 0.92);
  };

  return (
    <Modal open={Boolean(file)} title={title} size="sm" busy={busy} onClose={onCancel}
      description="Drag to move the photo, pinch or slide to zoom, then crop."
      footer={<>
        <Button onClick={onCancel} disabled={busy}>Cancel</Button>
        <Button variant="primary" onClick={crop} loading={busy} disabled={!natural}>Crop</Button>
      </>}>
      {/* A pan area, like a map: it handles its own keys (arrows move the photo, + and - zoom), so screen
          readers pass the keys through to it. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex -- role="application" is the ARIA role for a widget that handles its own keys; the plugin does not count it as interactive */}
      <div ref={stageRef} className={styles.stage} tabIndex={0} role="application" aria-roledescription="photo crop area"
        aria-label="The photo to crop. Drag it or use the arrow keys to move it, and + or - to zoom."
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onKeyDown={onKeyDown}>
        {url ? (
          <img ref={imageRef} src={url} alt="" draggable={false} className={styles.picture}
            style={{ width: shown.w, height: shown.h, transform: `translate(${at.x}px, ${at.y}px)` }}
            onLoad={(event) => setNatural({ w: event.currentTarget.naturalWidth, h: event.currentTarget.naturalHeight })}
            onError={() => setFailed(true)} />
        ) : null}
        <div className={`${styles.guide} ${round ? styles.round : ''}`} aria-hidden="true" />
      </div>
      {failed ? <p className={styles.error} role="alert">That file could not be opened as a picture. Please choose a JPG, PNG or WEBP image.</p> : null}
      <div className={styles.zoomRow}>
        <label htmlFor={zoomId} className={styles.zoomLabel}>Zoom</label>
        <input id={zoomId} className={styles.zoom} type="range" min={MIN_ZOOM} max={MAX_ZOOM} step={0.01} value={zoom} disabled={!natural || busy}
          onChange={(event) => zoomTo(Number(event.target.value))} />
        <output htmlFor={zoomId} className={styles.zoomValue}>{zoom.toFixed(1)}x</output>
        <Button size="sm" variant="ghost" icon={<RotateCcw size={14} aria-hidden="true" />} onClick={reset} disabled={!natural || busy}>Reset</Button>
      </div>
    </Modal>
  );
}
