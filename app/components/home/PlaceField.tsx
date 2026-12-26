"use client";

import { useId, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { exactPlace, placeLabel, searchPlaces } from "@/lib/placeSearch";

type PlaceFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  universities: readonly string[];
  exclude?: string;
  inputRef?: Ref<HTMLInputElement>;
  className?: string;
  invalid?: boolean;
};

/**
 * A From or To box: type part of a town, a university or its short name, and
 * pick from the suggestions. The value is always a place we can book, or "".
 */
export default function PlaceField({ label, value, onChange, universities, exclude, inputRef, className = "", invalid = false }: PlaceFieldProps) {
  const id = useId();
  const listRef = useRef<HTMLUListElement>(null);
  // null: not typing, so the box shows the chosen place.
  const [text, setText] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const open = text !== null;
  const options = open ? searchPlaces(text, universities, exclude) : [];

  const choose = (place: string) => {
    onChange(place);
    setText(null);
  };

  const type = (next: string) => {
    setText(next);
    setActive(0);
    if (!next.trim()) onChange("");
  };

  const leave = () => {
    if (text === null) return;
    const typed = exactPlace(text, universities);
    // One suggestion left means there is no doubt about what was meant.
    const only = text.trim().length >= 3 && options.length === 1 ? options[0].value : null;
    const place = typed ?? only;
    if (place && place !== exclude) onChange(place);
    setText(null);
  };

  const move = (step: number) => {
    const next = Math.max(0, Math.min(options.length - 1, active + step));
    setActive(next);
    listRef.current?.children[next]?.scrollIntoView({ block: "nearest" });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) setText("");
      else move(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter" && open && options[active] && text?.trim()) {
      event.preventDefault();
      choose(options[active].value);
    } else if (event.key === "Escape" && open) {
      setText(null);
    }
  };

  return (
    <div className={`relative ${className}`}>
      <label htmlFor={id} className="block px-4 pt-2 text-xs lg:pt-2.5 lg:text-[13px] font-semibold text-slate-text">
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={open && options[active] ? `${id}-${active}` : undefined}
        aria-invalid={invalid || undefined}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="next"
        placeholder={open && value ? placeLabel(value) : "Town or trading centre"}
        value={text ?? placeLabel(value)}
        onFocus={(event) => {
          setText("");
          setActive(0);
          event.currentTarget.select();
        }}
        onChange={(event) => type(event.target.value)}
        onKeyDown={onKeyDown}
        onBlur={leave}
        className="block w-full truncate rounded-2xl !bg-transparent px-4 pb-2 pt-0.5 text-base lg:pb-2.5 lg:text-lg font-semibold text-navy-midnight outline-none placeholder:font-medium placeholder:text-slate-500"
      />
      {open && (
        <ul
          ref={listRef}
          id={`${id}-list`}
          role="listbox"
          aria-label={`${label}: places`}
          className="absolute inset-x-0 top-full z-30 mt-2 max-h-72 min-w-[260px] overflow-y-auto rounded-2xl border border-border-light bg-white p-1.5 shadow-[0_18px_48px_rgba(11,25,49,0.24)]"
        >
          {options.map((option, index) => (
            <li
              key={option.value}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === active}
              // Before the box loses focus, so the tap isn't lost.
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => choose(option.value)}
              className={`flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-1.5 text-[15px] font-semibold leading-snug text-navy-midnight lg:text-base hover:bg-off-white ${index === active ? "bg-off-white" : ""}`}
            >
              {option.label}
              {(option.kind === "university" || option.detail) && <span className="shrink-0 text-xs font-medium text-slate-text">{option.detail ?? "Campus"}</span>}
            </li>
          ))}
          {options.length === 0 && <li className="px-3 py-3 text-sm text-slate-text">We can&apos;t find that place. Try the nearest town.</li>}
        </ul>
      )}
    </div>
  );
}
