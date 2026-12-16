"use client";

import { useActionState, useEffect } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  CONTACT_SUBJECT_OPTIONS,
  contactSchema,
  type ContactFormValues,
} from "@/modules/contact/schemas";
import { submitContactAction, type ContactState } from "@/modules/contact/actions";
import { cn } from "@/lib/utils";

const initialState: ContactState = { status: "idle" };

/**
 * Contact form - progressive enhancement (server action attached as the
 * form `action`), RHF for instant client feedback, honeypot field for spam,
 * server-side validation + rate limiting in the action.
 */
export function ContactForm() {
  const [state, formAction, isPending] = useActionState(submitContactAction, initialState);
  const form = useForm<ContactFormValues>({
    resolver: zodResolver(contactSchema),
    mode: "onTouched",
    defaultValues: { name: "", email: "", subject: "", message: "", company: "" },
  });
  const selectedSubject = useWatch({ control: form.control, name: "subject" });

  useEffect(() => {
    if (state.status === "success") {
      form.reset({ name: "", email: "", subject: "", message: "", company: "" });
    }
  }, [state, form]);

  const errorFor = (field: keyof ContactFormValues) =>
    form.formState.errors[field]?.message ??
    (state.status === "error" ? state.fieldErrors?.[field]?.[0] : undefined);

  return (
    <form action={formAction} noValidate className="space-y-5">
      {/* Honeypot: hidden from humans and assistive tech; bots fill it. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Company
          <input type="text" tabIndex={-1} autoComplete="off" {...form.register("company")} />
        </label>
      </div>

      {state.status === "success" ? (
        <p
          role="status"
          className="rounded-lg border border-success/40 bg-success/10 px-3 py-2.5 text-sm text-foreground"
        >
          {state.message}
        </p>
      ) : null}
      {state.status === "error" && state.message ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
        >
          {state.message}
        </p>
      ) : null}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field data-invalid={errorFor("name") ? "" : undefined}>
          <FieldLabel htmlFor="contact-name">Name</FieldLabel>
          <Input
            id="contact-name"
            type="text"
            autoComplete="name"
            aria-invalid={Boolean(errorFor("name"))}
            {...form.register("name")}
          />
          <FieldError>{errorFor("name")}</FieldError>
        </Field>

        <Field data-invalid={errorFor("email") ? "" : undefined}>
          <FieldLabel htmlFor="contact-email">Email</FieldLabel>
          <Input
            id="contact-email"
            type="email"
            autoComplete="email"
            aria-invalid={Boolean(errorFor("email"))}
            {...form.register("email")}
          />
          <FieldError>{errorFor("email")}</FieldError>
        </Field>
      </div>

      <Field data-invalid={errorFor("subject") ? "" : undefined}>
        <FieldLabel htmlFor="contact-subject">Subject</FieldLabel>
        <input type="hidden" name="subject" value={selectedSubject ?? ""} readOnly />
        <Select
          value={selectedSubject || undefined}
          onValueChange={(value) => {
            form.setValue("subject", value, { shouldValidate: true, shouldDirty: true, shouldTouch: true });
          }}
        >
          <SelectTrigger
            id="contact-subject"
            className={cn("w-full", errorFor("subject") && "border-destructive")}
            aria-invalid={Boolean(errorFor("subject"))}
          >
            <SelectValue placeholder="Choose a subject" />
          </SelectTrigger>
          <SelectContent>
            {CONTACT_SUBJECT_OPTIONS.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldError>{errorFor("subject")}</FieldError>
      </Field>

      <Field data-invalid={errorFor("message") ? "" : undefined}>
        <FieldLabel htmlFor="contact-message">Message</FieldLabel>
        <Textarea
          id="contact-message"
          rows={6}
          aria-invalid={Boolean(errorFor("message"))}
          {...form.register("message")}
        />
        <FieldError>{errorFor("message")}</FieldError>
        <p className="text-xs text-muted-foreground">
          20-5000 characters. Every message is saved to the academy inbox; replies go to the address
          you enter here.
        </p>
      </Field>

      <Button type="submit" className="w-full sm:w-auto" disabled={isPending}>
        {isPending ? "Sending..." : "Send message"}
      </Button>
    </form>
  );
}
