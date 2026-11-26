import { notFound } from "next/navigation";
import { CustomerDetail } from "@/components/admin/admin-screens";
export const metadata = { title: "Customer" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return <CustomerDetail id={id} />;
}
