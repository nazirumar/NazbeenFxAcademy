import { redirect } from "next/navigation";

/** Notification history lives in the existing admin notifications view. */
export default function AdminCommunicationNotificationsPage() {
  redirect("/admin/notifications");
}
