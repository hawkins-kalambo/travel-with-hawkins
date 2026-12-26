"use client";

import { MALAWI_TOWNS, TRADING_CENTRES } from "@/lib/tripSearchData";

// One "From"/"To" picker for the nationwide search: towns and cities first,
// universities as their own group. See lib/places.ts for how a pair becomes
// a trip.
export default function PlaceSelect({
  value,
  onChange,
  universities,
  placeholder,
  className = "template-input",
  required = false,
  exclude,
  selectRef,
  ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  universities: readonly string[];
  placeholder: string;
  className?: string;
  required?: boolean;
  exclude?: string;
  selectRef?: React.Ref<HTMLSelectElement>;
  ariaLabel?: string;
}) {
  return (
    <select ref={selectRef} required={required} aria-label={ariaLabel} className={className} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{placeholder}</option>
      <optgroup label="Towns & cities">
        {MALAWI_TOWNS.filter((town) => town !== exclude).map((town) => (
          <option key={town} value={town}>
            {town}
          </option>
        ))}
      </optgroup>
      <optgroup label="Trading centres and stops">
        {TRADING_CENTRES.filter((place) => place !== exclude).map((place) => (
          <option key={place} value={place}>
            {place}
          </option>
        ))}
      </optgroup>
      {universities.length > 0 && (
        <optgroup label="Universities">
          {universities
            .filter((university) => university !== exclude)
            .map((university) => (
              <option key={university} value={university}>
                {university}
              </option>
            ))}
        </optgroup>
      )}
    </select>
  );
}
