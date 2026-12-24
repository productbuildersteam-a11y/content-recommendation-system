import Fieldnote from "../components/Fieldnote";
import ServicePage from "../components/ServicePage";
export const dynamic = "force-dynamic";
export default function Page() {
  return process.env.PORT === "13000" || process.env.READER_ENABLED === "1" ? (
    <Fieldnote />
  ) : (
    <ServicePage />
  );
}
