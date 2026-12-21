"use client";

import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";

type Detector = { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> };

/**
 * Reads QR codes from the phone's back camera. Uses the browser's own QR
 * reader where there is one (Chrome on Android) and a small JavaScript reader
 * elsewhere. The same code isn't reported again for 3 seconds.
 */
export default function QrScanner({ onCode, onClose }: { onCode: (text: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  const last = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  const report = useRef(onCode);

  useEffect(() => {
    report.current = onCode;
  }, [onCode]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const NativeDetector = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
    let detector: Detector | null = null;
    try {
      detector = NativeDetector ? new NativeDetector({ formats: ["qr_code"] }) : null;
    } catch {
      detector = null;
    }

    const found = (text: string) => {
      const now = Date.now();
      if (text === last.current.text && now - last.current.at < 3000) return;
      last.current = { text, at: now };
      navigator.vibrate?.(80);
      report.current(text);
    };

    const tick = async () => {
      if (stopped) return;
      const v = video.current;
      if (v && v.readyState >= 2 && v.videoWidth) {
        try {
          if (detector) {
            const codes = await detector.detect(v);
            if (codes[0]?.rawValue) found(codes[0].rawValue);
          } else if (ctx) {
            const scale = Math.min(1, 640 / v.videoWidth);
            canvas.width = Math.round(v.videoWidth * scale);
            canvas.height = Math.round(v.videoHeight * scale);
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" });
            if (code?.data) found(code.data);
          }
        } catch {}
      }
      timer = window.setTimeout(tick, 200);
    };

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (video.current) {
          video.current.srcObject = stream;
          await video.current.play().catch(() => {});
        }
        tick();
      } catch {
        setError("Couldn't open the camera. Allow camera access for this site, or type the booking ID below.");
      }
    })();

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="overflow-hidden rounded-2xl bg-black">
      {error ? (
        <p className="p-5 text-sm text-white">{error}</p>
      ) : (
        <div className="relative aspect-square w-full sm:aspect-video">
          <video ref={video} playsInline muted className="absolute inset-0 h-full w-full object-cover" />
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="h-56 w-56 rounded-3xl border-4 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
          </div>
          <p className="absolute inset-x-0 bottom-3 text-center text-sm font-semibold text-white drop-shadow">Point at the ticket&apos;s QR code</p>
        </div>
      )}
      <button type="button" onClick={onClose} className="block w-full bg-slate-900 py-3 text-sm font-semibold text-white">
        Stop camera
      </button>
    </div>
  );
}
