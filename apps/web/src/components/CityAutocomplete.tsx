"use client";

import { useMemo, useState } from "react";
import { formatCityLabel, searchCities, type CityOption } from "@/lib/cities";

interface CityAutocompleteProps {
  id?: string;
  value: string;
  selectedCity: CityOption | null;
  onSelect: (city: CityOption) => void;
  onClear: () => void;
}

export function CityAutocomplete({
  id = "auth-city",
  value,
  selectedCity,
  onSelect,
  onClear,
}: CityAutocompleteProps) {
  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const suggestions = useMemo(() => searchCities(query), [query]);

  const handleSelect = (option: CityOption) => {
    setQuery(option.name);
    setOpen(false);
    setActiveIndex(0);
    onSelect(option);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      setOpen(true);
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (suggestions.length === 0 ? 0 : (prev + 1) % suggestions.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        suggestions.length === 0 ? 0 : (prev - 1 + suggestions.length) % suggestions.length,
      );
    } else if (e.key === "Enter" && open && suggestions[activeIndex]) {
      e.preventDefault();
      handleSelect(suggestions[activeIndex]!);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div className="relative">
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-neutral-700">
        City
      </label>
      <div className="relative">
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls={`${id}-listbox`}
          placeholder="Search city..."
          value={query}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActiveIndex(0);
            if (!e.target.value) onClear();
          }}
          onKeyDown={handleKeyDown}
          className="w-full rounded-lg border border-neutral-300 py-2 pl-3 pr-8 text-sm focus:border-orange-500 focus:outline-none"
        />
        {query && (
          <button
            type="button"
            aria-label="Clear city search"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setQuery("");
              setActiveIndex(0);
              onClear();
              setOpen(true);
            }}
            className="absolute inset-y-0 right-0 flex items-center px-2.5 text-neutral-400 hover:text-neutral-700"
          >
            ×
          </button>
        )}
      </div>

      {open && (
        <ul
          id={`${id}-listbox`}
          role="listbox"
          className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-neutral-200 bg-white py-1 shadow-lg"
        >
          {suggestions.length === 0 ? (
            <li className="px-3 py-2 text-xs text-neutral-500">No matching cities found.</li>
          ) : (
            suggestions.map((option, idx) => (
              <li
                key={`${option.name}-${option.state}`}
                role="option"
                aria-selected={idx === activeIndex}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelect(option);
                }}
                className={`flex cursor-pointer items-center justify-between px-3 py-2 text-xs ${
                  idx === activeIndex ? "bg-orange-50 text-orange-900" : "text-neutral-800 hover:bg-neutral-50"
                }`}
              >
                <div>
                  <p className="font-medium">{option.name}</p>
                  <p className="text-[11px] text-neutral-500">
                    {option.state}, {option.country}
                  </p>
                </div>
                {!option.supported && (
                  <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] text-neutral-500">
                    Coming soon
                  </span>
                )}
              </li>
            ))
          )}
        </ul>
      )}

      {selectedCity && !selectedCity.supported && (
        <p className="mt-1 text-xs text-amber-700">
          Twiggy Genie is not available in {formatCityLabel(selectedCity)} yet.
        </p>
      )}
    </div>
  );
}
