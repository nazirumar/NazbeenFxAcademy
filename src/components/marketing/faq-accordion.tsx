import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

/**
 * Accessible FAQ accordion (Radix primitives: keyboard + screen-reader
 * friendly). Optionally renders ids on items so answers can be deep-linked
 * (e.g. /faq#memberships).
 */
export function FAQAccordion({
  items,
  idPrefix,
}: {
  items: readonly { question: string; answer: string }[];
  idPrefix?: string;
}) {
  return (
    <Accordion type="single" collapsible className="space-y-3">
      {items.map((item, index) => (
        <AccordionItem
          key={item.question}
          value={`${idPrefix ?? "faq"}-${index}`}
          className="rounded-xl border border-border bg-card px-4 sm:px-5"
        >
          <AccordionTrigger className="text-left text-sm font-medium text-foreground hover:no-underline">
            {item.question}
          </AccordionTrigger>
          <AccordionContent className="text-sm leading-relaxed text-muted-foreground">
            {item.answer}
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}
