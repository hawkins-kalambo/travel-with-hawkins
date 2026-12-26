"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

/** Copies text, and says so. When the phone refuses, it shows the text to copy by hand. */
export default function CopyButton({ text, label, className }: { text: string; label: string; className: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("done");
      window.setTimeout(() => setState("idle"), 2200);
    } catch {
      setState("failed");
    }
  };
  if (state === "failed") return <input readOnly aria-label={label} value={text} onFocus={(event) => event.target.select()} className="min-h-[50px] w-full rounded-xl border-[1.5px] border-[#b9c5d8] px-3 text-base" />;
  return (
    <button type="button" onClick={() => void copy()} className={className}>
      {state === "done" ? <Check size={19} aria-hidden="true" /> : <Copy size={19} aria-hidden="true" />}
      <span aria-live="polite">{state === "done" ? "Copied" : label}</span>
    </button>
  );
}
