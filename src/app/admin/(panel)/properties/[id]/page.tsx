import { redirect } from "next/navigation";

// Admin views block on the server (session + live data); see the property layout.
export const instant = false;
export default async function UnitIndex({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/admin/properties/${id}/basics`);
}
