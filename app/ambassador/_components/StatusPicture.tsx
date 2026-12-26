"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Share2 } from "lucide-react";
import QRCode from "qrcode";
import { primaryButton, secondaryButton } from "@/app/components/booking/styles";
import { Say } from "@/app/components/portal/look";

const W = 1080;
const H = 1920;

const picture = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error("picture"));
  image.src = src;
});

/** Writes one centred line, smaller when it would not fit. */
function line(context: CanvasRenderingContext2D, text: string, y: number, size: number, weight: number, colour: string, font: string, widest: number) {
  let now = size;
  do {
    context.font = `${weight} ${now}px ${font}`;
    now -= 2;
  } while (context.measureText(text).width > widest && now > 20);
  context.fillStyle = colour;
  context.fillText(text, W / 2, y);
}

/**
 * Draws the picture for a WhatsApp status: our campus scene, and the
 * ambassador's own tag with a code people can scan from another phone.
 */
async function draw(canvas: HTMLCanvasElement, words: [string, string], code: string, name: string, link: string) {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas");
  const font = getComputedStyle(document.body).fontFamily || "sans-serif";
  await Promise.all([800, 700, 600].map((weight) => document.fonts.load(`${weight} 60px ${font}`).catch(() => undefined)));
  const [logo, scene, square] = await Promise.all([
    picture("/logo-white.png"),
    picture("/scene/campus.svg"),
    QRCode.toDataURL(link, { margin: 0, width: 760, errorCorrectionLevel: "M", color: { dark: "#0D2655", light: "#FFFFFF" } }).then(picture),
  ]);

  context.clearRect(0, 0, W, H);
  context.fillStyle = "#0D2655";
  context.fillRect(0, 0, W, H);
  // The scene stands on the bottom and fades into the sky above it.
  const sceneHeight = (W / 560) * 400;
  context.drawImage(scene, 0, H - sceneHeight, W, sceneHeight);
  const fade = context.createLinearGradient(0, H - sceneHeight, 0, H - sceneHeight + 260);
  fade.addColorStop(0, "#0D2655");
  fade.addColorStop(1, "rgba(13,38,85,0)");
  context.fillStyle = fade;
  context.fillRect(0, H - sceneHeight - 2, W, 264);

  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  context.font = `700 38px ${font}`;
  const brand = "Travel with Hawkins";
  const half = (context.measureText(brand).width + 92) / 2;
  context.drawImage(logo, W / 2 - half, 88, 72, 72);
  context.textAlign = "left";
  context.fillStyle = "#fff";
  context.fillText(brand, W / 2 - half + 92, 138);
  context.textAlign = "center";
  line(context, words[0], 298, 116, 800, "#fff", font, 960);
  line(context, words[1], 384, 62, 700, "#FF8A33", font, 960);

  // The tag.
  const x = 170, y = 530, w = 740, h = 960, cut = 92;
  context.lineCap = "round";
  context.lineWidth = 22;
  context.strokeStyle = "#F56600";
  context.beginPath();
  context.moveTo(W / 2, y + 48);
  context.bezierCurveTo(W / 2 - 130, y - 20, W / 2 - 110, y - 120, W / 2, y - 120);
  context.bezierCurveTo(W / 2 + 110, y - 120, W / 2 + 130, y - 20, W / 2, y + 48);
  context.stroke();
  context.save();
  context.shadowColor = "rgba(4,12,28,0.45)";
  context.shadowBlur = 50;
  context.shadowOffsetY = 18;
  context.fillStyle = "#fff";
  context.beginPath();
  context.moveTo(x + cut, y);
  context.lineTo(x + w - cut, y);
  context.lineTo(x + w, y + cut * 0.92);
  context.arcTo(x + w, y + h, x, y + h, 40);
  context.arcTo(x, y + h, x, y, 40);
  context.lineTo(x, y + cut * 0.92);
  context.closePath();
  context.fill();
  context.restore();
  context.beginPath();
  context.arc(W / 2, y + 50, 22, 0, Math.PI * 2);
  context.fillStyle = "#C7D2E2";
  context.fill();
  context.lineWidth = 10;
  context.strokeStyle = "#0D2655";
  context.stroke();

  line(context, "Book with my code", y + 150, 40, 700, "#B8420B", font, w - 100);
  line(context, code, y + 252, 104, 800, "#0D2655", font, w - 100);
  context.setLineDash([16, 14]);
  context.lineWidth = 4;
  context.strokeStyle = "#C2CEDF";
  context.beginPath();
  context.moveTo(x + 50, y + 302);
  context.lineTo(x + w - 50, y + 302);
  context.stroke();
  context.setLineDash([]);
  context.imageSmoothingEnabled = false;
  context.drawImage(square, W / 2 - 220, y + 336, 440, 440);
  context.imageSmoothingEnabled = true;
  line(context, name, y + 846, 46, 800, "#0B1931", font, w - 100);
  line(context, "travelwithhawkins.com", y + 908, 38, 600, "#43566A", font, w - 100);
}

export default function StatusPicture({ words, code, name, link }: { words: [string, string]; code: string; name: string; link: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"drawing" | "ready" | "failed">("drawing");
  const [message, setMessage] = useState("");
  const [first, second] = words;
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (!canvas.current) return;
      draw(canvas.current, [first, second], code, name, link)
        .then(() => { if (!cancelled) setState("ready"); })
        .catch(() => { if (!cancelled) setState("failed"); });
    }, 0);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [first, second, code, name, link]);

  const file = () => new Promise<File | null>((resolve) => canvas.current?.toBlob((blob) => resolve(blob ? new File([blob], `travel-with-hawkins-${code}.png`, { type: "image/png" }) : null), "image/png"));
  const save = async () => {
    const image = await file();
    if (!image) return setMessage("We could not save the picture on this phone.");
    const url = URL.createObjectURL(image);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = image.name;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setMessage("Saved. Open WhatsApp, then Updates, and add it to your status.");
  };
  const share = async () => {
    const image = await file();
    try {
      if (image && navigator.canShare?.({ files: [image] })) return await navigator.share({ files: [image] });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
    await save();
  };

  return (
    <div>
      <div className="mx-auto w-full max-w-[270px] overflow-hidden rounded-[22px] bg-navy shadow-[0_10px_28px_rgba(11,25,49,0.28)]">
        <canvas ref={canvas} width={W} height={H} role="img" aria-label={`Status picture: ${first} ${second}. Code ${code}.`} className={`block h-auto w-full transition-opacity ${state === "ready" ? "" : "opacity-0"}`} />
      </div>
      <div className="mt-5 grid grid-cols-2 gap-2.5">
        <button type="button" disabled={state !== "ready"} onClick={() => void share()} className={`${primaryButton} !px-3`}><Share2 size={19} aria-hidden="true" /> Share</button>
        <button type="button" disabled={state !== "ready"} onClick={() => void save()} className={`${secondaryButton} !px-3`}><Download size={19} aria-hidden="true" /> Save</button>
      </div>
      {state === "failed" && <div className="mt-3"><Say tone="bad">We could not draw the picture on this phone. Your link and message still work.</Say></div>}
      {message && <div className="mt-3"><Say tone="good">{message}</Say></div>}
    </div>
  );
}
