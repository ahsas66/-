require("dotenv").config();
const crypto = require("crypto");
const path = require("path");
const express = require("express");
const session = require("express-session");

const {
  X_CLIENT_ID,
  X_CLIENT_SECRET,
  X_REDIRECT_URI,
  SESSION_SECRET,
  PORT = 3000,
} = process.env;

const AUTH_URL = "https://x.com/i/oauth2/authorize";
const TOKEN_URL = "https://api.x.com/2/oauth2/token";
const API = "https://api.x.com/2";
const SCOPES = "tweet.read users.read follows.read offline.access";

const app = express();
app.use(
  session({
    secret: SESSION_SECRET || "dev-secret",
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax" }, // للإنتاج: secure: true مع HTTPS
  })
);
app.use(express.static(path.join(__dirname, "public")));

const b64url = (buf) => buf.toString("base64url");

// ---------- OAuth 2.0 (PKCE) ----------
app.get("/auth/login", (req, res) => {
  const verifier = b64url(crypto.randomBytes(32));
  const challenge = b64url(crypto.createHash("sha256").update(verifier).digest());
  const state = b64url(crypto.randomBytes(16));
  req.session.pkce = { verifier, state };

  const params = new URLSearchParams({
    response_type: "code",
    client_id: X_CLIENT_ID,
    redirect_uri: X_REDIRECT_URI,
    scope: SCOPES,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  res.redirect(`${AUTH_URL}?${params}`);
});

app.get("/auth/callback", async (req, res) => {
  const { code, state } = req.query;
  const saved = req.session.pkce;
  if (!code || !saved || state !== saved.state) {
    return res.status(400).send("طلب غير صالح (state mismatch)");
  }
  try {
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: X_REDIRECT_URI,
      code_verifier: saved.verifier,
      client_id: X_CLIENT_ID,
    });
    const basic = Buffer.from(`${X_CLIENT_ID}:${X_CLIENT_SECRET}`).toString("base64");
    const r = await fetch(TOKEN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${basic}`,
      },
      body,
    });
    const tokens = await r.json();
    if (!r.ok) return res.status(400).json(tokens);

    req.session.tokens = tokens; // access_token, refresh_token, ...
    delete req.session.pkce;
    res.redirect("/");
  } catch (e) {
    console.error(e);
    res.status(500).send("فشل تسجيل الدخول");
  }
});

app.get("/auth/logout", (req, res) => req.session.destroy(() => res.redirect("/")));

// ---------- X API helpers ----------
async function xGet(req, pathAndQuery) {
  const token = req.session.tokens?.access_token;
  if (!token) throw Object.assign(new Error("غير مسجّل الدخول"), { status: 401 });
  const r = await fetch(`${API}${pathAndQuery}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await r.json();
  if (!r.ok) {
    const err = new Error(data.detail || data.title || "X API error");
    err.status = r.status;
    err.data = data;
    err.resetAt = r.headers.get("x-rate-limit-reset");
    throw err;
  }
  return data;
}

async function fetchAllFollowers(req, userId, maxPages = 5) {
  const fields = "created_at,description,profile_image_url,public_metrics,verified";
  let all = [];
  let next;
  for (let i = 0; i < maxPages; i++) {
    const q = `/users/${userId}/followers?max_results=1000&user.fields=${fields}${
      next ? `&pagination_token=${next}` : ""
    }`;
    const page = await xGet(req, q);
    all = all.concat(page.data || []);
    next = page.meta?.next_token;
    if (!next) break;
  }
  return all;
}

// ---------- تحليل بسيط ----------
function scoreFollower(u) {
  const m = u.public_metrics || {};
  const ageDays = (Date.now() - new Date(u.created_at).getTime()) / 864e5;
  const flags = [];
  if (!u.profile_image_url || u.profile_image_url.includes("default_profile")) flags.push("بدون صورة");
  if (!u.description) flags.push("بدون وصف");
  if ((m.tweet_count ?? 0) === 0) flags.push("بدون تغريدات");
  if (ageDays < 30) flags.push("حساب جديد");
  if ((m.following_count ?? 0) > 50 && (m.followers_count ?? 0) / Math.max(m.following_count, 1) < 0.05)
    flags.push("يتابع الكثير ولا يتابعه أحد");
  return { flags, suspicious: flags.length >= 3 };
}

app.get("/api/analysis", async (req, res) => {
  try {
    const me = (await xGet(req, "/users/me?user.fields=public_metrics")).data;
    const followers = await fetchAllFollowers(req, me.id);

    const analyzed = followers.map((u) => ({ ...u, ...scoreFollower(u) }));
    const suspicious = analyzed.filter((u) => u.suspicious);
    const verified = analyzed.filter((u) => u.verified).length;
    const noTweets = analyzed.filter((u) => (u.public_metrics?.tweet_count ?? 0) === 0).length;

    res.json({
      me,
      summary: {
        fetched: analyzed.length,
        totalFollowers: me.public_metrics?.followers_count,
        verified,
        noTweets,
        suspicious: suspicious.length,
      },
      suspicious: suspicious.slice(0, 200),
    });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message, resetAt: e.resetAt });
  }
});

app.get("/api/me", (req, res) => res.json({ loggedIn: !!req.session.tokens }));

app.listen(PORT, () => console.log(`http://localhost:${PORT}`));
