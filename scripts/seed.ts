/**
 * Idempotent seed. Safe to run on every deploy:
 *  - creates default settings if missing
 *  - inserts demo categories/services/products only when those tables are empty
 *  - creates the first admin from ADMIN_EMAIL / ADMIN_PASSWORD if that user doesn't exist
 */
import { config } from "dotenv";
config({ path: [".env.local", ".env"] });

import crypto from "node:crypto";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq, sql as dsql } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import * as schema from "../lib/db/schema";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}
const client = postgres(url, { max: 1, prepare: false });
const db = drizzle(client, { schema });

const slug = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// Menu copied from the salon's printed price board (photo supplied by the owner).
// Items: [name, minutes, price in rupees, description].
// The board gives no duration for Full Body Waxing and Full Body D-Tan. The 90 and 60 minutes below are
// placeholders. Check them in Admin > Services & prices, because durations decide how the calendar is blocked.
const MENU: { name: string; blurb: string; items: [string, number, number, string][] }[] = [
  {
    name: "Spa Therapies",
    blurb: "Complete sessions, as on the salon's price board.",
    items: [
      ["Basic Therapy", 60, 1200, "Complete 60-minute session."],
      ["Swedish Massage", 60, 1500, "Complete 60-minute session."],
      ["Aroma Massage", 60, 1500, "Complete 60-minute session."],
      ["Balinese Massage", 60, 1500, "Complete 60-minute session."],
      ["Chocolate Gel Massage", 45, 2000, "Complete 45-minute session."],
      ["Aloevera Massage", 45, 2000, "Complete 45-minute session."],
      ["Deep Tissue / Ayurvedic Oil Therapy", 60, 2000, "Deep tissue or Ayurvedic oil therapy. Complete 60-minute session."],
      ["Body Scrub (Aroma)", 30, 1200, "Aroma body scrub. 30 minutes."],
    ],
  },
  {
    name: "Combo Packages",
    blurb: "Longer sessions that bring two treatments together.",
    items: [
      ["Spa & Facial", 90, 2000, "Spa session with a facial. 90 minutes."],
      ["Spa & Scrub", 90, 2500, "Spa session with a body scrub. 90 minutes."],
      ["Body Polishing", 120, 3000, "Full body polishing. 120 minutes."],
      ["Full Body Waxing", 90, 3000, "Full body waxing."],
      ["Full Body D-Tan", 60, 3000, "Full body de-tan treatment."],
    ],
  },
];

const PRODUCTS: [string, string, string, number, number, string, string][] = [
  ["Aroma Massage Oil", "Opal Rituals", "Sesame and almond base with lavender and orange. For body massage at home.", 650, 20, "100 ml", "#B98F7B"],
  ["Kumkumadi Face Oil", "Ayurvedic", "Saffron face oil for night use. Two to three drops on clean skin.", 899, 15, "30 ml", "#C48A5E"],
  ["Coffee Body Scrub", "Opal Rituals", "Ground coffee in coconut oil. Use on damp skin, twice a week.", 499, 18, "200 g", "#6E4B3A"],
  ["Hair Spa Mask", "Salon care", "Deep-conditioning mask for dry or coloured hair. Leave on for 15 minutes.", 549, 12, "250 g", "#C9A79C"],
  ["Daily Sunscreen SPF 50", "Skin care", "Light gel sunscreen that doesn't leave a white cast.", 449, 25, "50 g", "#D8C3A5"],
];

async function main() {
  const existing = await db.query.settings.findFirst({ where: eq(schema.settings.key, "main") });
  if (!existing) {
    await db.insert(schema.settings).values({ key: "main", value: {} });
    console.log("settings: created defaults");
  }

  // One-time catalog update. It replaces whatever services exist (the earlier demo menu) with the price-board menu
  // and sets opening hours to 10:30 am - 9:30 pm. A marker row stops it from ever running again, so edits made
  // later in the admin panel are never overwritten. Past bookings keep their own copy of name and price.
  const CATALOG_KEY = "catalog_price_board_v1";
  const applied = await db.query.settings.findFirst({ where: eq(schema.settings.key, CATALOG_KEY) });
  if (!applied) {
    await db.transaction(async (tx) => {
      await tx.delete(schema.service);
      await tx.delete(schema.serviceCategory);
      let ci = 0;
      for (const cat of MENU) {
        const [c] = await tx
          .insert(schema.serviceCategory)
          .values({ name: cat.name, slug: slug(cat.name), blurb: cat.blurb, sort: ci++ })
          .returning();
        let si = 0;
        for (const [name, duration, price, description] of cat.items) {
          await tx.insert(schema.service).values({
            categoryId: c.id,
            name,
            slug: slug(name),
            description,
            durationMin: duration,
            price: price * 100,
            featured: false,
            image: null,
            sort: si++,
          });
        }
      }
      const main = await tx.query.settings.findFirst({ where: eq(schema.settings.key, "main") });
      const cur = (main?.value ?? {}) as { hours?: Record<string, unknown> };
      await tx
        .update(schema.settings)
        .set({ value: { ...cur, hours: { ...(cur.hours ?? {}), open: "10:30", close: "21:30" } }, updatedAt: new Date() })
        .where(eq(schema.settings.key, "main"));
      await tx.insert(schema.settings).values({ key: CATALOG_KEY, value: { appliedAt: new Date().toISOString() } });
    });
    console.log("services: price-board menu applied, hours set to 10:30-21:30");
  }

  const [{ n: prodCount }] = await db.select({ n: dsql<number>`count(*)::int` }).from(schema.product);
  if (prodCount === 0) {
    let i = 0;
    for (const [name, brand, description, price, stock, size, tone] of PRODUCTS) {
      await db.insert(schema.product).values({ name, slug: slug(name), brand, description, price: price * 100, stock, size, tone, sort: i++ });
    }
    console.log("products: inserted demo products");
  }

  // ADMIN_EMAIL can be one email or a comma-separated list.
  const emails = (process.env.ADMIN_EMAIL ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  const password = process.env.ADMIN_PASSWORD;
  if (!emails.length) console.log("admin: ADMIN_EMAIL not set, skipped");
  for (const email of emails) {
    const u = await db.query.user.findFirst({ where: eq(schema.user.email, email) });
    if (u) {
      if (u.role !== "admin") {
        await db.update(schema.user).set({ role: "admin" }).where(eq(schema.user.id, u.id));
        console.log(`admin: promoted ${email}`);
      }
      continue;
    }
    if (!password) {
      console.log(`admin: ${email} will become admin on first Google sign-in (no ADMIN_PASSWORD set)`);
      continue;
    }
    if (password.length < 8) throw new Error("ADMIN_PASSWORD must be at least 8 characters");
    const id = crypto.randomUUID();
    await db.insert(schema.user).values({ id, name: "Salon Admin", email, emailVerified: true, role: "admin" });
    await db.insert(schema.account).values({
      id: crypto.randomUUID(),
      accountId: id,
      providerId: "credential",
      userId: id,
      password: await hashPassword(password),
    });
    console.log(`admin: created ${email}`);
  }
}

main()
  .then(() => client.end())
  .catch(async (e) => {
    console.error(e);
    await client.end();
    process.exit(1);
  });
