export const tables = [
  "tbl_data_connectors",
  "tbl_datasets",
  "tbl_dataset_files",
  "tbl_dataset_column_mappings",
  "tbl_import_jobs",
  "tbl_import_staging",
  "tbl_import_logs",
  "tbl_imported_content_records",
  "tbl_import_schedules",
  "tbl_classification_rules",
  "tbl_dataset_exports",
];
export async function seedData(q) {
  const [{ id: parent_id }] = await q(
    "SELECT id FROM tbl_modules WHERE slug='data-management'",
  );
  const actions = {
    connectors: ["manage", "credentials", "download"],
    datasets: ["upload", "map", "classify", "import"],
    staging: ["review"],
    "import-history": ["cancel"],
    schedules: ["manage"],
    exports: ["export"],
    "classification-rules": ["manage"],
  };
  let sort_order = 10;
  for (const [k, name] of Object.entries({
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
  })) {
    const slug = "data-" + k;
    await q("INSERT INTO tbl_modules SET ? ON DUPLICATE KEY UPDATE id=id", {
      name,
      slug,
      parent_id,
      route: "/data/" + k,
      sort_order: sort_order++,
      icon: "Boxes",
    });
    const [{ id: module_id }] = await q(
      "SELECT id FROM tbl_modules WHERE slug=?",
      slug,
    );
    for (const a of ["view", ...(actions[k] || [])])
      await q(
        "INSERT INTO tbl_permissions SET ? ON DUPLICATE KEY UPDATE id=id",
        { module_id, name: a + " " + name, slug: slug + "." + a },
      );
  }
  for (const [name, purpose, license_name] of [
    ["Adi8885/financial-qa-dataset", "research", "MIT (repository only)"],
    ["Lsilotto/FinRAG-QA", "benchmark", null],
    ["preetham789/finance-rag", "reference", null],
  ]) {
    const slug = "github-" + name.toLowerCase().replace("/", "-"),
      website_url = "https://github.com/" + name;
    await q(
      "INSERT INTO tbl_content_sources SET ? ON DUPLICATE KEY UPDATE id=id",
      {
        name,
        slug,
        website_url,
        source_type: "github",
        license_name,
        attribution_text: name,
        description: purpose,
      },
    );
    const [{ id: content_source_id }] = await q(
      "SELECT id FROM tbl_content_sources WHERE slug=? AND website_url=?",
      slug,
      website_url,
    );
    await q(
      "INSERT INTO tbl_data_connectors SET ? ON DUPLICATE KEY UPDATE id=id",
      {
        slug,
        name,
        content_source_id,
        connector_type: "github",
        configuration_json: JSON.stringify({
          identifier: name,
          purpose,
          limit: 25,
        }),
      },
    );
  }
  for (const [category, keywords] of Object.entries({
    "Social Media Marketing": "Instagram,Reels,Creator Studio",
    "Digital Marketing": "SEO,Backlinks,Keywords",
    Finance: "Balance Sheet,EBITDA,Banking",
    "Event Planning": "Wedding,Venue,Event Logistics",
    "Web Development": "Python,JavaScript,Next.js",
  }))
    for (const keyword of keywords.split(","))
      await q(
        "INSERT INTO tbl_classification_rules(name,category_id,keyword,match_type,weight,priority) SELECT ?,id,?,'word',0.85,10 FROM tbl_categories WHERE name=? ON DUPLICATE KEY UPDATE tbl_classification_rules.id=tbl_classification_rules.id",
        "Example " + keyword,
        keyword,
        category,
      );
}
