import { Layers, RefreshCw } from "lucide-react";
import { Status } from "../components/Status";
import { readiness } from "../lib/api";
export const dynamic = "force-dynamic";
export default async function Page() {
  const state = await readiness();
  return (
    <main className="mx-auto max-w-4xl px-6 py-16 sm:py-24">
      <div className="flex gap-3 items-center text-teal-800 font-bold">
        <Layers /> Content Recommendation System
      </div>
      <h1 className="mt-16 text-5xl sm:text-7xl tracking-tight font-semibold">
        Personalized discovery
      </h1>
      <p className="mt-5 text-lg max-w-xl text-slate-600">
        A platform in development for discovering content tailored to your
        interests and profession. Recommendations are coming in a later phase.
      </p>
      <section className="mt-12 rounded-3xl bg-white p-7 shadow-sm">
        <header className="flex justify-between mb-6 font-semibold">
          Phase 1 · Development
          <a href="/" className="flex items-center gap-2 text-teal-700">
            <RefreshCw size={16} />
            Refresh
          </a>
        </header>
        <Status name="Backend API" value={state.backend} />
      </section>
    </main>
  );
}
