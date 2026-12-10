import { readFile } from "node:fs/promises";
import { prisma } from "../src/database/client.js";
if (!process.argv.includes("--apply")) throw new Error("Use --apply to install the additive supplier lifecycle schema");
const sql = await readFile(new URL("../prisma/migrations/20261128100000_supplier_lifecycle/migration.sql", import.meta.url), "utf8");
try {
  await prisma.$transaction(async tx => {
    await tx.$executeRaw`SET LOCAL lock_timeout = '5s'`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261128100000)`;
    for (const statement of sql.split(";").map(s => s.trim()).filter(Boolean)) await tx.$executeRawUnsafe(statement);
  }, { timeout: 60000 });
  console.log("Supplier lifecycle schema installed; existing supplier records retained and current statuses recorded.");
} finally { await prisma.$disconnect(); }
