"use client";
import {
  useState,
  useEffect,
  useRef,
  createContext,
  useContext,
  FormEvent,
  ReactNode,
} from "react";
import {
  Search,
  House,
  TrendingUp,
  Clock3,
  Compass,
  Bookmark,
  Heart,
  Plus,
  Check,
  ChevronDown,
  ArrowLeft,
  Menu,
  X,
  Settings,
  LogOut,
  Moon,
  Sun,
  Monitor,
  Users,
  FileText,
  ArrowUpRight,
  Play,
  Globe2,
  ChartNoAxesCombined,
  Code2,
  Palette,
  BookOpen,
  BriefcaseBusiness,
  Lightbulb,
  Megaphone,
  Map,
  CalendarDays,
  Hash,
  Layers,
  UserCircle2,
  SlidersHorizontal,
  ArrowRight,
} from "lucide-react";
type Row = Record<string, any>;
const base = process.env.NEXT_PUBLIC_API_URL + "/reader";
export async function api(path: string, method = "GET", body?: Row) {
  const r = await fetch(base + path, {
    method,
    credentials: "include",
    cache: "no-store",
    headers: { "Content-Type": "application/json", "X-Reader-Request": "1" },
    body: JSON.stringify(body),
  });
  const result = await r.json();
  if (!r.ok) throw new Error(result.error || "Could not load this page");
  return result.data;
}
const nav = [
  ["for-you", "For You", House],
  ["popular", "Popular", TrendingUp],
  ["latest", "Latest", Clock3],
  ["explore", "Explore", Compass],
  ["following", "Following", Users],
  ["saved", "Saved", Bookmark],
] as const;
const symbols = [
  Layers,
  ChartNoAxesCombined,
  Megaphone,
  Globe2,
  Lightbulb,
  Code2,
  BriefcaseBusiness,
  CalendarDays,
  House,
  Palette,
  Bookmark,
  BookOpen,
  BriefcaseBusiness,
  Map,
];
const colors = [
  "#29877d",
  "#157565",
  "#c55543",
  "#946b22",
  "#7256b1",
  "#216bb1",
  "#996430",
  "#b45076",
];
function Badge({ id }: { id: number }) {
  const Icon = symbols[id] || Hash;
  return (
    <span className="badge" style={{ color: colors[id % colors.length] }}>
      <Icon size={17} />
    </span>
  );
}
const State = createContext<any>(null);
function useApp() {
  return useContext(State);
}
function Link({
  to,
  children,
  className = "",
  ...rest
}: {
  to: string;
  children: ReactNode;
  className?: string;
  [x: string]: any;
}) {
  const { go } = useApp();
  return (
    <a
      href={to}
      className={className}
      {...rest}
      onClick={(e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        go(to);
      }}
    >
      {children}
    </a>
  );
}
function Brand() {
  return (
    <Link to="/for-you" className="brand" aria-label="Fieldnote home">
      <svg width="32" height="34" viewBox="0 0 32 34" aria-hidden="true">
        <path
          fill="currentColor"
          d="M3 6Q3 2 7 2H21L29 10V27Q29 31 25 31H7Q3 31 3 27Z"
        />
        <path fill="#8dd7ad" d="M20 2v9h9Z" />
        <path
          stroke="var(--surface)"
          strokeWidth="2.3"
          strokeLinecap="round"
          d="M10 12v12m0-11h6m-6 5h10"
        />
      </svg>
      Fieldnote
    </Link>
  );
}
function Follow({ item, topic = false }: { item: Row; topic?: boolean }) {
  const { user, refresh, run, go, busy } = useApp(),
    key = topic ? "topics" : "follows",
    active = user?.[key].includes(item.id);
  return (
    <button
      className={"follow " + (active ? "selected" : "")}
      aria-label={(active ? "Unfollow " : "Follow ") + item.name}
      aria-pressed={!!active}
      disabled={busy}
      onClick={() =>
        user
          ? run(async () => {
              await api(
                "/" + (topic ? "topic_follows" : "follows") + "/" + item.id,
                active ? "DELETE" : "PUT",
              );
              await refresh();
            })
          : go("/login")
      }
    >
      {active ? <Check /> : <Plus />}
      {active ? "Following" : "Follow"}
    </button>
  );
}
function ShellNav({ bottom = false }: { bottom?: boolean }) {
  const { page, tax, part } = useApp();
  return (
    <nav
      aria-label={bottom ? "Mobile navigation" : "Discovery"}
      className={bottom ? "bottom" : "side"}
    >
      {nav
        .filter(([k]) => !bottom || !["popular", "latest"].includes(k))
        .map(([k, label, Icon]) => (
          <Link
            key={k}
            to={"/" + k}
            aria-current={page === k ? "page" : undefined}
          >
            <Icon />
            {label}
          </Link>
        ))}
      {!bottom && (
        <>
          <h3>Categories</h3>
          {tax.categories.map((x: Row) => (
            <Link
              aria-current={
                page === "category" && +part === x.id ? "page" : undefined
              }
              key={x.id}
              to={"/category/" + x.id}
            >
              <Badge id={x.id} />
              {x.name}
            </Link>
          ))}
        </>
      )}
    </nav>
  );
}
function Header() {
  const { user, go, run, refresh, theme, changeTheme, query, page } = useApp();
  const [menu, open] = useState(false),
    drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    open(false);
    drawer.current?.close();
  }, [page, query]);
  return (
    <>
      <header className="top">
        <div className="topinner">
          <div className="brandgroup">
            <button
              className="hamburger icon"
              aria-label="Navigation"
              onClick={() => drawer.current?.showModal()}
            >
              <Menu />
            </button>
            <Brand />
          </div>
          <form
            role="search"
            className="search"
            key={query}
            onSubmit={(e) => {
              e.preventDefault();
              const v = String(new FormData(e.currentTarget).get("q")).trim();
              if (v) go("/search?q=" + encodeURIComponent(v));
            }}
          >
            <Search />
            <input
              aria-label="Search Fieldnote"
              name="q"
              placeholder="Search posts, sources and topics"
              defaultValue={query}
              type="search"
              required
              maxLength={120}
            />
          </form>
          <div className="account">
            <button
              className="icon"
              aria-label="Toggle theme"
              onClick={() =>
                changeTheme(
                  document.documentElement.dataset.theme === "dark"
                    ? "light"
                    : "dark",
                )
              }
            >
              {theme === "dark" ? <Sun /> : <Moon />}
            </button>
            {user ? (
              <>
                <button
                  className="identity"
                  aria-expanded={menu}
                  aria-label="Account menu"
                  onClick={() => open(!menu)}
                >
                  <span className="avatar">
                    {user.name
                      .split(" ")
                      .map((v: string) => v[0])
                      .slice(0, 2)
                      .join("")
                      .toUpperCase()}
                  </span>
                  <ChevronDown />
                </button>
                {menu && (
                  <>
                    <button
                      className="scrim"
                      aria-label="Close account menu"
                      onClick={() => open(false)}
                    />
                    <div
                      className="popover"
                      onKeyDown={(e) => {
                        if (e.key === "Escape") open(false);
                      }}
                    >
                      <b>{user.name}</b>
                      <small>{user.email}</small>
                      <Link to="/profile">
                        <UserCircle2 />
                        Profile
                      </Link>
                      <Link to="/settings">
                        <Settings />
                        Account settings
                      </Link>
                      <Link to="/onboarding">
                        <SlidersHorizontal />
                        Preferences
                      </Link>
                      <button
                        onClick={() =>
                          run(async () => {
                            await api("/logout", "POST", {});
                            await refresh();
                            go("/latest");
                            open(false);
                          })
                        }
                      >
                        <LogOut />
                        Sign out
                      </button>
                    </div>
                  </>
                )}
              </>
            ) : (
              <Link className="primary" to="/login">
                Sign in
              </Link>
            )}
          </div>
        </div>
      </header>
      <dialog
        className="drawer"
        ref={drawer}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a")) drawer.current?.close();
        }}
      >
        <button
          className="icon"
          aria-label="Close navigation"
          onClick={() => drawer.current?.close()}
        >
          <X />
        </button>
        <ShellNav />
      </dialog>
    </>
  );
}
function Rail() {
  const { user, tax } = useApp();
  const followed = tax.categories.filter((c: Row) =>
      user?.follows.includes(c.id),
    ),
    more = tax.categories
      .filter((c: Row) => !user?.follows.includes(c.id))
      .slice(0, 4);
  return (
    <aside className="rail">
      {user && (
        <section className="panel">
          <div className="row">
            <h2>Your feed</h2>
            <SlidersHorizontal />
          </div>
          <p>
            {user.personalized
              ? "Shaped by your interests, profession and follows."
              : "You’re seeing recent posts across all categories."}
          </p>
          <div className="wrap">
            {tax.interests
              .filter((x: Row) => user.interests.includes(x.id))
              .slice(0, 4)
              .map((x: Row) => (
                <span key={x.id} className="chip">
                  {x.name}
                </span>
              ))}
          </div>
          <Link className="accent" to="/onboarding">
            Edit preferences <ArrowRight />
          </Link>
        </section>
      )}
      {!!more.length && (
        <section className="panel">
          <h2>Discover categories</h2>
          {more.map((c: Row) => (
            <div className="suggest" key={c.id}>
              <Link to={"/category/" + c.id}>
                <Badge id={c.id} />
                {c.name}
              </Link>
              <Follow item={c} />
            </div>
          ))}
          <Link to="/explore" className="accent">
            Explore all <ArrowRight />
          </Link>
        </section>
      )}
      {!!followed.length && (
        <section className="panel">
          <h2>Following</h2>
          {followed.map((x: Row) => (
            <Link key={x.id} className="suggest" to={"/category/" + x.id}>
              <Badge id={x.id} />
              {x.name}
            </Link>
          ))}
        </section>
      )}
    </aside>
  );
}
function Account() {
  const { user, page, run, go, refresh, busy, theme, changeTheme, tax } =
    useApp();
  const register = page === "register",
    signup = register || !user;
  const [step, setStep] = useState(0),
    [profession, choose] = useState(user?.profession_id || 0),
    [interests, pick] = useState<number[]>(user?.interests || []),
    [personal, opt] = useState(!!user?.personalized),
    [notice, success] = useState("");
  const suggested = tax.suggestions
    .filter((r: Row) => r.profession_id === profession)
    .map((r: Row) => r.interest_id);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget,
      v: Row = {};
    new FormData(form).forEach((val, k) => {
      v[k] = val;
    });
    run(async () => {
      if (signup) {
        const r = await api(register ? "/register" : "/login", "POST", v);
        await refresh();
        go(r.onboarded ? "/for-you" : "/onboarding");
      } else if (page === "onboarding") {
        if (step < 2) {
          setStep(step + 1);
          return;
        }
        await api("/preferences", "PUT", {
          profession_id: profession || null,
          interest_ids: interests,
          personalized: personal,
        });
        await refresh();
        go("/for-you");
      } else if (v.current) {
        await api("/password", "POST", v);
        form.reset();
        success("Password changed. Other sessions have been signed out.");
      } else {
        await api("/profile", "PATCH", { ...v, theme });
        await refresh();
        success("Profile saved.");
      }
    });
  };
  const pass = (label: string, key = "password", existing = false) => (
    <label>
      {label}
      <input
        type="password"
        name={key}
        required
        minLength={12}
        autoComplete={existing ? "current-password" : "new-password"}
        placeholder="At least 12 characters"
      />
    </label>
  );
  if (page === "profile" && user)
    return (
      <section className="panel form">
        <span className="avatar">{user.name[0]}</span>
        <h1>{user.name}</h1>
        <p>{user.bio}</p>
        <p>
          {tax.professions.find((p: Row) => p.id === user.profession_id)?.name}
        </p>
        <Link className="primary" to="/settings">
          Edit profile
        </Link>
        <Link to="/saved">Saved posts</Link>
      </section>
    );
  return (
    <section className="panel form">
      {signup ? (
        <form onSubmit={submit}>
          <Brand />
          <h1>{register ? "Create your account" : "Welcome back"}</h1>
          <p>
            {register
              ? "Choose your interests and build your own reading list."
              : "Sign in to follow topics and save your reading."}
          </p>
          {register && (
            <label>
              Name
              <input
                required
                name="name"
                minLength={2}
                maxLength={90}
                autoComplete="name"
              />
            </label>
          )}
          <label>
            Email
            <input type="email" required name="email" autoComplete="email" />
          </label>
          {pass("Password", "password", !register)}
          <button disabled={busy} className="primary">
            {register ? "Create account" : "Sign in"}
          </button>
          <Link className="accent" to={register ? "/login" : "/register"}>
            {register ? "Already registered? Sign in" : "Create an account"}
          </Link>
        </form>
      ) : page === "onboarding" ? (
        <form onSubmit={submit}>
          <small>Step {step + 1} of 3</small>
          <progress max={3} value={step + 1} />
          <h1>
            {["What do you do?", "What interests you?", "Make it yours"][step]}
          </h1>
          {step === 0 ? (
            <label>
              Profession
              <select
                value={profession}
                onChange={(e) => choose(+e.target.value)}
              >
                <option value={0}>Prefer not to say</option>
                {tax.professions.map((r: Row) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
          ) : step === 1 ? (
            <>
              <p>
                Choose any topics you want to read about. Suggested interests
                appear first.
              </p>
              <div className="wrap">
                {[...tax.interests]
                  .sort(
                    (a, b) =>
                      Number(suggested.includes(b.id)) -
                      Number(suggested.includes(a.id)),
                  )
                  .map((x) => (
                    <button
                      type="button"
                      key={x.id}
                      aria-pressed={interests.includes(x.id)}
                      className="pill"
                      onClick={() =>
                        pick(
                          interests.includes(x.id)
                            ? interests.filter((i) => i !== x.id)
                            : [...interests, x.id],
                        )
                      }
                    >
                      {x.name}
                    </button>
                  ))}
              </div>
            </>
          ) : (
            <>
              <p>
                {interests.length} interests selected. You can change these at
                any time.
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={personal}
                  onChange={(e) => opt(e.target.checked)}
                />
                Personalize For You using my selections and follows
              </label>
              <p>
                Leave this off for a chronological feed. No browsing history is
                needed.
              </p>
            </>
          )}
          <div className="row">
            {step > 0 && (
              <button type="button" onClick={() => setStep(step - 1)}>
                Back
              </button>
            )}
            <button className="primary" disabled={busy}>
              {step === 2 ? "Save preferences" : "Continue"}
            </button>
          </div>
        </form>
      ) : (
        <>
          <h1>Account settings</h1>
          <form onSubmit={submit}>
            <label>
              Name
              <input
                name="name"
                required
                minLength={2}
                maxLength={90}
                defaultValue={user.name}
              />
            </label>
            <label>
              Bio
              <textarea name="bio" maxLength={400} defaultValue={user.bio} />
            </label>
            <div className="wrap">
              {["system", "light", "dark"].map((x, i) => {
                const Icon = [Monitor, Sun, Moon][i];
                return (
                  <button
                    type="button"
                    className="pill"
                    aria-pressed={theme === x}
                    key={x}
                    onClick={() => changeTheme(x)}
                  >
                    <Icon />
                    {x}
                  </button>
                );
              })}
            </div>
            <button className="primary" disabled={busy}>
              Save profile
            </button>
          </form>
          <Link className="accent" to="/onboarding">
            Profession, interests and privacy
          </Link>
          <form onSubmit={submit}>
            <h2>Change password</h2>
            {pass("Current password", "current", true)}
            {pass("New password")}
            <button className="pill" disabled={busy}>
              Change password
            </button>
          </form>
          <p role="status">{notice}</p>
        </>
      )}
    </section>
  );
}
function Card({
  r,
  detail = false,
  change,
}: {
  r: Row;
  detail?: boolean;
  change: (r: Row) => void;
}) {
  const { user, run, busy, go } = useApp();
  const cat = r.categories[0],
    topic = r.topics[0],
    to = "/post/" + r.slug,
    video = r.metadata.video_url,
    doc = r.files.find((f: Row) => f.file_type === "pdf");
  const toggle = (like: boolean) => {
    if (!user) return go("/login");
    const on = like ? r.liked : r.saved;
    run(async () => {
      await api(
        "/" + (like ? "likes" : "saves") + "/" + r.id,
        on ? "DELETE" : "PUT",
      );
      change({
        ...r,
        ...(like
          ? { liked: !on, likes: Number(r.likes) + (on ? -1 : 1) }
          : { saved: !on }),
      });
    });
  };
  return (
    <article className={"card " + (detail ? "reader" : "")}>
      <div className="row meta">
        <Link className="cat" to={"/category/" + cat.category_id}>
          <Badge id={cat.category_id} />
          {cat.name}
        </Link>
        <span className="time">
          {new Date(r.published_at).toLocaleDateString("en", {
            month: "short",
            day: "numeric",
          })}
        </span>
        <Follow item={{ id: cat.category_id, name: cat.name }} />
      </div>
      {detail ? (
        <h1>{r.title}</h1>
      ) : (
        <h2>
          <Link to={to}>{r.title}</Link>
        </h2>
      )}
      {r.excerpt &&
        !(
          detail &&
          r.content_format === "text" &&
          r.content
            ?.split(/<br\s*\/?>/i)[0]
            .replaceAll("&#39;", "'")
            .replaceAll("&#x27;", "'")
            .replaceAll("&amp;", "&")
            .trim() === r.excerpt.trim()
        ) && <p className="excerpt">{r.excerpt}</p>}
      {r.thumbnail && (!video || detail) && (
        <a
          className="picture"
          href={detail ? r.thumbnail : to}
          aria-label={detail ? "Open image" : r.title}
          onClick={
            detail
              ? undefined
              : (e) => {
                  if (!e.ctrlKey && !e.metaKey) {
                    e.preventDefault();
                    go(to);
                  }
                }
          }
        >
          <img src={r.thumbnail} alt={r.title} />
          {video && (
            <span className="play">
              <Play /> Video
            </span>
          )}
        </a>
      )}
      {!detail && video && (
        <Link className="file" to={to}>
          <Play />
          Watch video &middot; {Math.ceil(r.metadata.duration / 60)} min
        </Link>
      )}
      {detail &&
        video &&
        (/^https:\/\/[^ ]+\.(mp4|webm)(\?|$)/i.test(video) ? (
          <video controls preload="none" poster={r.thumbnail} src={video} />
        ) : (
          <a className="accent" href={video} rel="noopener noreferrer">
            Watch on {r.metadata.provider}
            <ArrowUpRight />
          </a>
        ))}
      {doc && (
        <a
          className="file"
          href={doc.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          <FileText />
          Open PDF
          <ArrowUpRight />
        </a>
      )}
      {detail && r.content && (
        <div
          className="prose"
          dangerouslySetInnerHTML={{ __html: r.content }}
        />
      )}
      {detail && r.source_url && r.attribution_text?.includes("MIT License") ? (
        <footer className="guide-credit">
          <a
            className="accent"
            href={r.source_url}
            target="_blank"
            rel="noopener noreferrer"
          >
            Source: {r.source} <ArrowUpRight />
          </a>
          <details>
            <summary>
              MIT license and attribution
              {r.author_name ? " / " + r.author_name : ""}
            </summary>
            <p>{r.attribution_text}</p>
          </details>
        </footer>
      ) : (
        r.source_url &&
        (detail || r.content_format === "external_link") && (
          <a
            className="accent"
            href={r.source_url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {r.attribution_text || r.source}
            <ArrowUpRight />
          </a>
        )
      )}
      {detail && (
        <div className="wrap">
          {r.topics.map((t: Row) => (
            <Link
              key={t.subcategory_id}
              className="pill"
              to={"/topic/" + t.subcategory_id}
            >
              {t.name}
            </Link>
          ))}
        </div>
      )}
      <div className="byline">
        {r.author_name || r.source} <span>·</span>{" "}
        {r.reading_time ? r.reading_time + " min read" : r.type}
        {topic && !detail && (
          <Link to={"/topic/" + topic.subcategory_id}>{topic.name}</Link>
        )}
      </div>
      <footer>
        <button
          aria-pressed={!!r.liked}
          onClick={() => toggle(true)}
          disabled={busy}
        >
          <Heart />
          {r.liked ? "Liked" : "Like"} {r.likes || ""}
        </button>
        <button
          aria-pressed={!!r.saved}
          onClick={() => toggle(false)}
          disabled={busy}
        >
          <Bookmark />
          {r.saved ? "Saved" : "Save"}
        </button>
        {!detail && r.reason && <small>{r.reason}</small>}
      </footer>
    </article>
  );
}
function Explore() {
  const { tax } = useApp(),
    [filter, set] = useState("");
  return (
    <>
      <h1>Explore</h1>
      <div className="wrap">
        <Link className="pill" to="/popular">
          <TrendingUp />
          Popular
        </Link>
        <Link className="pill" to="/latest">
          <Clock3 />
          Latest
        </Link>
      </div>
      <input
        className="filter"
        type="search"
        aria-label="Filter topics"
        placeholder="Find a category or topic"
        value={filter}
        onChange={(e) => set(e.target.value)}
      />
      {tax.categories.map((c: Row) => {
        const topics = tax.topics.filter((x: Row) => x.category_id === c.id);
        if (
          ![c, ...topics].some((x) =>
            x.name.toLowerCase().includes(filter.toLowerCase()),
          )
        )
          return null;
        return (
          <section className="panel" key={c.id}>
            <div className="row">
              <Link to={"/category/" + c.id} className="cat">
                <Badge id={c.id} />
                {c.name}
              </Link>
              <Follow item={c} />
            </div>
            <div className="wrap">
              {topics.map((x: Row) => (
                <Link className="chip" key={x.id} to={"/topic/" + x.id}>
                  {x.name}
                </Link>
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}
function Feed() {
  const { page, part, query, tax, user, go, restore } = useApp();
  const [rows, list] = useState<Row[]>([]),
    [post, detail] = useState<Row>(),
    [next, cursor] = useState<string>(),
    [loading, wait] = useState(true),
    [error, msg] = useState(""),
    [retry, reload] = useState(0);
  const token = useRef(0);
  const topic = page === "topic",
    selected = (topic ? tax.topics : tax.categories).find(
      (x: Row) => x.id === +part,
    );
  const title =
    page === "search"
      ? "Results for “" + query + "”"
      : selected?.name || nav.find(([k]) => k === page)?.[1];
  const load = async (more = false) => {
    const n = ++token.current;
    wait(true);
    msg("");
    try {
      const entry = page === "post" ? await api("/posts/" + part) : null;
      const args = new URLSearchParams({ view: entry ? "related" : page });
      if (entry || selected) args.set("id", String(entry?.id || selected.id));
      if (page === "search") args.set("q", query);
      if (more && next) args.set("cursor", next);
      const result = await api("/feed?" + args);
      if (!more && restore.current && history.state?.loaded > 10) {
        while (result.next && result.items.length < history.state.loaded) {
          args.set("cursor", result.next);
          const chunk = await api("/feed?" + args);
          result.items.push(...chunk.items);
          result.next = chunk.next;
        }
      }
      if (n !== token.current) return;
      detail(entry || undefined);
      list((previous) =>
        more
          ? [
              ...previous,
              ...result.items.filter(
                (x: Row) => !previous.some((p) => p.id === x.id),
              ),
            ]
          : result.items,
      );
      cursor(result.next);
      if (!more && restore.current) {
        const y = restore.current;
        restore.current = 0;
        requestAnimationFrame(() =>
          requestAnimationFrame(() => window.scrollTo(0, y)),
        );
      }
    } catch (e: any) {
      if (n === token.current) msg(e.message);
    } finally {
      if (n === token.current) wait(false);
    }
  };
  useEffect(() => {
    load();
    return () => {
      token.current++;
    };
  }, [retry, user?.id]);
  const change = (r: Row) =>
    list((old) =>
      old
        .map((x) => (x.id === r.id ? r : x))
        .filter((x) => page !== "saved" || x.saved),
    );
  if (!title && page !== "post")
    return (
      <div className="panel">
        This page is unavailable. <Link to="/explore">Explore categories</Link>
      </div>
    );
  return (
    <>
      {page === "post" ? (
        <>
          <button
            className="back"
            onClick={() =>
              history.state?.fieldnote ? history.back() : go("/for-you")
            }
          >
            <ArrowLeft />
            Back to feed
          </button>
          {post && (
            <>
              <Card r={post} detail change={detail} />
              {!!rows.length && <h2>Related reading</h2>}
            </>
          )}
        </>
      ) : (
        <>
          <div className="row heading">
            <h1>{title}</h1>
            {selected ? (
              <Follow item={selected} topic={topic} />
            ) : page === "for-you" && user ? (
              <Link className="pill" to="/onboarding">
                <SlidersHorizontal />
                Tune feed
              </Link>
            ) : null}
          </div>
          {page === "for-you" && (
            <div className="tabs">
              <Link to="/for-you" aria-current="page">
                For You
              </Link>
              <Link to="/popular">Popular</Link>
              <Link to="/latest">Latest</Link>
            </div>
          )}
          {page === "popular" && (
            <small>
              Most liked in the past seven days. Newest first when tied.
            </small>
          )}
          {page === "for-you" && !user?.personalized && (
            <small>Recent posts across all categories</small>
          )}
          {selected && (
            <div className="wrap">
              {topic ? (
                <Link
                  className="accent"
                  to={"/category/" + selected.category_id}
                >
                  View parent category
                </Link>
              ) : (
                tax.topics
                  .filter((t: Row) => t.category_id === selected.id)
                  .map((t: Row) => (
                    <Link key={t.id} className="chip" to={"/topic/" + t.id}>
                      {t.name}
                    </Link>
                  ))
              )}
            </div>
          )}
        </>
      )}
      {rows.map((x) => (
        <Card key={x.id} r={x} change={change} />
      ))}
      {loading && (
        <p role="status" className="panel">
          Loading posts…
        </p>
      )}
      {error ? (
        <section role="alert" className="panel">
          {error}{" "}
          <button className="accent" onClick={() => reload(retry + 1)}>
            Refresh
          </button>
        </section>
      ) : (
        !loading &&
        !rows.length &&
        !post && (
          <section className="panel empty">
            <BookOpen />
            <h2>
              {page === "saved"
                ? "Your reading list is empty"
                : page === "following"
                  ? "Find topics to follow"
                  : "No posts here yet"}
            </h2>
            <p>
              {page === "saved"
                ? "Save a post to return to it here."
                : "Browse another topic for published posts."}
            </p>
            <Link className="primary" to="/explore">
              Explore categories
            </Link>
          </section>
        )
      )}
      {next && !loading && !error && (
        <button className="pill more" onClick={() => load(true)}>
          Load more
          <ChevronDown />
        </button>
      )}
    </>
  );
}
export default function Fieldnote() {
  const [route, setRoute] = useState(""),
    [tax, taxonomy] = useState<Row>(),
    [user, account] = useState<Row | null>(),
    [busy, lock] = useState(false),
    [error, msg] = useState(""),
    [theme, select] = useState("system");
  const restore = useRef(0);
  const refresh = async () => {
    const u = await api("/me");
    account(u);
    if (u) select(localStorage.getItem("theme:" + u.id) || u.theme);
    return u;
  };
  const changeTheme = (v: string) => {
    select(v);
    localStorage.setItem("fieldnote.theme", v);
    if (user) localStorage.setItem("theme:" + user.id, v);
  };
  const go = (path: string) => {
    if (!path.startsWith("/") || path.startsWith("//")) return;
    history.replaceState(
      {
        ...history.state,
        y: window.scrollY,
        loaded: document.querySelectorAll("#reading article").length,
      },
      "",
    );
    history.pushState({ fieldnote: true }, "", path);
    setRoute(path);
    msg("");
    window.scrollTo(0, 0);
  };
  const run = async (fn: () => Promise<any>) => {
    lock(true);
    msg("");
    try {
      await fn();
    } catch (e: any) {
      msg(e.message);
      if (e.message === "Sign in to continue") account(null);
    } finally {
      lock(false);
    }
  };
  useEffect(() => {
    const pop = () => {
      restore.current = history.state?.y || 0;
      setRoute(location.pathname + location.search);
      msg("");
    };
    history.scrollRestoration = "manual";
    pop();
    select(localStorage.getItem("fieldnote.theme") || "system");
    run(async () => {
      const [t] = await Promise.all([api("/taxonomy"), refresh()]);
      taxonomy(t);
    });
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape")
        document.querySelector<HTMLButtonElement>(".scrim")?.click();
    };
    window.addEventListener("popstate", pop);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("popstate", pop);
      window.removeEventListener("keydown", escape);
    };
  }, []);
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme:dark)");
    const paint = () => {
      document.documentElement.dataset.theme =
        theme === "system" ? (media.matches ? "dark" : "light") : theme;
    };
    paint();
    media.addEventListener("change", paint);
    return () => media.removeEventListener("change", paint);
  }, [theme]);
  const [pathname, params] = route.split("?"),
    [, raw, part] = pathname.split("/"),
    page = raw || "for-you",
    query = new URLSearchParams(params).get("q") || "";
  const auth =
    ["register", "login", "settings", "profile", "onboarding"].includes(page) ||
    (!user && ["following", "saved"].includes(page));
  if (!tax || user === undefined)
    return (
      <main className="loading">
        Fieldnote{" "}
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button onClick={() => location.reload()}>Retry</button>
          </>
        ) : (
          "· Loading your feed…"
        )}
      </main>
    );
  return (
    <State.Provider
      value={{
        user,
        tax,
        refresh,
        busy,
        go,
        run,
        page,
        part,
        query,
        theme,
        changeTheme,
        restore,
      }}
    >
      <a className="skip" href="#reading">
        Skip to content
      </a>
      <Header />
      <div className="shell">
        <ShellNav />
        <main id="reading" key={route} className="min-w-0 flex flex-col gap-4">
          {error && (
            <div role="alert" className="error">
              {error}
              <button onClick={() => msg("")} aria-label="Dismiss">
                <X />
              </button>
            </div>
          )}
          {auth ? <Account /> : page === "explore" ? <Explore /> : <Feed />}
        </main>
        {!auth && <Rail />}
      </div>
      <ShellNav bottom />
    </State.Provider>
  );
}
