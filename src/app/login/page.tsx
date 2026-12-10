import { redirect } from "next/navigation";
import { LoginCard } from "~/components/dashboard/login-card";
import { getOwnerSession } from "~/server/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in" };

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getOwnerSession()) redirect("/dashboard");
  const { error } = await searchParams;
  return <LoginCard error={error} />;
}
