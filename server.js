require("dotenv").config();

const express = require("express");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const { Pool } = require("pg");
const bcrypt = require("bcryptjs");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const isProduction = process.env.NODE_ENV === "production";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is missing. Create a PostgreSQL database and configure .env.");
  process.exit(1);
}
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  console.error("SESSION_SECRET must be set to a random value of at least 32 characters.");
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined
});

if (isProduction) app.set("trust proxy", 1);

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      upgradeInsecureRequests: isProduction ? [] : null
    }
  }
}));
app.use(express.json({ limit: "20kb" }));
app.use(express.urlencoded({ extended: false, limit: "20kb" }));

app.use(session({
  store: new PgSession({ pool, tableName: "user_sessions", createTableIfMissing: true }),
  name: "lls.sid",
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax",
    maxAge: 1000 * 60 * 60 * 24 * 7
  }
}));

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false });
const supportNumber = "2349042325071";

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      email VARCHAR(255) UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role VARCHAR(20) NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','admin')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS products (
      id SERIAL PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      original_price INTEGER NOT NULL CHECK (original_price >= 0),
      sale_price INTEGER NOT NULL CHECK (sale_price >= 0),
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS orders (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      status VARCHAR(30) NOT NULL DEFAULT 'pending',
      total_amount INTEGER NOT NULL,
      items JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS site_settings (
      key VARCHAR(80) PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  const count = await pool.query("SELECT COUNT(*)::int AS count FROM products");
  if (count.rows[0].count === 0) {
    const products = [
      ["500 Billion",750,750],
      ["1 Trillion",1500,1500],
      ["5 Trillion",7500,7000],
      ["10 Trillion",15000,13500],
      ["20 Trillion",30000,27000],
      ["50 Trillion",75000,65000],
      ["100 Trillion",150000,130000]
    ];
    for (const p of products) {
      await pool.query("INSERT INTO products (name, original_price, sale_price) VALUES ($1,$2,$3)", p);
    }
  }

  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    const email = process.env.ADMIN_EMAIL.trim().toLowerCase();
    const existing = await pool.query("SELECT id FROM users WHERE email=$1", [email]);
    if (!existing.rowCount) {
      const hash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 12);
      await pool.query(
        "INSERT INTO users (name,email,password_hash,role) VALUES ($1,$2,$3,'admin')",
        ["Store Administrator", email, hash]
      );
      console.log("Initial administrator account created.");
    }
  }

  const defaults = {
    store_name: "LAGOS LIFE STORE",
    support_number: supportNumber,
    payment_account_name: "AJEWOLE OLUWAPELUMI ODUSANYA",
    payment_account_number: "6152582188",
    payment_bank: "OPay",
    checkout_enabled: "false",
    fulfilment_enabled: "false"
  };
  for (const [key, value] of Object.entries(defaults)) {
    await pool.query("INSERT INTO site_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO NOTHING", [key,value]);
  }
}

function requireAuth(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: "Please sign in to continue." });
  next();
}
function requireAdmin(req, res, next) {
  if (!req.session.user || req.session.user.role !== "admin") {
    return res.status(403).json({ error: "Administrator access required." });
  }
  next();
}
function cleanUser(user) {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}
function validEmail(email) {
  return typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 255;
}

app.get("/api/health", (req,res) => res.json({ status: "ok", store: "LAGOS LIFE STORE" }));

app.get("/api/settings", async (req,res,next) => {
  try {
    const result = await pool.query("SELECT key,value FROM site_settings");
    const settings = Object.fromEntries(result.rows.map(r => [r.key,r.value]));
    // Deliberately expose only public, non-secret store information.
    res.json({
      storeName: settings.store_name,
      supportNumber: settings.support_number,
      payment: {
        accountName: settings.payment_account_name,
        accountNumber: settings.payment_account_number,
        bank: settings.payment_bank,
        informationalOnly: true
      },
      checkoutEnabled: false,
      fulfilmentEnabled: false
    });
  } catch(e) { next(e); }
});

app.get("/api/products", async (req,res,next) => {
  try {
    const result = await pool.query("SELECT id,name,original_price,sale_price FROM products WHERE active=true ORDER BY id");
    res.json(result.rows.map(p => ({
      id:p.id, name:p.name, originalPrice:p.original_price, salePrice:p.sale_price,
      discount:p.original_price > p.sale_price ? Math.round((1-p.sale_price/p.original_price)*100) : 0
    })));
  } catch(e) { next(e); }
});

app.post("/api/auth/register", authLimiter, async (req,res,next) => {
  try {
    const { name,email,password } = req.body || {};
    if (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 100 ||
        !validEmail(email) || typeof password !== "string" || password.length < 8 || password.length > 100) {
      return res.status(400).json({ error: "Enter a valid name, email and password (at least 8 characters)." });
    }
    const hash = await bcrypt.hash(password, 12);
    const result = await pool.query(
      "INSERT INTO users(name,email,password_hash) VALUES($1,$2,$3) RETURNING id,name,email,role",
      [name.trim(), email.trim().toLowerCase(), hash]
    );
    req.session.user = cleanUser(result.rows[0]);
    res.status(201).json({ user: req.session.user });
  } catch(e) {
    if (e.code === "23505") return res.status(409).json({ error: "An account with this email already exists." });
    next(e);
  }
});

app.post("/api/auth/login", authLimiter, async (req,res,next) => {
  try {
    const { email,password } = req.body || {};
    if (!validEmail(email) || typeof password !== "string") return res.status(400).json({ error: "Enter your email and password." });
    const result = await pool.query("SELECT * FROM users WHERE email=$1", [email.trim().toLowerCase()]);
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(password,user.password_hash))) {
      return res.status(401).json({ error: "Incorrect email or password." });
    }
    req.session.regenerate(err => {
      if (err) return next(err);
      req.session.user = cleanUser(user);
      res.json({ user: req.session.user });
    });
  } catch(e) { next(e); }
});

app.post("/api/auth/logout", (req,res) => {
  req.session.destroy(() => {
    res.clearCookie("lls.sid", { httpOnly:true, sameSite:"lax", secure:isProduction });
    res.json({ success:true });
  });
});
app.get("/api/me", (req,res) => res.json({ user: req.session.user || null }));

app.get("/api/profile", requireAuth, async (req,res,next) => {
  try {
    const r = await pool.query("SELECT id,name,email,created_at FROM users WHERE id=$1", [req.session.user.id]);
    res.json(r.rows[0]);
  } catch(e) { next(e); }
});
app.patch("/api/profile", requireAuth, async (req,res,next) => {
  try {
    const name = req.body?.name;
    if (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 100)
      return res.status(400).json({ error:"Enter a name between 2 and 100 characters." });
    const r = await pool.query("UPDATE users SET name=$1 WHERE id=$2 RETURNING id,name,email,role", [name.trim(),req.session.user.id]);
    req.session.user = cleanUser(r.rows[0]);
    res.json({ user:req.session.user });
  } catch(e) { next(e); }
});
app.get("/api/orders", requireAuth, async (req,res,next) => {
  try {
    const r = await pool.query("SELECT id,status,total_amount,items,created_at FROM orders WHERE user_id=$1 ORDER BY created_at DESC", [req.session.user.id]);
    res.json(r.rows);
  } catch(e) { next(e); }
});

// Checkout and fulfilment intentionally do not exist as active endpoints.
app.post("/api/checkout", (req,res) => res.status(403).json({
  error:"Checkout and game-currency fulfilment are disabled pending reseller authorisation."
}));

// Admin APIs
app.get("/api/admin/overview", requireAdmin, async (req,res,next) => {
  try {
    const [customers,orders,sales,products] = await Promise.all([
      pool.query("SELECT COUNT(*)::int AS n FROM users WHERE role='customer'"),
      pool.query("SELECT COUNT(*)::int AS n FROM orders"),
      pool.query("SELECT COALESCE(SUM(total_amount),0)::int AS n FROM orders"),
      pool.query("SELECT COUNT(*)::int AS n FROM products")
    ]);
    res.json({ customers:customers.rows[0].n, orders:orders.rows[0].n, sales:sales.rows[0].n, products:products.rows[0].n });
  } catch(e) { next(e); }
});
app.get("/api/admin/products", requireAdmin, async (req,res,next) => {
  try {
    const r = await pool.query("SELECT id,name,original_price,sale_price,active FROM products ORDER BY id");
    res.json(r.rows);
  } catch(e) { next(e); }
});
app.post("/api/admin/products", requireAdmin, async (req,res,next) => {
  try {
    const { name,originalPrice,salePrice } = req.body || {};
    if (typeof name !== "string" || !name.trim() || name.length > 100 ||
        !Number.isInteger(originalPrice) || !Number.isInteger(salePrice) ||
        originalPrice < 0 || salePrice < 0 || salePrice > originalPrice)
      return res.status(400).json({ error:"Provide a name and valid whole-number prices. Sale price cannot exceed original price." });
    const r = await pool.query("INSERT INTO products(name,original_price,sale_price) VALUES($1,$2,$3) RETURNING *",
      [name.trim(),originalPrice,salePrice]);
    res.status(201).json(r.rows[0]);
  } catch(e) { next(e); }
});
app.patch("/api/admin/products/:id", requireAdmin, async (req,res,next) => {
  try {
    const { name,originalPrice,salePrice,active } = req.body || {};
    if (typeof name !== "string" || !name.trim() || name.length > 100 ||
        !Number.isInteger(originalPrice) || !Number.isInteger(salePrice) ||
        originalPrice < 0 || salePrice < 0 || salePrice > originalPrice || typeof active !== "boolean")
      return res.status(400).json({ error:"Check the product name, prices and active status." });
    const r = await pool.query(
      "UPDATE products SET name=$1,original_price=$2,sale_price=$3,active=$4 WHERE id=$5 RETURNING *",
      [name.trim(),originalPrice,salePrice,active,req.params.id]
    );
    if (!r.rowCount) return res.status(404).json({ error:"Product not found." });
    res.json(r.rows[0]);
  } catch(e) { next(e); }
});
app.delete("/api/admin/products/:id", requireAdmin, async (req,res,next) => {
  try {
    const r = await pool.query("UPDATE products SET active=false WHERE id=$1 RETURNING id", [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error:"Product not found." });
    res.json({ success:true });
  } catch(e) { next(e); }
});
app.get("/api/admin/customers", requireAdmin, async (req,res,next) => {
  try {
    const r = await pool.query("SELECT id,name,email,created_at FROM users WHERE role='customer' ORDER BY created_at DESC");
    res.json(r.rows);
  } catch(e) { next(e); }
});
app.get("/api/admin/orders", requireAdmin, async (req,res,next) => {
  try {
    const r = await pool.query(`
      SELECT o.id,o.status,o.total_amount,o.items,o.created_at,u.name,u.email
      FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.created_at DESC
    `);
    res.json(r.rows);
  } catch(e) { next(e); }
});
app.patch("/api/admin/orders/:id/status", requireAdmin, async (req,res,next) => {
  try {
    const allowed = ["pending","processing","completed","cancelled"];
    if (!allowed.includes(req.body?.status)) return res.status(400).json({ error:"Invalid order status." });
    const r = await pool.query("UPDATE orders SET status=$1 WHERE id=$2 RETURNING id,status", [req.body.status,req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error:"Order not found." });
    res.json(r.rows[0]);
  } catch(e) { next(e); }
});
app.get("/api/admin/settings", requireAdmin, async (req,res,next) => {
  try {
    const r = await pool.query("SELECT key,value FROM site_settings ORDER BY key");
    res.json(r.rows);
  } catch(e) { next(e); }
});
app.patch("/api/admin/settings", requireAdmin, async (req,res,next) => {
  try {
    const allowed = ["store_name","support_number","payment_account_name","payment_account_number","payment_bank"];
    const entries = Object.entries(req.body || {});
    for (const [key,value] of entries) {
      if (!allowed.includes(key) || typeof value !== "string" || value.length > 150)
        return res.status(400).json({ error:"Invalid setting." });
    }
    for (const [key,value] of entries) {
      await pool.query("INSERT INTO site_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value", [key,value]);
    }
    res.json({ success:true });
  } catch(e) { next(e); }
});

app.use(express.static(path.join(__dirname,"public")));
app.get("*", (req,res) => res.sendFile(path.join(__dirname,"public","index.html")));

app.use((err,req,res,next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error:"Something went wrong. Please try again." });
});

initDb().then(() => {
  app.listen(PORT, () => console.log(`LAGOS LIFE STORE running on port ${PORT}`));
}).catch(err => {
  console.error("Database initialization failed:",err);
  process.exit(1);
});
