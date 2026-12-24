import { notFound } from "next/navigation";
import Page from "../page";
import ServicePage from "../../components/ServicePage";
export const dynamic = "force-dynamic";
export default async function Route({
  params,
}: {
  params: Promise<{ path: string[] }>;
}) {
  const p = (await params).path.join("/");
  if (p === "status") return <ServicePage />;
  if (
    !/^(for-you|popular|latest|explore|following|saved|settings|login|register|onboarding|profile|search|(topic|category)\/\d+|post\/[a-z0-9-]+)$/.test(
      p,
    )
  )
    notFound();
  return <Page />;
}
