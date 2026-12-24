export async function seedCMS(q) {
  async function module(
    name,
    slug,
    parent_id,
    route,
    sort_order,
    icon = "Boxes",
  ) {
    await q("INSERT INTO tbl_modules SET ? ON DUPLICATE KEY UPDATE id=id", {
      name,
      slug,
      parent_id,
      route,
      sort_order,
      icon,
    });
    const [m] = await q("SELECT id,route FROM tbl_modules WHERE slug=?", slug);
    if (!m || m.route !== route) throw Error("Module conflict");
    return m.id;
  }
  const content = await module(
    "Content Management",
    "content-management",
    null,
    null,
    36,
  );
  const media = await module(
    "Media Management",
    "media-management",
    null,
    null,
    37,
  );
  const data = await module(
    "Data Management",
    "data-management",
    null,
    null,
    38,
  );
  for (const [i, [name, route]] of [
    ["All Content", ""],
    ["Create Content", "create"],
    ["Articles", "articles"],
    ["News", "news"],
    ["Videos", "videos"],
    ["Drafts", "drafts"],
    ["Pending Review", "review"],
    ["Published Content", "published"],
    ["Scheduled Content", "scheduled"],
    ["Featured Content", "featured"],
    ["Archived Content", "archived"],
    ["Media Library", "media"],
    ["Content Sources", "content-sources"],
  ].entries()) {
    const slug = i >= 11 ? route : i ? "contents-" + route : "contents";
    const module_id = await module(
      name,
      slug,
      i === 11 ? media : i === 12 ? data : content,
      i >= 11 ? "/" + route : "/contents" + (route ? "/" + route : ""),
      i,
    );
    const actions =
      i === 0
        ? [
            "view",
            "create",
            "edit",
            "delete",
            "review",
            "approve",
            "publish",
            "schedule",
          ]
        : i >= 11
          ? ["view", "manage"]
          : [];
    for (const action of actions)
      await q(
        "INSERT INTO tbl_permissions(module_id,name,slug) VALUES(?,?,?) ON DUPLICATE KEY UPDATE id=id",
        module_id,
        action,
        slug + "." + action,
      );
  }
  await q(
    "INSERT INTO tbl_content_sources(name,slug,source_type,reuse_permission) VALUES('Manual publishing','manual','manual','permitted') ON DUPLICATE KEY UPDATE id=id",
  );
}
