"use client";
import { useState, useEffect, useRef, FormEvent } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import Image from "@tiptap/extension-image";
import { api } from "../lib/api";
import { LoadingState, Modal, AccessDenied } from "./Portal";
type Row = Record<string, any>;
type Props = { can: (key: string) => boolean; path: string[] };
const mediaURL = (id: number) =>
  process.env.NEXT_PUBLIC_API_URL + "/admin/media/" + id + "/file";
const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const local = (d: string) =>
  d
    ? new Date(d).toLocaleString(undefined, {
        timeZone: process.env.NEXT_PUBLIC_TIMEZONE || "Asia/Kolkata",
      })
    : "—";
const presets: Record<string, string> = {
  articles: "type=article",
  news: "type=news",
  videos: "type=video",
  drafts: "status=draft",
  review: "status=pending_review",
  published: "status=published",
  featured: "featured=1",
  scheduled: "status=scheduled",
  archived: "status=archived",
};
export const cmsTitles: Record<string, string> = {
  contents: "All Content",
  media: "Media Library",
  "content-sources": "Content Sources",
  "contents/create": "Create Content",
  ...Object.fromEntries(
    Object.keys(presets).map((k) => [
      "contents/" + k,
      k === "review" ? "Pending Review" : k[0].toUpperCase() + k.slice(1),
    ]),
  ),
};
function useData(url: string, tick = 0) {
  const [data, D] = useState<any>(),
    [error, E] = useState("");
  useEffect(() => {
    let live = true;
    D(undefined);
    E("");
    if (url)
      api(url)
        .then((d) => {
          if (live) D(d);
        })
        .catch((e) => {
          if (live) E(e.message);
        });
    return () => {
      live = false;
    };
  }, [url, tick]);
  return { data, error };
}
function Pages({ data, set }: { data: Row; set: (n: number) => void }) {
  return (
    <footer>
      <button
        type="button"
        disabled={data.page <= 1}
        onClick={() => set(data.page - 1)}
      >
        Previous
      </button>
      {data.total} results · Page {data.page}
      <button
        type="button"
        disabled={data.page * data.size >= data.total}
        onClick={() => set(data.page + 1)}
      >
        Next
      </button>
    </footer>
  );
}
function Picker({
  select,
  close,
  images,
}: {
  select: (id: number) => void;
  close: () => void;
  images: boolean;
}) {
  const [q, Q] = useState(""),
    [page, P] = useState(1);
  const { data, error } = useData(
    "media?size=12&page=" +
      page +
      "&q=" +
      encodeURIComponent(q) +
      (images ? "&file_type=image" : ""),
  );
  return (
    <Modal close={close}>
      <h2>Choose media</h2>
      <input
        placeholder="Search files"
        aria-label="Search files"
        value={q}
        onChange={(e) => {
          Q(e.target.value);
          P(1);
        }}
      />
      {error ||
        (data && (
          <>
            <div className="filegrid">
              {data.items.map((m: Row) => (
                <button
                  type="button"
                  key={m.id}
                  onClick={() => {
                    select(m.id);
                    close();
                  }}
                >
                  {m.file_type === "image" && (
                    <img src={mediaURL(m.id)} alt={m.alt_text || ""} />
                  )}
                  {m.original_filename}
                </button>
              ))}
            </div>
            <Pages data={data} set={P} />
          </>
        ))}
      <button type="button" onClick={close}>
        Close
      </button>
    </Modal>
  );
}
function Rich({
  value,
  change,
  media,
}: {
  value: string;
  change: (v: string) => void;
  media: boolean;
}) {
  const [picker, P] = useState(false),
    [full, F] = useState(false);
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ link: { openOnClick: false } }),
      TableKit,
      Image.configure({ inline: true }),
    ],
    content: value,
    onUpdate: ({ editor }) => change(editor.getHTML()),
  });
  if (!editor) return <LoadingState />;
  const chain = () => editor.chain().focus();
  const tools: Record<string, () => unknown> = {
    H2: () => chain().toggleHeading({ level: 2 }).run(),
    H3: () => chain().toggleHeading({ level: 3 }).run(),
    Bold: () => chain().toggleBold().run(),
    Italic: () => chain().toggleItalic().run(),
    Underline: () => chain().toggleUnderline().run(),
    Bullets: () => chain().toggleBulletList().run(),
    Numbered: () => chain().toggleOrderedList().run(),
    Quote: () => chain().toggleBlockquote().run(),
    Code: () => chain().toggleCodeBlock().run(),
    Table: () => chain().insertTable({ rows: 3, cols: 3 }).run(),
    "Add row": () => chain().addRowAfter().run(),
    "Add column": () => chain().addColumnAfter().run(),
    "Remove table": () => chain().deleteTable().run(),
    Link: () => {
      const href = prompt("HTTP or HTTPS URL. Leave blank to unlink.");
      if (href === "") chain().unsetLink().run();
      else if (href && /^https?:\/\//i.test(href))
        chain().setLink({ href }).run();
    },
    Undo: () => chain().undo().run(),
    Redo: () => chain().redo().run(),
  };
  return (
    <div className={full ? "rich expand" : "rich"}>
      <div className="tools">
        {Object.entries(tools).map(([name, fn]) => (
          <button key={name} type="button" onClick={() => fn()}>
            {name}
          </button>
        ))}
        {media && (
          <button type="button" onClick={() => P(true)}>
            Image
          </button>
        )}
        <button type="button" onClick={() => F(!full)}>
          {full ? "Exit full screen" : "Full screen"}
        </button>
      </div>
      <EditorContent editor={editor} />
      {picker && (
        <Picker
          images
          close={() => P(false)}
          select={(id) =>
            chain()
              .setImage({ src: mediaURL(id) })
              .run()
          }
        />
      )}
    </div>
  );
}
function Multi({
  name,
  options,
  values,
  weights,
  update,
}: {
  name: string;
  options: Row[];
  values: number[];
  weights?: Row;
  update: (ids: number[], w?: Row) => void;
}) {
  const [q, Q] = useState("");
  return (
    <section>
      <h3>
        {name} · {values.length}
      </h3>
      <input
        type="search"
        aria-label={"Search " + name}
        placeholder={"Search " + name}
        value={q}
        onChange={(e) => Q(e.target.value)}
      />
      <div className="choices">
        {options
          .filter((o) => o.name.toLowerCase().includes(q.toLowerCase()))
          .map((o) => (
            <div key={o.id}>
              <label>
                <input
                  type="checkbox"
                  checked={values.includes(o.id)}
                  onChange={(e) =>
                    update(
                      e.target.checked
                        ? [...values, o.id]
                        : values.filter((k) => k !== o.id),
                      weights,
                    )
                  }
                />
                {o.name}
              </label>
              {weights && values.includes(o.id) && (
                <input
                  aria-label={"Weight " + o.name}
                  type="number"
                  min="0"
                  max="1"
                  step="0.01"
                  value={weights[o.id] ?? 1}
                  onChange={(e) =>
                    update(values, {
                      ...weights,
                      [o.id]: Number(e.target.value),
                    })
                  }
                />
              )}
            </div>
          ))}
      </div>
    </section>
  );
}
function Editor({ row, o, can }: { row: Row; o: Row; can: Props["can"] }) {
  const [r, R] = useState<Row>({
    title: "",
    slug: "",
    content_format: "html",
    source_id: o.content_sources.find((s: Row) => s.slug === "manual")?.id,
    language_id: o.languages[0]?.id,
    content_type_id: o.content_types[0]?.id,
    visibility: "private",
    metadata: {},
    category_ids: [],
    subcategory_ids: [],
    interest_ids: [],
    profession_ids: [],
    tag_ids: [],
    media_ids: [],
    ...row,
    content: row.body_input || "",
  });
  const dirty = useRef(false),
    manual = useRef(!!row.id);
  const [error, E] = useState(""),
    [busy, B] = useState(false),
    [picker, P] = useState(""),
    [saved, S] = useState<number>(row.id);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.current) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
  function set(p: Row) {
    dirty.current = true;
    R((v: Row) => ({ ...v, ...p }));
  }
  function field(key: string, label: string, type = "text", meta = false) {
    const value = (meta ? r.metadata : r)[key] ?? "";
    return (
      <label>
        {label}
        <input
          type={type}
          name={key}
          value={value}
          min={type === "number" ? 1 : undefined}
          onChange={(e) => {
            const v = e.target.value;
            if (key === "slug") manual.current = true;
            set(
              meta
                ? {
                    metadata: {
                      ...r.metadata,
                      [key]: v
                        ? type === "number"
                          ? Number(v)
                          : v
                        : undefined,
                    },
                  }
                : {
                    [key]: v,
                    ...(key === "title" && !manual.current
                      ? { slug: slugify(v) }
                      : {}),
                  },
            );
          }}
        />
      </label>
    );
  }
  function select(key: string, label: string, items: Row[]) {
    return (
      <label>
        {label}
        <select
          value={r[key] || ""}
          onChange={(e) => {
            const v = Number(e.target.value) || null;
            set({
              [key]: v,
              ...(key === "primary_category_id" && v
                ? { category_ids: Array.from(new Set([...r.category_ids, v])) }
                : {}),
              ...(key === "content_type_id" ? { metadata: {} } : {}),
            });
          }}
        >
          <option value="">Choose…</option>
          {items.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
    );
  }
  async function save(action: string) {
    if (busy) return;
    B(true);
    E("");
    try {
      const submit = (confirm_title = false) =>
        api("contents" + (saved ? "/" + saved : ""), saved ? "PATCH" : "POST", {
          ...r,
          confirm_title,
        });
      let result;
      try {
        result = await submit();
      } catch (e: any) {
        if (!e.message.startsWith("Similar title") || !confirm(e.message))
          throw e;
        result = await submit(true);
      }
      S(result.id);
      dirty.current = false;
      if (action && action !== "preview")
        await api("contents/" + result.id + "/" + action, "POST");
      location.assign(
        "/contents/" + result.id + (action === "preview" ? "/preview" : ""),
      );
    } catch (e: any) {
      E(e.message);
      B(false);
    }
  }
  const source = o.content_sources.find((x: Row) => x.id === r.source_id);
  const type = o.content_types.find(
    (x: Row) => x.id === r.content_type_id,
  )?.slug;
  const sub = o.subcategories.filter((x: Row) =>
    r.category_ids.includes(x.category_id),
  );
  const wordCount = r.content
    .replace(/<[^>]+>/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return (
    <div className="studio">
      <div>
        <article>
          <h2>Story</h2>
          {field("title", "Title")}
          {field("slug", "Slug")}
          <div className="pair">
            {select("content_type_id", "Content type", o.content_types)}
            {select("language_id", "Language", o.languages)}
          </div>
          {field("author_name", "Author")}
          <label>
            Format
            <select
              value={r.content_format}
              onChange={(e) => set({ content_format: e.target.value })}
            >
              {[
                "html",
                "text",
                "markdown",
                "video",
                "document",
                "external_link",
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          {r.content_format !== "external_link" && (
            <>
              <label>
                Excerpt
                <textarea
                  value={r.excerpt || ""}
                  onChange={(e) => set({ excerpt: e.target.value })}
                />
              </label>
              {["text", "markdown"].includes(r.content_format) ? (
                <label>
                  Body
                  <textarea
                    rows={16}
                    value={r.content}
                    onChange={(e) => set({ content: e.target.value })}
                  />
                </label>
              ) : (
                <Rich
                  value={r.content}
                  change={(content) => set({ content })}
                  media={can("media.view")}
                />
              )}
              <p>
                {wordCount} words · About {Math.ceil(wordCount / 200)} min
              </p>
              {(type === "video" || r.content_format === "video") && (
                <>
                  {field("provider", "Video provider", "text", true)}
                  {field("video_url", "Video URL", "url", true)}
                </>
              )}
              {type === "tutorial" && (
                <>
                  <label>
                    Difficulty
                    <select
                      value={r.metadata.difficulty || ""}
                      onChange={(e) =>
                        set({
                          metadata: {
                            ...r.metadata,
                            difficulty: e.target.value,
                          },
                        })
                      }
                    >
                      <option value="">Choose…</option>
                      {["beginner", "intermediate", "advanced"].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                  {field("prerequisites", "Prerequisites", "text", true)}
                </>
              )}
              {(type === "video" ||
                type === "tutorial" ||
                r.content_format === "video") &&
                field("duration", "Duration in minutes", "number", true)}
              {["news", "research-report"].includes(type) &&
                field(
                  "publication_date",
                  "Source publication date",
                  "date",
                  true,
                )}
              {type === "research-report" && (
                <>
                  {field(
                    "organization",
                    "Publishing organization",
                    "text",
                    true,
                  )}
                  {field("period", "Reporting period", "text", true)}
                </>
              )}
            </>
          )}
        </article>
        <article>
          <h2>Classification</h2>
          {select("primary_category_id", "Primary category", o.categories)}
          <div className="pair">
            {Object.entries({
              category: "categories",
              subcategory: "subcategories",
              interest: "interests",
              profession: "professions",
              tag: "tags",
            }).map(([key, n]) => (
              <Multi
                key={key}
                name={n}
                options={key === "subcategory" ? sub : o[n]}
                values={r[key + "_ids"]}
                weights={
                  ["interest", "profession"].includes(key)
                    ? r[key + "_weights"] || {}
                    : undefined
                }
                update={(values, weights) =>
                  set({
                    [key + "_ids"]: values,
                    [key + "_weights"]: weights,
                    ...(key === "category"
                      ? {
                          primary_category_id: values.includes(
                            r.primary_category_id,
                          )
                            ? r.primary_category_id
                            : null,
                          subcategory_ids: r.subcategory_ids.filter(
                            (v: number) =>
                              o.subcategories.some(
                                (s: Row) =>
                                  s.id === v && values.includes(s.category_id),
                              ),
                          ),
                        }
                      : {}),
                  })
                }
              />
            ))}
          </div>
        </article>
        <article>
          <h2>Search preview</h2>
          {field("meta_title", "SEO title")}
          {field("meta_description", "Meta description")}
          {field("canonical_url", "Canonical URL", "url")}
          <strong>{r.meta_title || r.title}</strong>
          <p>{r.canonical_url || "/contents/" + r.slug}</p>
          {r.meta_description || r.excerpt}
        </article>
      </div>
      <div>
        <article>
          <h2>Publishing</h2>
          <label>
            Visibility
            <select
              value={r.visibility}
              onChange={(e) => set({ visibility: e.target.value })}
            >
              <option value="private">Private</option>
              <option value="public">Public</option>
            </select>
          </label>
          {["is_featured", "is_editor_pick"].map((k) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={!!r[k]}
                onChange={(e) => set({ [k]: Number(e.target.checked) })}
              />
              {k === "is_featured" ? "Featured" : "Editor’s pick"}
            </label>
          ))}
          <div className="tools">
            <button
              disabled={busy}
              className="primary"
              onClick={() => save("")}
            >
              Save draft
            </button>
            <button disabled={busy} onClick={() => save("preview")}>
              Save & preview
            </button>
            {can("contents.edit") && (
              <button disabled={busy} onClick={() => save("submit-review")}>
                Submit for review
              </button>
            )}
            {can("contents.publish") && row.status !== "rejected" && (
              <button
                disabled={busy}
                onClick={() => confirm("Publish now?") && save("publish")}
              >
                Publish
              </button>
            )}
          </div>
          <p>Scheduling is available after approval.</p>
          {error && (
            <p role="alert">
              {saved ? "Draft #" + saved + " · " : ""}
              {error}
            </p>
          )}
        </article>
        <article>
          <h2>Source & rights</h2>
          {select("source_id", "Source", o.content_sources)}
          <p>
            {source?.source_type} · {source?.reuse_permission}
          </p>
          <p>{source?.attribution_text}</p>
          {field("external_id", "External ID")}
          {field("source_url", "Original URL", "url")}
        </article>
        <article>
          <h2>Media</h2>
          {r.thumbnail_media_id && (
            <div>
              <img alt="Thumbnail" src={mediaURL(r.thumbnail_media_id)} />
              <button onClick={() => set({ thumbnail_media_id: null })}>
                Remove thumbnail
              </button>
            </div>
          )}
          {can("media.view") && (
            <div className="tools">
              <button onClick={() => P("thumbnail")}>Choose thumbnail</button>
              <button onClick={() => P("attachment")}>Attach file</button>
            </div>
          )}
          {r.media_ids.map((n: number) => (
            <p key={n}>
              File #{n}{" "}
              <button
                onClick={() =>
                  set({ media_ids: r.media_ids.filter((i: number) => i !== n) })
                }
              >
                Remove
              </button>
            </p>
          ))}
          {picker && (
            <Picker
              images={picker === "thumbnail"}
              close={() => P("")}
              select={(v) =>
                set(
                  picker === "thumbnail"
                    ? { thumbnail_media_id: v }
                    : { media_ids: [...new Set([...r.media_ids, v])] },
                )
              }
            />
          )}
        </article>
      </div>
    </div>
  );
}
function Listing({ path, can, o }: Props & { o: Row }) {
  const [params, F] = useState<Row>(
      Object.fromEntries(new URLSearchParams(presets[path[1]] || "")),
    ),
    [page, P] = useState(1),
    [ids, I] = useState<number[]>([]),
    [tick, T] = useState(0),
    [error, E] = useState("");
  const { data, error: err } = useData(
    "contents?" + new URLSearchParams({ ...params, page: String(page) }),
    tick,
  );
  function set(key: string, value: string) {
    F({ ...params, [key]: value });
    P(1);
    I([]);
  }
  async function bulk(action: string) {
    if (!confirm(action + " " + ids.length + " items?")) return;
    try {
      await api("contents/bulk-action", "POST", { ids, action });
      I([]);
      T(tick + 1);
      E("");
    } catch (e: any) {
      E(e.message);
    }
  }
  return (
    <article>
      <footer>
        <input
          style={{ maxWidth: 300 }}
          placeholder="Search titles"
          aria-label="Search titles"
          onChange={(e) => set("q", e.target.value)}
        />
        {can("contents.create") && (
          <a className="primary new" href="/contents/create">
            Create Content
          </a>
        )}
      </footer>
      <div className="filters">
        {Object.entries({
          category: "categories",
          subcategory: "subcategories",
          interest: "interests",
          profession: "professions",
          language: "languages",
          content_type: "content_types",
          source: "content_sources",
        }).map(([k, n]) => (
          <select
            aria-label={k}
            key={k}
            onChange={(e) => set(k + "_id", e.target.value)}
          >
            <option value="">All {n.replace("_", " ")}</option>
            {o[n].map((x: Row) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        ))}
        <select
          aria-label="Origin"
          value={params.imported || ""}
          onChange={(e) => set("imported", e.target.value)}
        >
          <option value="">All origins</option>
          <option value="1">Imported</option>
        </select>
        <select
          aria-label="Status"
          value={params.status || ""}
          onChange={(e) => set("status", e.target.value)}
        >
          <option value="">All statuses</option>
          {[
            "draft",
            "pending_review",
            "approved",
            "rejected",
            "scheduled",
            "published",
            "archived",
          ].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select
          aria-label="Featured filter"
          value={params.featured || ""}
          onChange={(e) => set("featured", e.target.value)}
        >
          <option value="">All features</option>
          <option value="1">Featured</option>
          <option value="0">Standard</option>
        </select>
        <select
          aria-label="Sort by"
          onChange={(e) => set("sort", e.target.value)}
        >
          <option>Newest</option>
          <option value="oldest">Oldest</option>
          <option value="title">Title</option>
          <option value="published">Publication date</option>
        </select>
        {["from", "to"].map((x) => (
          <label key={x}>
            Created {x}
            <input type="date" onChange={(e) => set(x, e.target.value)} />
          </label>
        ))}
      </div>
      {!!ids.length && (
        <footer>
          {ids.length} selected
          {Object.entries({
            "submit-review": "edit",
            approve: "approve",
            publish: "publish",
            archive: "publish",
            restore: "edit",
          }).map(
            ([k, p]) =>
              can("contents." + p) && (
                <button key={k} onClick={() => bulk(k)}>
                  {k}
                </button>
              ),
          )}
        </footer>
      )}
      {(error || err) && <p role="alert">{error || err}</p>}
      {data ? (
        <>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "Title",
                    "Type",
                    "Primary category",
                    "Language",
                    "Source",
                    "Author",
                    "Status",
                    "Published",
                    "Created by",
                    "Actions",
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.items.map((r: Row) => (
                  <tr key={r.id}>
                    <td>
                      <input
                        aria-label={"Select " + r.title}
                        type="checkbox"
                        checked={ids.includes(r.id)}
                        onChange={(e) =>
                          I(
                            e.target.checked
                              ? [...ids, r.id]
                              : ids.filter((id) => id !== r.id),
                          )
                        }
                      />
                      {r.thumbnail_media_id && (
                        <img
                          width="40"
                          src={mediaURL(r.thumbnail_media_id)}
                          alt=""
                        />
                      )}
                      <a href={"/contents/" + r.id}>{r.title}</a>
                    </td>
                    <td>{r.type_name}</td>
                    <td>{r.primary_category}</td>
                    <td>{r.language_code}</td>
                    <td>{r.source}</td>
                    <td>{r.author_name}</td>
                    <td>
                      <span
                        className={r.status === "published" ? "good" : "off"}
                      >
                        {r.status}
                      </span>
                      {r.scheduled_at && <p>{local(r.scheduled_at)}</p>}
                    </td>
                    <td>{local(r.published_at)}</td>
                    <td>{r.creator}</td>
                    <td>
                      <a href={"/contents/" + r.id}>Manage →</a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.total && <p>No content found.</p>}
          <Pages
            data={data}
            set={(n) => {
              P(n);
              I([]);
            }}
          />
        </>
      ) : (
        !err && <LoadingState />
      )}
    </article>
  );
}
function Detail({ path, can, row: r }: Props & { row: Row }) {
  const url = "contents/" + r.id,
    revs = path[2] === "revisions";
  const { data, error } = useData(
    url + (revs ? "/revisions" : "/status-history"),
  );
  const [remark, M] = useState(""),
    [date, D] = useState(""),
    [err, E] = useState(""),
    [busy, B] = useState(false);
  async function act(action: string) {
    if (!confirm("Confirm " + (action || "deletion") + "?")) return;
    B(true);
    try {
      await api(
        url + (action ? "/" + action : ""),
        !action ? "DELETE" : action === "featured" ? "PATCH" : "POST",
        {
          remark,
          is_featured: 1 - r.is_featured,
          scheduled_at: date ? new Date(date).toISOString() : undefined,
        },
      );
      location.assign(action ? "/" + url : "/contents");
    } catch (e: any) {
      E(e.message);
      B(false);
    }
  }
  const editable = ["draft", "rejected"].includes(r.status);
  const actions: Record<string, string[]> = {
    "submit-review": ["edit", "draft", "rejected"],
    approve: ["approve", "pending_review"],
    reject: ["review", "pending_review"],
    publish: ["publish", "approved", "draft", "pending_review"],
    schedule: ["schedule", "approved"],
    "cancel-schedule": ["schedule", "scheduled"],
    archive: ["publish", "draft", "rejected", "approved", "published"],
    restore: ["edit", "archived"],
  };
  return (
    <>
      <article>
        <footer>
          <span className="good">
            {r.status} · {r.visibility}{" "}
            {r.import_job_id && can("data-import-history.view") && (
              <a href={"/data/import-history/" + r.import_job_id}>
                Import #{r.import_job_id}
              </a>
            )}
          </span>
          <div className="tools">
            {editable && can("contents.edit") && (
              <a href={"/" + url + "/edit"}>Edit</a>
            )}
            <a href={"/" + url + "/preview"}>Preview</a>
            <a href={"/" + url + "/revisions"}>Revisions</a>
            <a href={"/" + url}>Details</a>
          </div>
        </footer>
        <h2>{r.title}</h2>
        <p>
          {r.author_name} · {r.type_name} · {r.word_count} words ·{" "}
          {r.reading_time} min
        </p>
        {r.thumbnail_media_id && (
          <img src={mediaURL(r.thumbnail_media_id)} alt="Thumbnail" />
        )}
        <p>{r.excerpt}</p>
        <div
          className="story"
          dangerouslySetInnerHTML={{ __html: r.content }}
        />
        {r.metadata.video_url && (
          <a href={r.metadata.video_url}>Watch on {r.metadata.provider}</a>
        )}
        <p>
          {r.source} · {r.attribution_text}{" "}
          {r.source_url && <a href={r.source_url}>Original source</a>}
        </p>
        {r.media_ids.map((v: number) => (
          <a key={v} href={mediaURL(v)}>
            File #{v}{" "}
          </a>
        ))}
        {(error || err) && <p role="alert">{error || err}</p>}
      </article>
      {revs ? (
        <article>
          <h2>Revision history</h2>
          {data?.map((v: Row, i: number) => {
            const other = data[i + 1]?.snapshot_json || {};
            return (
              <details className="revision" key={v.id}>
                <summary>
                  Version {v.revision_number} · {local(v.created_at)}
                </summary>
                <p>
                  Changed fields ·{" "}
                  {Object.keys(v.snapshot_json)
                    .filter(
                      (k) =>
                        JSON.stringify(other[k]) !==
                        JSON.stringify(v.snapshot_json[k]),
                    )
                    .join(", ")}
                </p>
                <pre>{JSON.stringify(v.snapshot_json, null, 2)}</pre>
                {editable && can("contents.edit") && (
                  <button
                    disabled={busy}
                    onClick={() => act("revisions/" + v.id + "/restore")}
                  >
                    Restore as new draft revision
                  </button>
                )}
              </details>
            );
          })}
        </article>
      ) : (
        path[2] !== "preview" && (
          <>
            <article>
              <h2>Workflow</h2>
              {r.last_failure && <p role="alert">{r.last_failure}</p>}
              {r.scheduled_at && <p>Scheduled for {local(r.scheduled_at)}</p>}
              <label>
                Remark (required for rejection)
                <input value={remark} onChange={(e) => M(e.target.value)} />
              </label>
              {r.status === "approved" && can("contents.schedule") && (
                <label>
                  Publish at (browser local time)
                  <input
                    type="datetime-local"
                    value={date}
                    onChange={(e) => D(e.target.value)}
                  />
                </label>
              )}
              <div className="tools">
                {Object.entries(actions).map(
                  ([action, [p, ...states]]) =>
                    states.includes(r.status) &&
                    can("contents." + p) && (
                      <button
                        key={action}
                        disabled={
                          busy ||
                          (action === "reject" && !remark.trim()) ||
                          (action === "schedule" && !date)
                        }
                        onClick={() => act(action)}
                      >
                        {action.replace("-", " ")}
                      </button>
                    ),
                )}
                {can("contents.publish") && (
                  <button disabled={busy} onClick={() => act("featured")}>
                    {r.is_featured ? "Unfeature" : "Feature"}
                  </button>
                )}
                {can("contents.delete") &&
                  (editable || r.status === "archived") && (
                    <button disabled={busy} onClick={() => act("")}>
                      Delete
                    </button>
                  )}
              </div>
            </article>
            <article>
              <h2>Status history</h2>
              {data?.map((v: Row) => (
                <p key={v.id}>
                  {local(v.created_at)} · {v.previous_status || "New"} →{" "}
                  {v.new_status} {v.remark}
                </p>
              ))}
            </article>
          </>
        )
      )}
    </>
  );
}
function DocumentPreview({ id }: { id: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [error, E] = useState("");
  useEffect(() => {
    let active = true,
      dispose = () => {};
    async function render() {
      const pdf = await import("pdfjs-dist");
      pdf.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/build/pdf.worker.min.mjs",
        import.meta.url,
      ).toString();
      if (!active) return;
      const task = pdf.getDocument({
        url: mediaURL(id),
        withCredentials: true,
        enableXfa: false,
      });
      dispose = () => {
        void task.destroy();
      };
      const doc = await task.promise;
      const page = await doc.getPage(1);
      if (!active || !canvas.current) return;
      const raw = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({
        scale: Math.min(900 / raw.width, 1200 / raw.height),
      });
      canvas.current.width = viewport.width;
      canvas.current.height = viewport.height;
      await page.render({ canvas: canvas.current, viewport }).promise;
    }
    render().catch(() => {
      if (active) E("Preview unavailable. Download the PDF to inspect it.");
    });
    return () => {
      active = false;
      dispose();
    };
  }, [id]);
  return (
    <div>
      {error && <p role="alert">{error}</p>}
      <canvas
        style={{ maxWidth: "100%" }}
        ref={canvas}
        aria-label="First page"
      />
    </div>
  );
}
function Library({ path, can }: Props) {
  const [preview, V] = useState<number>();
  const area = path[0],
    media = area === "media",
    manage = can(area + ".manage");
  const [q, Q] = useState(""),
    [type, F] = useState(""),
    [page, P] = useState(1),
    [tick, T] = useState(0),
    [row, R] = useState<Row>(),
    [error, E] = useState(""),
    [busy, B] = useState(false),
    [notice, N] = useState("");
  const { data, error: err } = useData(
    area +
      "?q=" +
      encodeURIComponent(q) +
      "&file_type=" +
      type +
      "&page=" +
      page,
    tick,
  );
  async function run(fn: () => Promise<any>) {
    B(true);
    E("");
    N("");
    try {
      await fn();
      R(undefined);
      T(tick + 1);
      N("Changes saved");
    } catch (e: any) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body: Row = Object.fromEntries(new FormData(e.currentTarget));
    if (!media) body.status = Number(body.status);
    run(() =>
      api(
        area + (row?.id ? "/" + row.id : ""),
        row?.id ? "PATCH" : "POST",
        body,
      ),
    );
  }
  async function upload(files: File[]) {
    for (const file of files) {
      if (file.size > 5242880) throw Error("File exceeds 5 MiB");
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(Error("File unreadable"));
        reader.readAsDataURL(file);
      });
      await api("media/upload", "POST", { name: file.name, data });
    }
  }
  return (
    <article>
      <footer>
        <input
          aria-label="Search"
          placeholder="Search"
          style={{ maxWidth: 260 }}
          value={q}
          onChange={(e) => {
            Q(e.target.value);
            P(1);
          }}
        />
        {media && (
          <select
            aria-label="File type"
            onChange={(e) => {
              F(e.target.value);
              P(1);
            }}
          >
            <option value="">All files</option>
            <option value="image">Images</option>
            <option value="pdf">PDF</option>
          </select>
        )}
        {manage &&
          (media ? (
            <label>
              Upload files
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                disabled={busy}
                multiple
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  e.target.value = "";
                  run(() => upload(files));
                }}
              />
            </label>
          ) : (
            <button className="primary" onClick={() => R({})}>
              Add source
            </button>
          ))}
      </footer>
      {notice && <p role="status">{notice}</p>}
      {(error || err) && <p role="alert">{error || err}</p>}
      {data ? (
        <>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Type</th>
                  <th>{media ? "Size" : "Usage"}</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((m: Row) => (
                  <tr key={m.id}>
                    <td>
                      {m.file_type === "image" && (
                        <img
                          width="56"
                          alt={m.alt_text || ""}
                          src={mediaURL(m.id)}
                        />
                      )}
                      {m.name || m.original_filename}
                    </td>
                    <td>
                      {media
                        ? m.mime_type
                        : m.source_type +
                          " · " +
                          m.reuse_permission +
                          (m.status ? "" : " · Inactive")}
                    </td>
                    <td>
                      {media
                        ? Math.ceil(m.file_size / 1024) + " KB"
                        : m.content_count + " items"}
                    </td>
                    <td>
                      {media && (
                        <>
                          {m.file_type === "pdf" && (
                            <button onClick={() => V(m.id)}>Preview PDF</button>
                          )}
                          <a
                            href={mediaURL(m.id)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {m.file_type === "pdf" ? "Download PDF" : "Preview"}
                          </a>
                          <button
                            onClick={() =>
                              navigator.clipboard
                                .writeText(mediaURL(m.id))
                                .then(() => N("Admin URL copied"))
                                .catch(() => E("Clipboard unavailable"))
                            }
                          >
                            Copy URL
                          </button>
                        </>
                      )}
                      {manage && (
                        <>
                          <button onClick={() => R(m)}>Edit</button>
                          <button
                            disabled={busy}
                            onClick={() =>
                              confirm("Delete record?") &&
                              run(() => api(area + "/" + m.id, "DELETE"))
                            }
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.total && <p>No records yet.</p>}
          <Pages data={data} set={P} />
        </>
      ) : (
        !err && <LoadingState />
      )}
      {preview && (
        <Modal close={() => V(undefined)}>
          <h2>PDF preview</h2>
          <DocumentPreview id={preview} />
          <button onClick={() => V(undefined)}>Close</button>
        </Modal>
      )}
      {row && (
        <Modal close={() => R(undefined)}>
          <form onSubmit={submit}>
            <h2>{media ? "Media details" : "Content source"}</h2>
            {(media
              ? ["title", "alt_text", "description", "source_url"]
              : [
                  "name",
                  "slug",
                  "website_url",
                  "feed_url",
                  "description",
                  "license_name",
                  "license_url",
                  "attribution_text",
                ]
            ).map((k) => (
              <label key={k}>
                {k.replaceAll("_", " ")}
                <input
                  name={k}
                  defaultValue={row[k] || ""}
                  required={["name", "slug"].includes(k)}
                  type={k.endsWith("_url") ? "url" : "text"}
                />
              </label>
            ))}
            {!media && (
              <>
                <label>
                  Source type
                  <select name="source_type" defaultValue={row.source_type}>
                    {[
                      "manual",
                      "github",
                      "hugging_face",
                      "kaggle",
                      "rss",
                      "api",
                      "website",
                      "official_publication",
                    ].map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Reuse permission
                  <select
                    name="reuse_permission"
                    defaultValue={row.reuse_permission}
                  >
                    {["unknown", "permitted", "restricted", "link_only"].map(
                      (k) => (
                        <option key={k}>{k}</option>
                      ),
                    )}
                  </select>
                </label>
                <label>
                  Status
                  <select name="status" defaultValue={row.status ?? 1}>
                    <option value="1">Active</option>
                    <option value="0">Inactive</option>
                  </select>
                </label>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <footer>
              <button type="button" onClick={() => R(undefined)}>
                Cancel
              </button>
              <button className="primary" disabled={busy}>
                Save
              </button>
            </footer>
          </form>
        </Modal>
      )}
    </article>
  );
}
export function CMS(props: Props) {
  const { path, can } = props,
    content = path[0] === "contents",
    id = Number(path[1]),
    edit = path[1] === "create" || path[2] === "edit";
  const options = useData(content && (!id || edit) ? "contents/options" : ""),
    record = useData(id ? "contents/" + id : "");
  if (!content) return <Library {...props} />;
  if (edit && !can(id ? "contents.edit" : "contents.create"))
    return <AccessDenied />;
  if (options.error || record.error)
    return <article role="alert">{options.error || record.error}</article>;
  if ((id && !record.data) || ((!id || edit) && !options.data))
    return <LoadingState />;
  if (edit)
    return id && !["draft", "rejected"].includes(record.data.status) ? (
      <AccessDenied />
    ) : (
      <Editor row={record.data || {}} o={options.data} can={can} />
    );
  if (id) return <Detail {...props} row={record.data} />;
  return <Listing {...props} o={options.data} />;
}
