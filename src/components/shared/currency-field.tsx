"use client";

import { COMMON_CURRENCY_CODES, normalizeCurrencyCode } from "@/config/currencies";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/**
 * Account-currency input shared by the journal and the calculators. Common
 * codes are offered as suggestions, but any three-letter code is accepted so
 * students can journal accounts in their real broker currency.
 */
export function CurrencyField({
  id,
  name,
  label = "Account currency",
  value,
  onChange,
  note,
}: {
  id: string;
  name?: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  note?: string;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        name={name}
        list={`${id}-currency-options`}
        value={value}
        onChange={(event) => onChange(normalizeCurrencyCode(event.target.value))}
        maxLength={3}
        autoComplete="off"
        spellCheck={false}
        placeholder="USD"
      />
      <datalist id={`${id}-currency-options`}>
        {COMMON_CURRENCY_CODES.map((code) => (
          <option key={code} value={code} />
        ))}
      </datalist>
      <p className="mt-1 text-xs text-muted-foreground">
        {note ?? "Pick a common code or type any 3-letter currency ISO code."}
      </p>
    </Field>
  );
}
