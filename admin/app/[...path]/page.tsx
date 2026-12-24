import { cookies } from "next/headers";
import { redirect, notFound } from "next/navigation";
import { AdminLayout } from "../../components/Portal";
export default async function Page({
  params,
}: {
  params: Promise<{ path: string[] }>;
}) {
  const { path } = await params;
  if (
    !/^(readers|data\/(dashboard|connectors|github|huggingface|kaggle|file-import|rss|api-connectors|datasets|import|staging|classification-rules|schedules|import-history|error-logs|exports)(\/\d+)?|login|dashboard|roles(\/create|\/\d+\/edit)?|admin-management|audit-logs|modules|system-health|profile|settings|media|content-sources|contents(\/(create|articles|news|videos|drafts|review|published|scheduled|featured|archived|\d+(\/(edit|preview|revisions))?))?|masters\/(categories|subcategories|professions|interests|tags|languages|content-types|mapping\/(profession-interests|interest-categories)))$/.test(
      path.join("/"),
    )
  )
    notFound();
  const jar = await cookies();
  let user = null;
  if (jar.has("crs_a")) {
    const response = await fetch(
      process.env.NEXT_PUBLIC_API_URL + "/admin/auth/me",
      {
        headers: { cookie: "crs_a=" + jar.get("crs_a")?.value },
        cache: "no-store",
      },
    );
    if (response.ok) user = (await response.json()).data;
  }
  if (user && path[0] === "login")
    redirect(
      user.root || user.perms.includes("dashboard.view")
        ? "/dashboard"
        : "/profile",
    );
  if (!user && !jar.has("crs_r") && path[0] !== "login") redirect("/login");
  return (
    <AdminLayout user={user} path={path} renew={!user && jar.has("crs_r")} />
  );
}
