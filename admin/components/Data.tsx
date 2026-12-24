"use client";
import { useState, useEffect, useRef } from "react";
import { api } from "../lib/api";
export const dataTitles: Record<string, string> = {
  dashboard: "Data Dashboard",
  connectors: "Data Connectors",
  github: "GitHub Import",
  huggingface: "Hugging Face Import",
  kaggle: "Kaggle Import",
  "file-import": "File Import",
  rss: "RSS & Atom Feeds",
  "api-connectors": "External APIs",
  datasets: "Dataset Library",
  import: "Import Wizard",
  staging: "Staging & Review",
  "classification-rules": "Classification Rules",
  schedules: "Import Schedules",
  "import-history": "Import History",
  "error-logs": "Error Logs",
  exports: "ML Dataset Export",
};
type R = Record<string, any>;
const providers: R = {
  github: "github",
  huggingface: "huggingface",
  kaggle: "kaggle",
  "file-import": "local",
  rss: "rss",
  "api-connectors": "api",
};
const endpoints: R = {
  dashboard: "data-dashboard",
  datasets: "datasets",
  import: "datasets",
  staging: "import-staging",
  "classification-rules": "classification-rules",
  schedules: "import-schedules",
  "import-history": "import-jobs",
  "error-logs": "import-logs",
  exports: "dataset-exports",
};
const pretty = (x: any) => JSON.stringify(x, null, 2);
function download(name: string, data: string) {
  const u = URL.createObjectURL(new Blob([data], { type: "text/plain" })),
    a = document.createElement("a");
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1500);
}
function Grid({ rows }: { rows: R[] }) {
  if (!rows.length) return <p>No records yet.</p>;
  const keys = Object.keys(rows[0]);
  return (
    <div style={{ overflow: "auto", maxHeight: 450 }}>
      <table>
        <thead>
          <tr>
            {keys.map((k) => (
              <th key={k}>{k}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {keys.map((k) => (
                <td
                  key={k}
                  style={{
                    maxWidth: 330,
                    whiteSpace: "normal",
                    overflowWrap: "anywhere",
                  }}
                >
                  {String(r[k] ?? "—").slice(0, 700)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Data({
  path,
  can,
}: {
  path: string[];
  can: (s: string) => boolean;
}) {
  const [, page, id] = path,
    base = endpoints[page] || "data-connectors",
    type = providers[page],
    connector = base === "data-connectors",
    job = base === "import-jobs",
    rules = base === "classification-rules",
    schedule = page === "schedules",
    wizard = base === "datasets" && id;
  const [rows, list] = useState<R[]>([]),
    [opts, options] = useState<R>({}),
    [form, edit] = useState<R>({}),
    [cfg, config] = useState<R>({}),
    [message, msg] = useState(""),
    [output, show] = useState<any>(),
    [sample, size] = useState(20),
    [preview, view] = useState<R>(),
    [fields, map] = useState<R[]>([]),
    [step, go] = useState(1),
    [search, find] = useState(""),
    [num, turn] = useState(1),
    [loading, busy] = useState(false),
    [version, refresh] = useState(0);
  const [info, setInfo] = useState<R | null>(null);
  const [draft, setDraft] = useState<R>({});
  async function previewReview(review: R) {
    const result = await api("data-connectors/github-review", "POST", review);
    setTree(null);
    config({
      identifier: review.repo,
      file: review.path,
      revision: review.revision,
      review,
      purpose: "corpus",
      formats: ["md"],
      storage: false,
      ml: false,
      limit: 1,
    });
    edit({ connector_type: "github" });
    setReport(result);
  }
  const [report, setReport] = useState<R | null>(null);
  const [tree, setTree] = useState<R | null>(null);
  const controller = useRef<AbortController | null>(null);
  async function run(fn: () => Promise<any>) {
    busy(true);
    msg("");
    try {
      await fn();
      refresh((x) => x + 1);
    } catch (e: any) {
      msg(e.message);
    } finally {
      busy(false);
    }
  }
  useEffect(() => {
    let live = true;
    async function load() {
      const query =
        "?page=" +
        num +
        (page === "staging" && location.search
          ? "&" + location.search.slice(1)
          : "");
      const result = await api(base + (id ? "/" + id : "") + query);
      if (!live) return;
      list(Array.isArray(result) ? result : [result]);
      if (job && id) show(await api(base + "/" + id + "/records" + query));
    }
    const update = () => load().catch((e) => msg(e.message));
    update();
    const timer = job ? setInterval(update, 4000) : undefined;
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [num, version, base, id, job, page]);
  useEffect(() => {
    if (connector || rules || wizard || page === "staging")
      api(base + "/options")
        .then(options)
        .catch((e) => msg(e.message));
    if (schedule || (page === "import" && !id))
      api("data-connectors")
        .then((v) => options({ connectors: v }))
        .catch((e) => msg(e.message));
  }, [base, page, id, wizard, rules, connector, schedule]);
  useEffect(() => {
    if (!wizard || !opts.targets) return;
    api("datasets/" + id + "/preview?size=" + sample)
      .then((p) => {
        view(p);
        const cols: string[] = JSON.parse(p.dataset.settings).columns;
        const aliases: R = {
          title: ["questions", "question", "query", "headline"],
          content: ["answers", "answer", "body", "text"],
          external_id: ["id", "guid"],
        };
        map(
          opts.targets.map((k: string) => {
            const old = p.mappings.find((m: R) => m.target_field === k);
            return {
              target_field: k,
              source_column:
                old?.source_column ??
                cols.find((v) =>
                  [k, ...(aliases[k] || [])].includes(
                    v.toLowerCase().trim().replaceAll(" ", "_"),
                  ),
                ) ??
                "",
              default_value: old?.default_value || "",
              transform_rule: old?.transform_rule || "trim",
              is_required: k === "title" || !!old?.is_required,
            };
          }),
        );
      })
      .catch((e) => msg(e.message));
  }, [wizard, id, opts, sample]);
  const set = (k: string, v: any, c = false) =>
    c ? config({ ...cfg, [k]: v }) : edit({ ...form, [k]: v });
  const input = (k: string, t = "text", c = false) => (
    <label key={k}>
      {k.replaceAll("_", " ")}
      <input
        type={t}
        step="any"
        value={(c ? cfg : form)[k] ?? ""}
        onChange={(e) =>
          set(
            k,
            t === "number" && e.target.value
              ? +e.target.value
              : e.target.value || undefined,
            c,
          )
        }
      />
    </label>
  );
  const select = (k: string, items: any[] = [], c = false) => (
    <label key={k}>
      {k.replaceAll("_", " ")}
      <select
        value={(c ? cfg : form)[k] ?? ""}
        onChange={(e) =>
          set(
            k,
            k.endsWith("_id")
              ? Number(e.target.value) || undefined
              : e.target.value,
            c,
          )
        }
      >
        <option value="">Select</option>
        {items.map((x) => (
          <option key={x.id ?? x} value={x.id ?? x}>
            {x.name ?? x} {x.reuse_permission || ""}
          </option>
        ))}
      </select>
    </label>
  );
  const toggle = (k: string, c = false) => (
    <label>
      <input
        type="checkbox"
        checked={!!(c ? cfg : form)[k]}
        onChange={(e) => set(k, e.target.checked, c)}
      />{" "}
      {k === "storage"
        ? "Collection and storage authorized"
        : k === "ml"
          ? "ML processing authorized"
          : k === "enabled"
            ? "Approve schedule"
            : k}
    </label>
  );
  const act = (url: string, data: any = {}, method = "POST") =>
    run(async () => {
      const r = await api(url, method, data);
      if (r?.files && connector) {
        const item = rows.find((x) => x.id === Number(url.split("/")[1]));
        if (item) start(item);
      }
      show(r);
      if (r?.id && url.endsWith("/sync"))
        location.assign("/data/import-history/" + r.id);
    });
  const start = (r: R = {}) => {
    edit({
      ...r,
      connector_type: r.connector_type || type,
      enabled: r.status === "active",
      minutes: r.schedule_expression || 60,
    });
    config(
      JSON.parse(r.configuration_json || '{"limit":25,"purpose":"research"}'),
    );
    show(null);
    window.scrollTo(0, 0);
  };
  const source = type || form.connector_type;
  const upload = (files: FileList | null) =>
    run(async () => {
      if (!files?.length || !form.id)
        throw Error("Select a saved local connector");
      const all = Array.from(files);
      if (all.reduce((a, f) => a + f.size, 0) > 5000000)
        throw Error("5 MB maximum");
      controller.current = new AbortController();
      const data = await Promise.all(
        all.map(async (f) => ({
          name: f.name,
          data: await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(",")[1]);
            reader.onerror = reject;
            reader.readAsDataURL(f);
          }),
        })),
      );
      const r = await api(
        "datasets/upload",
        "POST",
        { connector_id: form.id, files: data },
        true,
        controller.current.signal,
      );
      location.assign("/data/datasets/" + r.id);
    });
  function save() {
    return run(async () => {
      const keys = connector
        ? "name slug content_source_id connector_type credential_reference status"
        : rules
          ? "name category_id subcategory_id interest_id language_id keyword weight priority match_type status"
          : "connector_id frequency minutes enabled";
      const payload: R = Object.fromEntries(
        keys.split(" ").map((k) => [k, form[k]]),
      );
      if (connector) {
        payload.configuration = {
          ...cfg,
          query: form.parameters ? JSON.parse(form.parameters) : cfg.query,
        };
        payload.connector_type = source;
      } else if (schedule) payload.enabled = !!form.enabled;
      const r = await api(
        base + (form.id ? "/" + form.id : ""),
        form.id ? "PATCH" : "POST",
        payload,
      );
      msg("Saved #" + r.id);
      edit({ ...form, id: r.id });
    });
  }
  const taxonomy = opts.taxonomy || {};
  const metrics = rows[0]?.metrics;
  return (
    <section className="ingest">
      <style>
        {
          ".ingest{display:grid;gap:16px;min-width:0;grid-template-columns:minmax(0,1fr)}.ingest article{min-width:0;overflow:auto}.ingest .fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr));gap:12px;margin:12px 0}.ingest pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:330px;overflow:auto;font-size:12px}.ingest label{display:block;text-transform:capitalize}.ingest button,.ingest a{margin:4px;padding:7px 11px;border-radius:8px;background:#ecf1ff;color:#2948ac;display:inline-block}.ingest button:first-of-type{background:#354cd1;color:white}.ingest input:not([type=checkbox]),.ingest select{width:100%;min-width:0}.ingest progress{width:100%}.ingest h3{margin-bottom:8px}.ingest summary{cursor:pointer}.ingest .metric{font-size:22px;font-weight:650;display:block}"
        }
      </style>
      {message && <article role="alert">{message}</article>}
      {loading && <p role="status">Working…</p>}
      {metrics && (
        <>
          <div className="fields">
            {Object.entries(metrics).map(([k, v]) => (
              <article key={k}>
                {k.replaceAll("_", " ")}
                <strong className="metric">{String(v ?? "—")}</strong>
              </article>
            ))}
          </div>
          <article>
            <h3>Imports by source</h3>
            <Grid rows={rows[0].sources} />
            <h3>Recent jobs</h3>
            <Grid rows={rows[0].jobs} />
          </article>
        </>
      )}
      {page === "import" && !id && (
        <article>
          <h3>1 · Select source</h3>
          {Object.entries(providers).map(([k]) => (
            <a href={"/data/" + k} key={k}>
              {dataTitles[k]}
            </a>
          ))}
          <h3>2 · Choose a staged dataset below</h3>
        </article>
      )}
      {(connector || schedule || rules) &&
        can("data-" + (connector ? "connectors" : page) + ".manage") && (
          <article>
            <h3>
              {form.id
                ? "Edit #" + form.id
                : "New " +
                  (connector
                    ? "connector"
                    : rules
                      ? "classification rule"
                      : "schedule")}
            </h3>
            <div className="fields">
              {!schedule && input("name")}
              {connector && (
                <>
                  {input("slug")}
                  {select("content_source_id", opts.sources)}
                  {!type && select("connector_type", Object.values(providers))}
                  {source !== "local" && input("identifier", "text", true)}
                  {["github", "huggingface", "kaggle"].includes(source) &&
                    ["revision", "file", "checksum"].map((k) =>
                      input(k, "text", true),
                    )}
                  {source === "github" && can("data-connectors.download") && (
                    <>
                      <section
                        style={{
                          gridColumn: "1/-1",
                          padding: 16,
                          border: "1px solid #c1cfcf",
                          borderRadius: 12,
                        }}
                      >
                        <h3>Editorial preview</h3>
                        <p>
                          Browse files below or load a reviewed JSON file to
                          check a pinned Markdown document. No records are
                          saved. Check source rights separately before saving
                          this connector.
                        </p>
                        <label>
                          Reviewed JSON
                          <input
                            aria-label="Reviewed JSON"
                            type="file"
                            accept=".json"
                            disabled={loading}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = "";
                              if (!file) return;
                              run(async () => {
                                setReport(null);
                                if (file.size > 50000)
                                  throw Error("Review file too large");
                                const review = JSON.parse(await file.text());
                                await previewReview(review);
                              });
                            }}
                          />
                        </label>
                        {report &&
                          report.revision === cfg.revision &&
                          report.path === cfg.file &&
                          report.repo === cfg.identifier && (
                            <div data-testid="review">
                              <p>
                                <b>{report.repo}</b> / {report.path}
                              </p>
                              <small style={{ overflowWrap: "anywhere" }}>
                                {report.revision}
                              </small>
                              <h3>{report.row.title}</h3>
                              <p style={{ whiteSpace: "pre-line" }}>
                                {report.row.content || report.row.source_url}
                              </p>
                              <p>
                                {report.row.author_name} | {report.license} |{" "}
                                {report.row.language} |{" "}
                                {report.row.content_type}
                              </p>
                              {Object.entries(report.mapped).map(([k, v]) => (
                                <div key={k}>
                                  <b>{k}</b>{" "}
                                  {(v as string[]).join(", ") || "Unassigned"}
                                </div>
                              ))}
                              <p>
                                Duplicate check: {report.duplicate} |
                                Validation:{" "}
                                {report.errors.join(", ") || "passed"}
                              </p>
                            </div>
                          )}
                      </section>
                      <section
                        style={{
                          gridColumn: "1/-1",
                          padding: "16px",
                          background: "#f1f7f5",
                          color: "#183b36",
                          borderRadius: 12,
                        }}
                      >
                        <h3>Browse GitHub files</h3>
                        <p>
                          Enter the repository identifier above. Leave revision
                          empty for the default branch. Discovery and preview do
                          not store records.
                        </p>
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() =>
                            run(async () => {
                              setTree(null);
                              setReport(null);
                              const r = await api(
                                "data-connectors/github-preview?" +
                                  new URLSearchParams({
                                    repo: cfg.identifier || "",
                                    ref: cfg.revision || "",
                                  }),
                              );
                              setTree(r);
                              config({
                                ...cfg,
                                identifier: r.name,
                                review: undefined,
                                revision: r.revision,
                                file: "",
                              });
                            })
                          }
                        >
                          Find files
                        </button>
                        {tree &&
                          tree.name === cfg.identifier &&
                          tree.revision === cfg.revision && (
                            <>
                              <p>
                                {tree.name} | {tree.branch} | {tree.license} |{" "}
                                {tree.files.length} supported files{" "}
                                {tree.truncated && " (partial tree)"}
                              </p>
                              <small>{tree.revision}</small>
                              <label>
                                Repository file
                                <select
                                  aria-label="Repository file"
                                  value={cfg.file || ""}
                                  onChange={(e) =>
                                    config({ ...cfg, file: e.target.value })
                                  }
                                >
                                  <option value="">Select a file</option>
                                  {tree.files.map((x: R) => (
                                    <option key={x.path} value={x.path}>
                                      {x.path} ({x.size} bytes)
                                    </option>
                                  ))}
                                </select>
                              </label>
                              {/\.md$/i.test(cfg.file || "") && (
                                <>
                                  <button
                                    disabled={loading}
                                    type="button"
                                    onClick={() =>
                                      run(async () => {
                                        const info = await api(
                                          "data-connectors/github-markdown?" +
                                            new URLSearchParams({
                                              repo: tree.name,
                                              ref: tree.revision,
                                              file: cfg.file,
                                            }),
                                        );
                                        setInfo(info);
                                        setDraft({
                                          license: "URL only",
                                          anchor: info.links[0] || "",
                                          title: "",
                                          author: "",
                                          category: "",
                                          subcategory: "",
                                          professions: "",
                                          interests: "",
                                          tags: "",
                                          body: "",
                                        });
                                      })
                                    }
                                  >
                                    Inspect Markdown
                                  </button>
                                  {info &&
                                    info.path === cfg.file &&
                                    info?.revision === cfg.revision && (
                                      <>
                                        <p>
                                          Repository notices:{" "}
                                          {tree.notices.join(", ") ||
                                            "none detected"}
                                          . Verify the file and license before
                                          use. Treat all headings and links as
                                          untrusted text.
                                        </p>
                                        <a
                                          href={
                                            "https://github.com/" +
                                            tree.name +
                                            "/blob/" +
                                            tree.revision +
                                            "/" +
                                            cfg.file
                                              .split("/")
                                              .map(encodeURIComponent)
                                              .join("/")
                                          }
                                          target="_blank"
                                          rel="noopener noreferrer"
                                        >
                                          Open source on GitHub
                                        </a>
                                        <label>
                                          Use
                                          <select
                                            value={draft.license}
                                            onChange={(e) =>
                                              setDraft({
                                                ...draft,
                                                license: e.target.value,
                                                anchor:
                                                  (e.target.value === "MIT"
                                                    ? info.headings
                                                    : info.links)[0] || "",
                                                body: "",
                                              })
                                            }
                                          >
                                            <option>URL only</option>
                                            <option>MIT</option>
                                          </select>
                                        </label>
                                        <label>
                                          Source reference
                                          <select
                                            value={draft.anchor}
                                            onChange={(e) =>
                                              setDraft({
                                                ...draft,
                                                anchor: e.target.value,
                                              })
                                            }
                                          >
                                            {(draft.license === "MIT"
                                              ? info.headings
                                              : info.links
                                            ).map((s: string, i: number) => (
                                              <option key={i}>{s}</option>
                                            ))}
                                          </select>
                                        </label>
                                        <label>
                                          Title
                                          <input
                                            value={draft.title}
                                            onChange={(e) =>
                                              setDraft({
                                                ...draft,
                                                title: e.target.value,
                                              })
                                            }
                                          />
                                        </label>
                                        <label>
                                          Author or resource owner
                                          <input
                                            value={draft.author}
                                            onChange={(e) =>
                                              setDraft({
                                                ...draft,
                                                author: e.target.value,
                                              })
                                            }
                                          />
                                        </label>
                                        {draft.license === "MIT" && (
                                          <label>
                                            Original English guide (100
                                            characters minimum)
                                            <textarea
                                              style={{ width: "100%" }}
                                              rows={7}
                                              value={draft.body}
                                              onChange={(e) =>
                                                setDraft({
                                                  ...draft,
                                                  body: e.target.value,
                                                })
                                              }
                                            />
                                          </label>
                                        )}
                                        {Object.entries({
                                          category: "category",
                                          subcategory: "subcategory",
                                          professions: "profession",
                                          interests: "interest",
                                          tags: "tag",
                                        }).map(([k, t]) => (
                                          <label key={k}>
                                            {k}
                                            <select
                                              value={draft[k]}
                                              onChange={(e) =>
                                                setDraft({
                                                  ...draft,
                                                  [k]: e.target.value,
                                                  ...(k === "category"
                                                    ? { subcategory: "" }
                                                    : {}),
                                                })
                                              }
                                            >
                                              <option value="">
                                                Select {t}
                                              </option>
                                              {(taxonomy[t] || [])
                                                .filter(
                                                  (x: R) =>
                                                    t !== "subcategory" ||
                                                    x.category_id ===
                                                      taxonomy.category?.find(
                                                        (c: R) =>
                                                          c.name ===
                                                          draft.category,
                                                      )?.id,
                                                )
                                                .map((x: R) => (
                                                  <option key={x.id}>
                                                    {x.name}
                                                  </option>
                                                ))}
                                            </select>
                                          </label>
                                        ))}
                                        <button
                                          type="button"
                                          disabled={
                                            loading ||
                                            !draft.category ||
                                            !draft.title ||
                                            !draft.author ||
                                            !draft.anchor
                                          }
                                          onClick={() =>
                                            run(() =>
                                              previewReview({
                                                ...draft,
                                                repo: info.repo,
                                                path: info.path,
                                                revision: info.revision,
                                                digest: info.digest,
                                              }),
                                            )
                                          }
                                        >
                                          Check editorial preview
                                        </button>
                                      </>
                                    )}
                                </>
                              )}
                            </>
                          )}
                      </section>
                    </>
                  )}
                  {source === "huggingface" &&
                    ["config", "split"].map((k) => input(k, "text", true))}
                  {source === "api" && (
                    <>
                      {input("parameters")}
                      {input("path", "text", true)}
                      {input("pageParam", "text", true)}
                      {input("pages", "number", true)}
                    </>
                  )}
                  {can("data-connectors.credentials") &&
                    input("credential_reference")}
                  <label>
                    Allowed file formats
                    <select
                      multiple
                      value={cfg.formats || []}
                      onChange={(e) =>
                        set(
                          "formats",
                          Array.from(e.target.selectedOptions, (x) => x.value),
                          true,
                        )
                      }
                    >
                      {[
                        "csv",
                        "xlsx",
                        "xls",
                        "json",
                        "jsonl",
                        "txt",
                        "md",
                        "pdf",
                        "xml",
                      ].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                  {input("sheet", "text", true)}
                  {input("limit", "number", true)}
                  {input("bytes", "number", true)}
                  {input("threshold", "number", true)}
                  {["language", "category", "content_type"].map((k) =>
                    select(k + "_id", taxonomy[k], true),
                  )}
                  {select(
                    "purpose",
                    [
                      "corpus",
                      "research",
                      "benchmark",
                      "reference",
                      "classification",
                      "evaluation",
                    ],
                    true,
                  )}
                  {toggle("storage", true)}
                  {toggle("ml", true)}
                  <a href="/content-sources">Source rights</a>
                </>
              )}
              {rules && (
                <>
                  {input("keyword")}
                  {select("match_type", ["word", "phrase"])}
                  {input("weight", "number")}
                  {input("priority", "number")}
                  {["category", "subcategory", "interest", "language"].map(
                    (k) => select(k + "_id", taxonomy[k]),
                  )}
                </>
              )}
              {schedule ? (
                <>
                  {select("connector_id", opts.connectors)}
                  {select("frequency", [
                    "manual",
                    "hourly",
                    "daily",
                    "weekly",
                    "custom",
                  ])}
                  {input("minutes", "number")}
                  {toggle("enabled")}
                </>
              ) : (
                select("status", ["active", "disabled"])
              )}
            </div>
            <button disabled={loading} onClick={save}>
              Save
            </button>
            <button onClick={() => start()}>New</button>
            {rules && (
              <>
                {input("text")}
                <button
                  onClick={() => act(base + "/test", { text: form.text })}
                >
                  Test classification
                </button>
              </>
            )}
            {source === "local" && form.id && (
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  upload(e.dataTransfer.files);
                }}
              >
                <label>
                  Drop files or choose up to 5 MB
                  <input
                    type="file"
                    multiple
                    onChange={(e) => upload(e.target.files)}
                  />
                </label>
                <button onClick={() => controller.current?.abort()}>
                  Cancel upload
                </button>
              </div>
            )}
          </article>
        )}
      {page === "exports" && (
        <article>
          <div className="fields">
            {select("purpose", [
              "corpus",
              "classification",
              "evaluation",
              "benchmark",
            ])}
            {select("format", ["csv", "jsonl"])}
          </div>
          <button
            onClick={() =>
              run(async () => {
                const r = await api(base, "POST", form);
                download("dataset." + form.format, r.data);
                download("manifest.json", pretty(r.manifest));
              })
            }
          >
            Create authorized export
          </button>
        </article>
      )}

      {wizard && preview && (
        <article>
          <h3>
            {preview.dataset.name} · {preview.dataset.record_count} rows ·{" "}
            {preview.dataset.reuse_permission}
          </h3>
          <p>
            {preview.dataset.source_identifier}{" "}
            {preview.dataset.source_revision} {preview.dataset.license_name}
          </p>
          <details>
            <summary>Checksums, sheets and warnings</summary>
            <pre>{pretty(JSON.parse(preview.dataset.settings).files)}</pre>
          </details>
          <label>
            Sample size
            <select value={sample} onChange={(e) => size(+e.target.value)}>
              {[20, 30, 50].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <h3>Review totals</h3>
          <Grid rows={[preview.summary]} />
          {preview.dataset.dataset_type !== "corpus" && (
            <p>
              Selected purpose is {preview.dataset.dataset_type}. Only approved
              records with processing rights are eligible for the corresponding
              export. CMS import is disabled.
            </p>
          )}
          <h3>3. Preview records</h3>
          <Grid rows={preview.rows} />
          <button onClick={() => go(step === 1 ? 2 : 1)}>
            4 · Map columns
          </button>
          {step === 2 && (
            <>
              {fields.map((f, i) => {
                const update = (k: string, v: any) =>
                  map(fields.map((x, j) => (i === j ? { ...x, [k]: v } : x)));
                return (
                  <div className="fields" key={f.target_field}>
                    <label>
                      {f.target_field}
                      <select
                        value={f.source_column}
                        onChange={(e) =>
                          update("source_column", e.target.value)
                        }
                      >
                        <option value="">Unmapped</option>
                        {JSON.parse(preview.dataset.settings).columns.map(
                          (k: string) => (
                            <option key={k}>{k}</option>
                          ),
                        )}
                      </select>
                    </label>
                    <label>
                      Default
                      <input
                        value={f.default_value}
                        onChange={(e) =>
                          update("default_value", e.target.value)
                        }
                      />
                    </label>
                    <label>
                      Transform
                      <select
                        value={f.transform_rule}
                        onChange={(e) =>
                          update("transform_rule", e.target.value)
                        }
                      >
                        {["trim", "upper", "lower"].map((k) => (
                          <option key={k}>{k}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={f.is_required}
                        onChange={(e) =>
                          update("is_required", e.target.checked)
                        }
                      />{" "}
                      Required
                    </label>
                  </div>
                );
              })}
              <button
                onClick={() =>
                  run(async () => {
                    await api(base + "/" + id + "/mappings", "PUT", { fields });
                    const j = await api(
                      base + "/" + id + "/validate",
                      "POST",
                      {},
                    );
                    location.assign("/data/import-history/" + j.id);
                  })
                }
              >
                5 · Save, clean and classify
              </button>
            </>
          )}
          <a href={"/data/staging?dataset_id=" + id}>6 · Review suggestions</a>
          <button
            disabled={
              preview.dataset.dataset_type !== "corpus" ||
              !preview.summary.ready ||
              !can("data-datasets.import") ||
              !can("contents.create")
            }
            onClick={() =>
              run(async () => {
                if (
                  confirm(
                    "Import approved rows as private drafts, including explicitly approved draft revisions?",
                  )
                ) {
                  const j = await api(base + "/" + id + "/import", "POST", {
                    confirm: true,
                  });
                  location.assign("/data/import-history/" + j.id);
                }
              })
            }
          >
            7 · Confirm drafts
          </button>
        </article>
      )}
      {output && (
        <article>
          <h3>{job ? "8 · Record results" : "Result"}</h3>
          {Array.isArray(output) ? (
            <>
              <Grid rows={output} />
              {output.map((r) =>
                r.content_id ? (
                  <a key={r.content_id} href={"/contents/" + r.content_id}>
                    Draft #{r.content_id}
                  </a>
                ) : null,
              )}
            </>
          ) : (
            <>
              {Array.isArray(output.files) && (
                <div>
                  {output.files.map((f: R, i: number) => {
                    const name = f.path || f.name;
                    return name &&
                      /\.(csv|xlsx?|jsonl?|txt|md|pdf)$/i.test(name) ? (
                      <button
                        key={i}
                        onClick={() => {
                          set("file", name, true);
                          window.scrollTo(0, 0);
                        }}
                      >
                        {name}
                      </button>
                    ) : null;
                  })}
                </div>
              )}
              <pre>{pretty(output)}</pre>
            </>
          )}
        </article>
      )}
      {!metrics && !wizard && (
        <>
          <label>
            Filter this page
            <input
              type="search"
              value={search}
              onChange={(e) => find(e.target.value)}
            />
          </label>
          {!rows.length && <article>No records yet.</article>}
          {rows
            .filter(
              (r) =>
                (!type || type === r.connector_type) &&
                JSON.stringify(r).toLowerCase().includes(search.toLowerCase()),
            )
            .map((r) => {
              const url = base + "/" + r.id,
                cl = r.classification_json && JSON.parse(r.classification_json);
              return (
                <article key={r.id}>
                  <h3>
                    #{r.id} ·{" "}
                    {r.name ||
                      r.job_type ||
                      r.frequency ||
                      r.event_code ||
                      r.purpose ||
                      r.review_status}{" "}
                    {r.status}
                  </h3>
                  {r.error_message ||
                    r.last_error ||
                    r.message ||
                    r.reuse_permission}
                  {connector && (
                    <>
                      <p>
                        {r.connector_type} · Last sync{" "}
                        {r.last_sync_at || "Never"}
                      </p>
                      {r.connector_type !== "local" && (
                        <>
                          {["test", "discover", "sync"].map((a) => (
                            <button key={a} onClick={() => act(url + "/" + a)}>
                              {a}
                            </button>
                          ))}
                        </>
                      )}
                    </>
                  )}
                  {(connector || rules || schedule) && (
                    <>
                      <button onClick={() => start(r)}>Edit</button>
                      <button onClick={() => act(url, {}, "DELETE")}>
                        Disable
                      </button>
                    </>
                  )}
                  {base === "datasets" && (
                    <a href={"/data/datasets/" + r.id}>Preview and map</a>
                  )}
                  {page === "staging" && (
                    <>
                      <p>
                        {r.validation_status} · {r.duplicate_status} ·{" "}
                        {cl?.review
                          ? "Needs review"
                          : "Manual approval required"}
                      </p>
                      <pre>{pretty(JSON.parse(r.normalized_data_json))}</pre>
                      {cl && (
                        <>
                          <pre>{pretty(cl.scores)}</pre>
                          <p>
                            Rule weights and cosine scores are not
                            probabilities.
                          </p>
                          <div className="fields">
                            {Object.entries(cl.ids).map(([k, v]) => (
                              <label key={k}>
                                {k}
                                <select
                                  multiple
                                  defaultValue={(v as number[]).map(String)}
                                  onChange={(e) =>
                                    set(r.id, {
                                      ...cl.ids,
                                      ...form[r.id],
                                      [k]: Array.from(
                                        e.target.selectedOptions,
                                        (x) => +x.value,
                                      ),
                                    })
                                  }
                                >
                                  {taxonomy[k.slice(0, -4)]?.map((x: R) => (
                                    <option key={x.id} value={x.id}>
                                      {x.name}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            ))}
                          </div>
                          {r.review_status !== "imported" &&
                            can("data-staging.review") && (
                              <>
                                {cl.previous && (
                                  <a
                                    href={"/contents/" + cl.previous.content_id}
                                  >
                                    Compare previous draft
                                  </a>
                                )}
                                <button
                                  disabled={
                                    r.validation_status !== "valid" ||
                                    r.duplicate_status === "exact" ||
                                    (r.duplicate_status === "update" &&
                                      !can("contents.edit"))
                                  }
                                  onClick={() =>
                                    run(async () => {
                                      const revise =
                                        r.duplicate_status === "update";
                                      if (
                                        revise &&
                                        !confirm(
                                          "Approve a new revision of this unchanged private draft?",
                                        )
                                      )
                                        return;
                                      if (form[r.id])
                                        await api(url, "PATCH", form[r.id]);
                                      await api(url + "/approve", "POST", {
                                        revise,
                                      });
                                    })
                                  }
                                >
                                  {r.duplicate_status === "update"
                                    ? "Approve draft revision"
                                    : "Approve classification"}
                                </button>
                                <button onClick={() => act(url + "/reject")}>
                                  Reject
                                </button>
                              </>
                            )}
                        </>
                      )}
                      <a href={"/data/datasets/" + r.dataset_id}>
                        Return to dataset
                      </a>
                    </>
                  )}
                  {schedule && (
                    <p>
                      Next {r.next_run_at || "Manual"} ? Last{" "}
                      {r.last_run_at || "Never"} ? {r.last_result}{" "}
                      {r.last_error}
                    </p>
                  )}
                  {job && (
                    <>
                      <p>
                        {r.started_at && r.completed_at
                          ? "Elapsed " +
                            Math.max(
                              0,
                              (Date.parse(r.completed_at) -
                                Date.parse(r.started_at)) /
                                1000,
                            ) +
                            " seconds"
                          : ""}
                      </p>
                      <progress
                        max={r.total_records || 1}
                        value={r.processed_records}
                      />
                      <p>
                        {r.processed_records} / {r.total_records} ·{" "}
                        {r.valid_records} valid · {r.invalid_records} invalid ·{" "}
                        {r.duplicate_records} duplicates · {r.imported_records}{" "}
                        imported · {r.skipped_records} skipped ·{" "}
                        {r.failed_records} failed
                      </p>
                      <a href={"/data/import-history/" + r.id}>Results</a>
                      {r.dataset_id && (
                        <>
                          <a href={"/data/datasets/" + r.dataset_id}>Dataset</a>
                          <a href={"/data/staging?dataset_id=" + r.dataset_id}>
                            Review
                          </a>
                        </>
                      )}
                      {(["pending", "running"].includes(r.status)
                        ? ["pause", "cancel"]
                        : r.status === "paused"
                          ? ["resume", "cancel"]
                          : ["failed", "cancelled"].includes(r.status)
                            ? ["retry"]
                            : []
                      ).map((a) => (
                        <button key={a} onClick={() => act(url + "/" + a)}>
                          {a}
                        </button>
                      ))}
                      <button
                        onClick={() =>
                          run(async () =>
                            download(
                              "errors.json",
                              pretty(await api(url + "/error-report")),
                            ),
                          )
                        }
                      >
                        Error report
                      </button>
                    </>
                  )}
                  <details>
                    <summary>Details</summary>
                    <pre>{pretty(r)}</pre>
                  </details>
                </article>
              );
            })}
          {!id && (
            <div>
              <button disabled={num === 1} onClick={() => turn(num - 1)}>
                Previous
              </button>
              {num}
              <button disabled={rows.length < 50} onClick={() => turn(num + 1)}>
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
