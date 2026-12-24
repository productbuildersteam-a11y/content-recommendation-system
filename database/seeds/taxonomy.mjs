export async function seedTaxonomy(q) {
  const slug = (s) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  async function add(table, record) {
    const result = await q(
      "INSERT INTO tbl_" +
        table +
        " SET ? ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)",
      record,
    );
    return result.insertId;
  }
  const categoryTree = {
    Finance:
      "Stock Market|Mutual Funds|Banking|Insurance|Personal Finance|Taxation",
    "Social Media Marketing":
      "Facebook Marketing|Instagram Marketing|YouTube Marketing|LinkedIn Marketing|WhatsApp Marketing",
    "Digital Marketing":
      "SEO|Meta Ads|Google Ads|Lead Generation|Email Marketing|Content Marketing",
    "AI & Technology":
      "Artificial Intelligence|Machine Learning|AI Tools|AI Automation|Technology News",
    "Web Development":
      "PHP|Laravel|JavaScript|Next.js|Node.js|Python|Databases",
    "Business & Startups":
      "Business Growth|Entrepreneurship|Sales|Management|Startups",
    "Event Planning":
      "Event Management|Event Marketing|Wedding Planning|Vendor Management|Event Logistics|Corporate Events|Budget Planning",
    "Real Estate":
      "Residential|Commercial|Property Marketing|Real Estate Technology",
    "Graphic Designing": "Canva|Photoshop|Illustrator|Branding|UI/UX Design",
    "E-commerce": "Shopify|WooCommerce|Product Marketing|Online Selling",
    Education: "Courses|Skills Development|Tutorials|Career Guidance",
    "Career & Jobs":
      "Job Opportunities|Interview Preparation|Career Development",
    "Travel & Tourism": "Travel Planning|Hospitality|Tourism Marketing",
  };
  const lists = {
    professions:
      "Digital Marketer|Software Developer|Financial Analyst|Event Planner|Business Owner|Graphic Designer|Real Estate Professional|Student|Teacher|Content Creator|Sales Professional|Travel Consultant",
    interests:
      "Facebook Marketing|Instagram Growth|Lead Generation|Stock Market|Personal Finance|Artificial Intelligence|Web Development|Event Management|Business Growth|Graphic Designing|Social Media Marketing|SEO|Content Marketing",
    tags: "meta-ads|instagram-reels|lead-generation|seo|machine-learning|stock-market|event-management",
    content_types:
      "Article|News|Educational Post|Tutorial|Video|Case Study|Research Report|Infographic|Tips and Tricks|Industry Update|Guide|Tool and Resource",
  };
  if (
    (
      await q(
        "SELECT id FROM tbl_settings WHERE setting_key='seed.taxonomy.v1' FOR UPDATE",
      )
    ).length
  )
    return;
  for (const [name, children] of Object.entries(categoryTree)) {
    const category_id = await add("categories", { name, slug: slug(name) });
    for (const child of children.split("|"))
      await add("subcategories", {
        category_id,
        name: child,
        slug: slug(child),
      });
  }
  for (const [table, names] of Object.entries(lists))
    for (const name of names.split("|"))
      await add(table, { name, slug: slug(name) });
  for (const [name, native_name, language_code] of [
    ["English", "English", "en"],
    ["Hindi", "हिन्दी", "hi"],
  ])
    await add("languages", { name, native_name, language_code });
  const parent = await add("modules", {
    name: "Master Management",
    slug: "masters",
    sort_order: 35,
  });
  const mapping = await add("modules", {
    name: "Taxonomy Mapping",
    slug: "taxonomy-mapping",
    parent_id: parent,
    sort_order: 100,
  });
  for (const [i, name] of [
    "Categories",
    "Subcategories",
    "Professions",
    "Interests",
    "Tags",
    "Content Types",
    "Languages",
    "Profession Interests",
    "Interest Categories",
  ].entries()) {
    const key = slug(name);
    const module_id = await add("modules", {
      name,
      slug: key,
      parent_id: i < 7 ? parent : mapping,
      sort_order: i,
      route: "/masters/" + (i < 7 ? "" : "mapping/") + key,
      icon: "Boxes",
    });
    for (const action of [
      "view",
      "create",
      "edit",
      "delete",
      "export",
      "manage",
    ])
      await add("permissions", {
        module_id,
        name: action,
        slug: key + "." + action,
      });
  }
  await q(
    "INSERT INTO tbl_settings(setting_key,setting_value) VALUES('seed.taxonomy.v1','complete')",
  );
}
