import { PageHeader } from "@/components/shared/page-header";
import { AvailabilityEditor } from "@/components/instructors/admin-controls";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getAvailability, listBookableSlots } from "@/modules/mentorship/appointments";

export const metadata = { title: "Availability — Instructor" };

export default async function InstructorAvailabilityPage() {
  const user = await requireAuthenticatedUser("/instructor/availability");
  const availability = await getAvailability(user.id);
  const slots = await listBookableSlots(user.id, 14);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Availability"
        description="Weekly rules + date blackouts. Times are configured in your timezone; bookings are stored in UTC with your IANA zone retained for display."
        crumbs={[{ label: "Instructor", href: "/instructor" }, { label: "Availability" }]}
      />
      <AvailabilityEditor initial={availability.rules} timezone={availability.timezone} />
      {availability.exceptions.length > 0 ? (
        <section className="rounded-xl border border-border bg-surface p-4 text-sm">
          <h2 className="font-semibold">Blocked dates</h2>
          <p className="mt-1 text-muted-foreground">{availability.exceptions.map((row) => row.date).join(", ")}</p>
        </section>
      ) : null}
      <section className="rounded-xl border border-border bg-surface p-4 text-sm">
        <h2 className="font-semibold">Bookable slots (next 14 days)</h2>
        {slots.length === 0 ? (
          <p className="mt-1 text-muted-foreground">No bookable slots — configure weekly rules above.</p>
        ) : (
          <p className="mt-1 text-muted-foreground">
            {slots.length} slot(s) open, starting {new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(slots[0]!.startUtc)} UTC.
          </p>
        )}
      </section>
    </div>
  );
}
