import { Check, Minus } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PRICING_COMPARISON } from "@/config/pricing-data";

function Cell({ value, label }: { value: boolean; label: string }) {
  return value ? (
    <>
      <Check className="size-4 text-primary" aria-hidden="true" />
      <span className="sr-only">{label}: included</span>
    </>
  ) : (
    <>
      <Minus className="size-4 text-muted-foreground/60" aria-hidden="true" />
      <span className="sr-only">{label}: not included</span>
    </>
  );
}

export function PricingComparison() {
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-1/2">Feature</TableHead>
            <TableHead className="text-center">Free</TableHead>
            <TableHead className="text-center">Pro</TableHead>
            <TableHead className="text-center">Mentorship</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {PRICING_COMPARISON.map((row) => (
            <TableRow key={row.feature}>
              <TableCell className="text-sm text-foreground">{row.feature}</TableCell>
              <TableCell className="text-center">
                <span className="inline-flex justify-center">
                  <Cell value={row.free} label={row.feature} />
                </span>
              </TableCell>
              <TableCell className="text-center">
                <span className="inline-flex justify-center">
                  <Cell value={row.pro} label={row.feature} />
                </span>
              </TableCell>
              <TableCell className="text-center">
                <span className="inline-flex justify-center">
                  <Cell value={row.mentorship} label={row.feature} />
                </span>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
