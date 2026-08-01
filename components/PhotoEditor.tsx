"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const OUTPUT_SIZE = 1200;
const MAX_ZOOM = 5;

type Point = { x: number; y: number };
type Transform = { zoom: number; x: number; y: number };

interface PhotoEditorProps {
  file: File;
  label?: string;
  onCancel: () => void;
  onConfirm: (file: File) => void | Promise<void>;
}

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export default function PhotoEditor({ file, label = "照片", onCancel, onConfirm }: PhotoEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<ImageBitmap | null>(null);
  const transformRef = useRef<Transform>({ zoom: 1, x: 0, y: 0 });
  const pointersRef = useRef(new Map<number, Point>());
  const gestureRef = useRef<{ midpoint: Point; distance: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const getGeometry = useCallback(() => {
    const canvas = canvasRef.current;
    const frame = frameRef.current;
    if (!canvas || !frame) return null;
    const canvasRect = canvas.getBoundingClientRect();
    const frameRect = frame.getBoundingClientRect();
    return {
      width: canvas.clientWidth,
      height: canvas.clientHeight,
      cropSize: frameRect.width,
      centerX: frameRect.left - canvasRect.left + frameRect.width / 2,
      centerY: frameRect.top - canvasRect.top + frameRect.height / 2,
    };
  }, []);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const image = imageRef.current;
    const geometry = getGeometry();
    if (!canvas || !image || !geometry) return;

    const { width: canvasWidth, height: canvasHeight, cropSize, centerX, centerY } = geometry;
    if (!canvasWidth || !canvasHeight || !cropSize) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(canvasWidth * dpr);
    const pixelHeight = Math.round(canvasHeight * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }

    const context = canvas.getContext("2d");
    if (!context) return;
    const transform = transformRef.current;
    const baseScale = Math.max(cropSize / image.width, cropSize / image.height);
    const scale = baseScale * transform.zoom;
    const width = image.width * scale;
    const height = image.height * scale;
    const maxX = Math.max(0, (width - cropSize) / 2);
    const maxY = Math.max(0, (height - cropSize) / 2);
    transform.x = Math.max(-maxX, Math.min(maxX, transform.x));
    transform.y = Math.max(-maxY, Math.min(maxY, transform.y));

    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, canvasWidth, canvasHeight);
    context.fillStyle = "#0b0b0a";
    context.fillRect(0, 0, canvasWidth, canvasHeight);
    context.drawImage(
      image,
      centerX + transform.x - width / 2,
      centerY + transform.y - height / 2,
      width,
      height
    );
  }, [getGeometry]);

  const applyTransform = useCallback((next: Transform) => {
    transformRef.current = {
      zoom: Math.max(1, Math.min(MAX_ZOOM, next.zoom)),
      x: next.x,
      y: next.y,
    };
    setZoom(transformRef.current.zoom);
    draw();
  }, [draw]);

  useEffect(() => {
    let active = true;
    let image: ImageBitmap | null = null;
    createImageBitmap(file, { imageOrientation: "from-image" })
      .then((bitmap) => {
        image = bitmap;
        if (!active) {
          bitmap.close();
          return;
        }
        imageRef.current = bitmap;
        transformRef.current = { zoom: 1, x: 0, y: 0 };
        setZoom(1);
        setError("");
        setReady(true);
        requestAnimationFrame(draw);
      })
      .catch(() => {
        if (active) setError("无法读取这张图片，请换一张重试");
      });
    return () => {
      active = false;
      image?.close();
      if (imageRef.current === image) imageRef.current = null;
    };
  }, [file, draw]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [draw]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, []);

  function localPoint(event: React.PointerEvent<HTMLCanvasElement>): Point {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function beginGesture(event: React.PointerEvent<HTMLCanvasElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, localPoint(event));
    const points = [...pointersRef.current.values()];
    gestureRef.current = points.length >= 2
      ? { midpoint: midpoint(points[0], points[1]), distance: distance(points[0], points[1]) }
      : { midpoint: points[0], distance: 0 };
  }

  function moveGesture(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, localPoint(event));
    const points = [...pointersRef.current.values()];
    const previous = gestureRef.current;
    if (!previous || points.length === 0) return;

    if (points.length === 1) {
      const point = points[0];
      const transform = transformRef.current;
      applyTransform({
        ...transform,
        x: transform.x + point.x - previous.midpoint.x,
        y: transform.y + point.y - previous.midpoint.y,
      });
      gestureRef.current = { midpoint: point, distance: 0 };
      return;
    }

    const center = midpoint(points[0], points[1]);
    const currentDistance = Math.max(1, distance(points[0], points[1]));
    const ratio = previous.distance > 0 ? currentDistance / previous.distance : 1;
    const geometry = getGeometry();
    if (!geometry) return;
    const transform = transformRef.current;
    const nextZoom = Math.max(1, Math.min(MAX_ZOOM, transform.zoom * ratio));
    const appliedRatio = nextZoom / transform.zoom;
    applyTransform({
      zoom: nextZoom,
      x: center.x + appliedRatio * (geometry.centerX + transform.x - previous.midpoint.x) - geometry.centerX,
      y: center.y + appliedRatio * (geometry.centerY + transform.y - previous.midpoint.y) - geometry.centerY,
    });
    gestureRef.current = { midpoint: center, distance: currentDistance };
  }

  function endGesture(event: React.PointerEvent<HTMLCanvasElement>) {
    pointersRef.current.delete(event.pointerId);
    const points = [...pointersRef.current.values()];
    gestureRef.current = points.length >= 2
      ? { midpoint: midpoint(points[0], points[1]), distance: distance(points[0], points[1]) }
      : points.length === 1 ? { midpoint: points[0], distance: 0 } : null;
  }

  const zoomAt = useCallback((nextZoom: number, point?: Point) => {
    const geometry = getGeometry();
    if (!geometry) return;
    const transform = transformRef.current;
    const boundedZoom = Math.max(1, Math.min(MAX_ZOOM, nextZoom));
    const ratio = boundedZoom / transform.zoom;
    const anchor = point ?? { x: geometry.centerX, y: geometry.centerY };
    applyTransform({
      zoom: boundedZoom,
      x: anchor.x + ratio * (geometry.centerX + transform.x - anchor.x) - geometry.centerX,
      y: anchor.y + ratio * (geometry.centerY + transform.y - anchor.y) - geometry.centerY,
    });
  }, [applyTransform, getGeometry]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const factor = Math.exp(-event.deltaY * 0.0015);
      zoomAt(transformRef.current.zoom * factor, {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      });
    };
    canvas.addEventListener("wheel", handleWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", handleWheel);
  }, [zoomAt]);

  async function saveCrop() {
    const sourceCanvas = canvasRef.current;
    const image = imageRef.current;
    const geometry = getGeometry();
    if (!sourceCanvas || !image || !ready || !geometry) return;
    setSaving(true);
    setError("");
    try {
      const viewportSize = geometry.cropSize;
      const output = document.createElement("canvas");
      output.width = OUTPUT_SIZE;
      output.height = OUTPUT_SIZE;
      const context = output.getContext("2d");
      if (!context) throw new Error("浏览器无法编辑图片");

      const transform = transformRef.current;
      const baseScale = Math.max(viewportSize / image.width, viewportSize / image.height);
      const outputRatio = OUTPUT_SIZE / viewportSize;
      const scale = baseScale * transform.zoom * outputRatio;
      const width = image.width * scale;
      const height = image.height * scale;
      context.drawImage(
        image,
        OUTPUT_SIZE / 2 + transform.x * outputRatio - width / 2,
        OUTPUT_SIZE / 2 + transform.y * outputRatio - height / 2,
        width,
        height
      );

      const blob = await new Promise<Blob>((resolve, reject) => {
        output.toBlob((value) => value ? resolve(value) : reject(new Error("图片导出失败")), "image/webp", 0.9);
      });
      const baseName = file.name.replace(/\.[^.]+$/, "") || "photo";
      await onConfirm(new File([blob], `${baseName}-cropped.webp`, { type: "image/webp" }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "图片编辑失败");
      setSaving(false);
    }
  }

  function reset() {
    applyTransform({ zoom: 1, x: 0, y: 0 });
  }

  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto bg-white" role="dialog" aria-modal="true" aria-labelledby="photo-editor-title">
      <div className="mx-auto flex min-h-[100svh] w-full max-w-[768px] flex-col px-4 pb-[max(20px,env(safe-area-inset-bottom))] pt-[max(12px,env(safe-area-inset-top))]">
        <header className="grid min-h-16 grid-cols-[64px_minmax(0,1fr)_64px] items-center gap-2 border-b-[1.5px] border-[var(--line)] py-2">
          <button type="button" onClick={onCancel} disabled={saving} className="min-h-11 rounded-[var(--radius-btn)] border-[1.5px] border-[var(--line)] bg-white px-2 text-sm font-black transition-colors active:bg-[var(--paper)] disabled:opacity-40">取消</button>
          <strong id="photo-editor-title" className="truncate px-2 text-center text-lg font-black">{label}</strong>
          <button type="button" onClick={saveCrop} disabled={!ready || saving} className="min-h-11 rounded-[var(--radius-btn)] border-[1.5px] border-[var(--orange)] bg-[var(--orange)] px-2 text-sm font-black transition-opacity active:opacity-75 disabled:opacity-40">
            {saving ? "处理中" : "完成"}
          </button>
        </header>

        <div className="flex flex-1 flex-col justify-center py-5">
          <div className="relative mx-auto h-[min(58svh,540px)] min-h-[340px] w-full max-w-[560px] overflow-hidden bg-[var(--foreground)]">
            <canvas
              ref={canvasRef}
              aria-label="照片编辑区域，可拖动和缩放"
              className="absolute inset-0 block h-full w-full cursor-grab touch-none select-none active:cursor-grabbing"
              onPointerDown={beginGesture}
              onPointerMove={moveGesture}
              onPointerUp={endGesture}
              onPointerCancel={endGesture}
            />
            {!ready && !error && <div className="absolute inset-0 flex items-center justify-center text-sm font-bold text-white">正在读取图片…</div>}
            <div
              ref={frameRef}
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 aspect-square w-[74%] max-w-[420px] -translate-x-1/2 -translate-y-1/2 border-[2px] border-[var(--orange)] shadow-[0_0_0_9999px_rgba(0,0,0,.58)]"
            />
          </div>

          <div className="mx-auto mt-4 w-full max-w-[560px] px-2">
            <p className="text-center text-sm font-bold leading-6 text-[var(--muted)]">拖动改变位置 · 双指或滚轮缩放</p>
            <div className="mt-3 flex items-center gap-2">
              <button type="button" onClick={() => zoomAt(zoom - 0.2)} aria-label="缩小照片" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-btn)] border-[1.5px] border-[var(--orange)] bg-white text-xl font-black text-[var(--orange)] transition-colors active:bg-[var(--orange-soft)]">−</button>
              <input
                type="range"
                min="1"
                max={MAX_ZOOM}
                step="0.01"
                value={zoom}
                onChange={(event) => zoomAt(Number(event.target.value))}
                aria-label="照片缩放"
                className="h-11 min-w-0 flex-1 accent-[var(--orange)]"
              />
              <button type="button" onClick={() => zoomAt(zoom + 0.2)} aria-label="放大照片" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-btn)] border-[1.5px] border-[var(--orange)] bg-white text-xl font-black text-[var(--orange)] transition-colors active:bg-[var(--orange-soft)]">＋</button>
            </div>
            <button type="button" onClick={reset} className="mt-2 min-h-11 w-full rounded-[var(--radius-btn)] text-sm font-black text-[var(--orange)] transition-colors active:bg-[var(--orange-soft)]">恢复居中</button>
          </div>
          {error && <p role="alert" className="mx-auto mt-3 w-full max-w-[560px] border-[1.5px] border-[var(--orange)] bg-[var(--orange-soft)] p-3 text-sm font-bold">{error}</p>}
        </div>
      </div>
    </div>
  );
}
