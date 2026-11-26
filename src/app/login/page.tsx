import { redirect } from "next/navigation";
import { getSessionUser, getDefaultRedirectForUser } from "@/lib/authz";
import { LoginForm } from "./LoginForm";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Sign In · RiderHub 360",
  description: "Sign in to your RiderHub 360 association workspace",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ switch?: string }>;
}) {
  const sp = await searchParams;
  if (sp.switch !== "1") {
    const user = await getSessionUser();
    if (user) {
      redirect(await getDefaultRedirectForUser(user.id, user.platformRole));
    }
  }
  return <LoginForm />;
}
