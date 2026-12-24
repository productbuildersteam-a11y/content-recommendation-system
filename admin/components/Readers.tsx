"use client";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
export function Readers({ manage }: { manage: boolean }) {
  const [data, set] = useState<any>(),
    [query, search] = useState(""),
    [page, go] = useState(1),
    [version, reload] = useState(0),
    [error, msg] = useState("");
  useEffect(() => {
    let live = true;
    const timer = setTimeout(
      () =>
        api("readers?q=" + encodeURIComponent(query) + "&page=" + page)
          .then((r) => {
            if (live) set(r);
          })
          .catch((e) => msg(e.message)),
      200,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [page, query, version]);
  return (
    <>
      {error && <p role="alert">{error}</p>}
      <div className="cards">
        {Object.entries(data?.metrics || {}).map(([k, v]) => (
          <article key={k}>
            {k === "total" ? "Registered readers" : k}
            <strong>{String(v)}</strong>
          </article>
        ))}
      </div>
      <article style={{ overflowX: "auto" }}>
        <label>
          Find readers
          <input
            type="search"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              go(1);
            }}
            placeholder="Name or email"
          />
        </label>
        <table>
          <thead>
            <tr>
              {[
                "Reader",
                "Profession",
                "Onboarding",
                "Access",
                "Joined",
                ...(manage ? ["Actions"] : []),
              ].map((k) => (
                <th key={k}>{k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data?.items.map((r: any) => (
              <tr key={r.id}>
                <td>
                  {r.name}
                  <br />
                  {r.email}
                </td>
                <td>{r.profession || "—"}</td>
                <td>{r.onboarded ? "Complete" : "Pending"}</td>
                <td>{r.status ? "Active" : "Suspended"}</td>
                <td>{new Date(r.created_at).toLocaleDateString()}</td>
                {manage && (
                  <td>
                    <button
                      onClick={async () => {
                        if (
                          !confirm(
                            (r.status
                              ? "Suspend access and revoke all sessions for "
                              : "Reactivate ") +
                              r.email +
                              "?",
                          )
                        )
                          return;
                        try {
                          await api("readers/" + r.id + "/status", "PATCH", {
                            active: !r.status,
                          });
                          reload((v) => v + 1);
                        } catch (e: any) {
                          msg(e.message);
                        }
                      }}
                    >
                      {r.status ? "Suspend" : "Reactivate"}
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {!data?.items.length && (
          <p>{data ? "No matching readers." : "Loading…"}</p>
        )}
        <button disabled={page === 1} onClick={() => go(page - 1)}>
          Previous
        </button>{" "}
        {page}{" "}
        <button
          disabled={data?.items.length !== 25}
          onClick={() => go(page + 1)}
        >
          Next
        </button>
      </article>
    </>
  );
}
