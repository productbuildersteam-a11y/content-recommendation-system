"use client";
import { useEffect, useState, FormEvent, useRef } from "react";
import { api } from "../lib/api";
import { Modal, LoadingState } from "./Portal";
type Row = Record<string, any>;
export const masters: Record<string, string> = {
  categories: "Categories",
  subcategories: "Subcategories",
  professions: "Professions",
  interests: "Interests",
  tags: "Tags",
  "content-types": "Content Types",
  languages: "Languages",
  "profession-interests": "Profession Interests",
  "interest-categories": "Interest Categories",
};
const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const imageUrl = (name: string) =>
  process.env.NEXT_PUBLIC_API_URL + "/public/images/" + name;
async function options(area: string, scope = "subcategories") {
  const result: Row[] = [];
  for (let page = 1; ; page++) {
    const data = await api(
      area + "?options=" + scope + "&size=500&page=" + page,
    );
    result.push(...data.items);
    if (result.length >= data.total || !data.items.length) return result;
  }
}
function Editor({
  area,
  row,
  parents,
  close,
  done,
}: {
  area: string;
  row: Row;
  parents: Row[];
  close: () => void;
  done: () => void;
}) {
  const category = area === "categories",
    sub = area === "subcategories",
    language = area === "languages";
  const [slug, S] = useState(row.slug || ""),
    manual = useRef(!!row.id);
  const [image, I] = useState<string | null | undefined>(),
    [error, E] = useState(""),
    [busy, B] = useState(false);
  const preview =
    image === undefined && row.image ? imageUrl(row.image) : image;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    const data: Row = Object.fromEntries(form);
    for (const key of ["sort_order", "category_id", "status"])
      if (key in data) data[key] = Number(data[key]);
    if (category) data.is_featured = Number(form.has("is_featured"));
    if (image !== undefined) data.image = image;
    B(true);
    try {
      await api(
        area + (row.id ? "/" + row.id : ""),
        row.id ? "PATCH" : "POST",
        data,
      );
      done();
    } catch (e: any) {
      E(e.message);
      B(false);
    }
  }
  return (
    <Modal close={close}>
      <form onSubmit={submit}>
        <h2>
          {row.id ? "Edit" : "Add"} · {masters[area]}
        </h2>
        {sub && (
          <label>
            Category
            <select
              required
              name="category_id"
              defaultValue={row.category_id || ""}
            >
              <option value="">Select category</option>
              {parents.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Name
          <input
            name="name"
            required
            maxLength={120}
            defaultValue={row.name}
            onChange={(e) => {
              if (!manual.current) S(slugify(e.target.value));
            }}
          />
        </label>
        {language ? (
          <>
            <label>
              Native name
              <input
                required
                maxLength={120}
                name="native_name"
                defaultValue={row.native_name}
              />
            </label>
            <label>
              Language code
              <input
                name="language_code"
                required
                pattern="[a-zA-Z]{2,8}(-[a-zA-Z0-9]{1,8})*"
                defaultValue={row.language_code}
              />
            </label>
            <label>
              Direction
              <select name="direction" defaultValue={row.direction}>
                <option value="ltr">Left to right</option>
                <option value="rtl">Right to left</option>
              </select>
            </label>
          </>
        ) : (
          <>
            <label>
              Slug
              <input
                name="slug"
                required
                maxLength={150}
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                value={slug}
                onChange={(e) => {
                  manual.current = true;
                  S(e.target.value);
                }}
              />
            </label>
            <label>
              Description
              <textarea
                name="description"
                maxLength={4000}
                defaultValue={row.description || ""}
              />
            </label>
            {area !== "tags" && (
              <div className="pair">
                <label>
                  Icon
                  <select name="icon" defaultValue={row.icon || ""}>
                    {[
                      "",
                      "Boxes",
                      "Book",
                      "Briefcase",
                      "Chart",
                      "Code",
                      "GraduationCap",
                      "Heart",
                      "Tags",
                      "Globe",
                      "Video",
                    ].map((i) => (
                      <option key={i} value={i}>
                        {i || "None"}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Display order
                  <input
                    name="sort_order"
                    type="number"
                    required
                    min="0"
                    max="1000000"
                    defaultValue={row.sort_order ?? 0}
                  />
                </label>
              </div>
            )}
            {category && (
              <div className="pair">
                <label>
                  Color
                  <input
                    type="color"
                    name="color"
                    defaultValue={row.color || "#087674"}
                  />
                </label>
                <label>
                  <input
                    type="checkbox"
                    name="is_featured"
                    defaultChecked={!!row.is_featured}
                  />
                  Featured
                </label>
              </div>
            )}
            {(category || sub) && (
              <>
                <label>
                  Image · JPEG, PNG or WebP up to 2 MiB
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      if (
                        f.size > 2097152 ||
                        !["image/jpeg", "image/png", "image/webp"].includes(
                          f.type,
                        )
                      ) {
                        e.target.value = "";
                        E("Choose a supported image up to 2 MiB");
                        return;
                      }
                      const reader = new FileReader();
                      B(true);
                      reader.onload = () => {
                        I(String(reader.result));
                        E("");
                      };
                      reader.onerror = () => E("Cannot read image");
                      reader.onloadend = () => B(false);
                      reader.readAsDataURL(f);
                    }}
                  />
                </label>
                {preview && (
                  <div>
                    <img width="96" alt="Image preview" src={preview} />
                    <button type="button" onClick={() => I(null)}>
                      Remove image
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )}
        <label>
          Status
          <select name="status" defaultValue={row.status ?? 1}>
            <option value="1">Active</option>
            <option value="0">Inactive</option>
          </select>
        </label>
        {error && <p role="alert">{error}</p>}
        <footer>
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button className="primary" disabled={busy}>
            Save changes
          </button>
        </footer>
      </form>
    </Modal>
  );
}
export function MasterPage({
  area,
  can,
}: {
  area: string;
  can: (action: string) => boolean;
}) {
  const [data, D] = useState<Row>(),
    [edit, R] = useState<Row>(),
    [error, E] = useState(""),
    [message, N] = useState(""),
    [parents, C] = useState<Row[]>([]);
  const [query, Q] = useState(""),
    [status, F] = useState(""),
    [parent, A] = useState(""),
    [page, P] = useState(1),
    [tick, T] = useState(0),
    [selected, U] = useState<number[]>([]),
    [menu, M] = useState<number>();
  const cat = area === "categories",
    sub = area === "subcategories",
    prof = area === "professions";
  const [confirm, K] = useState<Row>(),
    [busy, B] = useState(false);
  useEffect(() => {
    let live = true;
    D(undefined);
    E("");
    U([]);
    M(undefined);
    Promise.all([
      api(
        area +
          "?" +
          new URLSearchParams({
            page: String(page),
            q: query,
            status,
            category_id: parent,
          }),
      ),
      sub ? options("categories") : [],
    ])
      .then(([d, p]) => {
        if (live) {
          D(d);
          C(p);
        }
      })
      .catch((e) => {
        if (live) E(e.message);
      });
    return () => {
      live = false;
    };
  }, [area, page, query, status, parent, tick, sub]);
  function done() {
    N("Changes saved");
    setTimeout(() => N(""), 3000);
    R(undefined);
    T(tick + 1);
  }
  async function apply() {
    if (!confirm || busy) return;
    B(true);
    try {
      await api(
        area + "/" + confirm.url,
        confirm.body ? "PATCH" : "DELETE",
        confirm.body,
      );
      if (!confirm.body && data?.items.length === 1 && page > 1) P(page - 1);
      done();
    } catch (e: any) {
      E(e.message);
    } finally {
      B(false);
      K(undefined);
    }
  }
  return (
    <article>
      {message && <div role="status">{message}</div>}
      <footer>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            P(1);
            Q(String(new FormData(e.currentTarget).get("q")));
          }}
        >
          <input
            placeholder="Search name or code"
            aria-label="Search"
            name="q"
            maxLength={120}
          />
          <button>Search</button>
        </form>
        <select
          aria-label="Status filter"
          value={status}
          onChange={(e) => {
            P(1);
            F(e.target.value);
          }}
        >
          <option value="">All statuses</option>
          <option value="1">Active</option>
          <option value="0">Inactive</option>
        </select>
        {sub && (
          <select
            aria-label="Category filter"
            value={parent}
            onChange={(e) => {
              P(1);
              A(e.target.value);
            }}
          >
            <option value="">All categories</option>
            {parents.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
        {can("create") && (
          <button className="primary" disabled={!data} onClick={() => R({})}>
            Add
          </button>
        )}
      </footer>
      {!!selected.length && (
        <footer>
          {selected.length} selected
          {[1, 0].map((s) => (
            <button
              key={s}
              onClick={() =>
                K({
                  title: s
                    ? "Activate selected categories?"
                    : "Deactivate selected categories?",
                  url: "bulk-status",
                  body: { ids: selected, status: s },
                })
              }
            >
              {s ? "Activate" : "Deactivate"}
            </button>
          ))}
        </footer>
      )}
      {error && <p role="alert">{error}</p>}
      {!data ? (
        !error && <LoadingState />
      ) : (
        <>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  {sub && <th>Category</th>}
                  {cat && <th>Subcategories</th>}
                  {(cat || prof) && <th>Mappings</th>}
                  <th>
                    {area === "languages"
                      ? "Direction"
                      : area === "tags"
                        ? "Description"
                        : "Order"}
                  </th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((r: Row) => (
                  <tr key={r.id}>
                    <td>
                      {cat && can("edit") && (
                        <input
                          type="checkbox"
                          aria-label={"Select " + r.name}
                          checked={selected.includes(r.id)}
                          onChange={(e) =>
                            U(
                              e.target.checked
                                ? [...selected, r.id]
                                : selected.filter((x) => x !== r.id),
                            )
                          }
                        />
                      )}
                      {r.image && (
                        <img width="36" alt="" src={imageUrl(r.image)} />
                      )}
                      {r.name}
                      {r.is_featured === 1 ? " ★" : ""}
                      <p>{r.slug || r.native_name + " · " + r.language_code}</p>
                    </td>
                    {sub && <td>{r.parent}</td>}
                    {cat && <td>{r.children}</td>}
                    {(cat || prof) && <td>{r.usage_count}</td>}
                    <td>
                      {r.sort_order ??
                        r.direction ??
                        r.description?.slice(0, 40)}
                    </td>
                    <td>
                      <span className={r.status ? "good" : "off"}>
                        {r.status ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td>
                      {(can("edit") ||
                        can("delete") ||
                        (prof && can("map"))) && (
                        <button
                          aria-expanded={menu === r.id}
                          onClick={() => M(menu === r.id ? undefined : r.id)}
                        >
                          Actions
                        </button>
                      )}
                      {menu === r.id && (
                        <div>
                          {can("edit") && (
                            <>
                              <button onClick={() => R(r)}>Edit</button>
                              <button
                                onClick={() =>
                                  K({
                                    title: "Change status of " + r.name + "?",
                                    url: r.id + "/status",
                                    body: { status: 1 - r.status },
                                  })
                                }
                              >
                                {r.status ? "Deactivate" : "Activate"}
                              </button>
                            </>
                          )}
                          {can("delete") && (
                            <button
                              onClick={() =>
                                K({
                                  title: "Delete " + r.name + "?",
                                  url: r.id,
                                })
                              }
                            >
                              Delete
                            </button>
                          )}
                          {prof && r.status === 1 && can("map") && (
                            <a
                              href={
                                "/masters/mapping/profession-interests?id=" +
                                r.id
                              }
                            >
                              Map interests
                            </a>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.items.length && <p>No matching records</p>}
          <footer>
            <button disabled={page === 1} onClick={() => P(page - 1)}>
              Previous
            </button>
            Page {page} · {data.total} records
            <button
              disabled={page * 10 >= data.total}
              onClick={() => P(page + 1)}
            >
              Next
            </button>
          </footer>
        </>
      )}
      {edit && (
        <Editor
          area={area}
          row={edit}
          parents={parents}
          done={done}
          close={() => R(undefined)}
        />
      )}
      {confirm && (
        <Modal close={() => K(undefined)}>
          <h2>{confirm.title}</h2>
          <footer>
            <button onClick={() => K(undefined)}>Cancel</button>
            <button className="primary" disabled={busy} onClick={apply}>
              Confirm
            </button>
          </footer>
        </Modal>
      )}
    </article>
  );
}
type Choice = { id: number; status: number; relevance_weight: number | string };
export function Mapping({ area, manage }: { area: string; manage: boolean }) {
  const prof = area === "profession-interests",
    source = prof ? "professions" : "interests";
  const [sources, S] = useState<Row[]>([]),
    [targets, T] = useState<Row[]>([]),
    [selected, U] = useState<Record<number, Choice>>({});
  const [key, K] = useState(""),
    [target, A] = useState(prof ? "interests" : "categories"),
    [query, Q] = useState(""),
    [search, F] = useState("");
  const [busy, B] = useState(false),
    [error, E] = useState(""),
    [message, N] = useState(""),
    [tick, R] = useState(0),
    [loaded, L] = useState("");
  const url = source + "/" + key + "/" + target;
  useEffect(() => {
    options(source, area)
      .then((rows) => {
        S(rows);
        const n = new URLSearchParams(location.search).get("id");
        if (rows.some((r) => String(r.id) === n)) K(n || "");
      })
      .catch((e) => E(e.message));
  }, [area, source]);
  useEffect(() => {
    let live = true;
    L("");
    U({});
    E("");
    N("");
    F("");
    if (key)
      Promise.all([options(target, area), api(url)])
        .then(([rows, assigned]) => {
          if (!live) return;
          T(rows);
          U(
            Object.fromEntries(
              assigned
                .filter((a: Choice) => rows.some((r) => r.id === a.id))
                .map((a: Choice) => [a.id, a]),
            ),
          );
          L(url);
        })
        .catch((e) => {
          if (live) E(e.message);
        });
    return () => {
      live = false;
    };
  }, [area, key, target, tick, url]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || loaded !== url) return;
    const mappings = Object.values(selected);
    if (
      mappings.some(
        (r) =>
          r.relevance_weight === "" ||
          Number(r.relevance_weight) < 0 ||
          Number(r.relevance_weight) > 1,
      )
    ) {
      E("Weights must be between 0 and 1");
      return;
    }
    B(true);
    N("");
    E("");
    try {
      await api(url, "PUT", {
        mappings: mappings.map((r) => ({
          ...r,
          relevance_weight: Number(r.relevance_weight),
        })),
      });
      N("Mappings saved");
    } catch (e: any) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <article>
      <div className="pair">
        <label>
          Find {source}
          <input
            type="search"
            value={query}
            onChange={(e) => Q(e.target.value)}
          />
        </label>
        <label>
          {prof ? "Profession" : "Interest"}
          <select
            value={key}
            disabled={busy}
            onChange={(e) => K(e.target.value)}
          >
            <option value="">Select a source</option>
            {sources
              .filter(
                (s) =>
                  String(s.id) === key ||
                  s.name.toLowerCase().includes(query.toLowerCase()),
              )
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        </label>
      </div>
      {!prof && (
        <label>
          Map to
          <select
            disabled={busy}
            value={target}
            onChange={(e) => A(e.target.value)}
          >
            <option value="categories">Categories</option>
            <option value="subcategories">Subcategories</option>
          </select>
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      {message && <div role="status">{message}</div>}
      {key && loaded !== url && !error && <LoadingState />}
      {key && loaded === url && (
        <form onSubmit={submit}>
          <p>
            Manual relevance from 0 to 1. Uncheck a row to remove it. Inactive
            records retain their mappings.
          </p>
          <label>
            Search {target}
            <input
              type="search"
              value={search}
              onChange={(e) => F(e.target.value)}
            />
          </label>
          <p>{Object.keys(selected).length} selected</p>
          <div className="scroll mapping">
            <table>
              <thead>
                <tr>
                  <th>Selection</th>
                  <th>Weight</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {targets
                  .filter((t) =>
                    t.name.toLowerCase().includes(search.toLowerCase()),
                  )
                  .map((t) => {
                    const row = selected[t.id];
                    return (
                      <tr key={t.id}>
                        <td>
                          <label>
                            <input
                              type="checkbox"
                              disabled={!manage || busy}
                              checked={!!row}
                              onChange={(e) => {
                                const next = { ...selected };
                                if (e.target.checked)
                                  next[t.id] = {
                                    id: t.id,
                                    relevance_weight: 0.5,
                                    status: 1,
                                  };
                                else delete next[t.id];
                                U(next);
                              }}
                            />
                            {t.parent ? t.parent + " / " : ""}
                            {t.name}
                          </label>
                        </td>
                        <td>
                          {row && (
                            <input
                              aria-label={"Weight " + t.name}
                              disabled={!manage || busy}
                              type="number"
                              required
                              min="0"
                              max="1"
                              step="0.0000001"
                              value={row.relevance_weight}
                              onChange={(e) =>
                                U({
                                  ...selected,
                                  [t.id]: {
                                    ...row,
                                    relevance_weight: e.target.value,
                                  },
                                })
                              }
                            />
                          )}
                        </td>
                        <td>
                          {row && (
                            <select
                              aria-label={"Status " + t.name}
                              disabled={!manage || busy}
                              value={row.status}
                              onChange={(e) =>
                                U({
                                  ...selected,
                                  [t.id]: {
                                    ...row,
                                    status: Number(e.target.value),
                                  },
                                })
                              }
                            >
                              <option value="1">Active</option>
                              <option value="0">Inactive</option>
                            </select>
                          )}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
            {!targets.some((t) =>
              t.name.toLowerCase().includes(search.toLowerCase()),
            ) && <p>No matching records</p>}
          </div>
          {manage && (
            <footer>
              <button type="button" disabled={busy} onClick={() => R(tick + 1)}>
                Reset
              </button>
              <button className="primary" disabled={busy}>
                Save mappings
              </button>
            </footer>
          )}
        </form>
      )}
    </article>
  );
}
