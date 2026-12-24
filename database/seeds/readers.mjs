export async function seedReaders(q) {
  await q(
    "INSERT INTO tbl_modules(name,slug,route,icon,sort_order) VALUES('Readers','readers','/readers','Users',35) ON DUPLICATE KEY UPDATE id=id",
  );
  const [row] = await q(
    "SELECT id FROM tbl_modules WHERE slug='readers' AND route='/readers'",
  );
  if (!row) throw Error("Reader module conflict");
  for (const action of ["view", "manage"])
    await q(
      "INSERT INTO tbl_permissions(module_id,name,slug) VALUES(?,?,?) ON DUPLICATE KEY UPDATE id=id",
      row.id,
      action + " readers",
      "readers." + action,
    );
}
