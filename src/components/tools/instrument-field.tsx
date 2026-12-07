"use client";

import {
  CUSTOM_SYMBOL,
  INSTRUMENT_SPECS,
  normalizeInstrumentSymbol,
} from "@/modules/tools/instruments";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/**
 * Free-form instrument input shared by the journal and the calculators.
 *
 * Registered reference instruments are offered as suggestions, but any pair
 * code is accepted: unlisted pairs need a contract size and pip size, which
 * the surrounding form collects. The platform never invents broker specs.
 */
export function InstrumentField({
  id,
  name,
  label = "Instrument",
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
        list={`${id}-instrument-options`}
        value={value}
        onChange={(event) => onChange(normalizeInstrumentSymbol(event.target.value))}
        maxLength={16}
        autoComplete="off"
        spellCheck={false}
        placeholder="EURUSD"
      />
      <datalist id={`${id}-instrument-options`}>
        {INSTRUMENT_SPECS.map((spec) => (
          <option key={spec.symbol} value={spec.symbol} />
        ))}
        <option value={CUSTOM_SYMBOL} />
      </datalist>
      <p className="mt-1 text-xs text-muted-foreground">
        {note ??
          "Type any pair your broker offers. Unlisted pairs need a contract size and pip size below."}
      </p>
    </Field>
  );
}
