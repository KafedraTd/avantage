"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

function normalizeMoneyTyping(raw: string): string {
  const cleaned = raw.replace(/[^\d.,]/g, "").replace(/\./g, ",");
  const firstComma = cleaned.indexOf(",");
  const intPart = (firstComma === -1 ? cleaned : cleaned.slice(0, firstComma)).slice(0, 12);
  const decPart = firstComma === -1 ? "" : cleaned.slice(firstComma + 1).replace(/[^\d]/g, "").slice(0, 2);
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return firstComma === -1 ? grouped : `${grouped},${decPart}`;
}

export function parseMoney(raw: string): number {
  const normalized = raw.replace(/[\s ]/g, "").replace(",", ".");
  const value = Number.parseFloat(normalized);
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.round(value * 100) / 100;
}

export function formatMoneyInput(value: number): string {
  if (!value) return "";
  return value.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Money input with thousand separators and 2 decimals (decimal=2, ru-RU). */
export function MoneyInput({ value, onChange, placeholder, ariaLabel, className, disabled }: {
  value: number;
  onChange: (value: number) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  disabled?: boolean;
}) {
  const [text, setText] = useState(() => formatMoneyInput(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setText(formatMoneyInput(value));
  }, [value, focused]);

  return (
    <Input
      value={text}
      disabled={disabled}
      inputMode="decimal"
      placeholder={placeholder}
      aria-label={ariaLabel}
      className={cn("text-right", className)}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        const parsed = parseMoney(text);
        if (parsed !== value) onChange(parsed);
        setText(formatMoneyInput(parsed));
      }}
      onChange={(event) => {
        const next = normalizeMoneyTyping(event.target.value);
        setText(next);
        const parsed = parseMoney(next);
        if (parsed !== value) onChange(parsed);
      }}
    />
  );
}
