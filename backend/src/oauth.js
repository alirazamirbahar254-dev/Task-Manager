import express from "express";
import jwt from "jsonwebtoken";
import pool from "./db.js";
import authMiddleware from "./middleware/authMiddleware.js";
import crypto from "node:crypto";

const router = express.Router();

router.use(express.urlencoded({ extended: false }));

const secret = process.env.JWT_SECRET;
const issuer = process.env.MCP_OAUTH_ISSUER;

const getBaseUrl = (req) => {
  if (issuer) return issuer.replace(/\/+$/, "");
  const forwardedProto = req.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const forwardedHost = req.get("x-forwarded-host")?.split(",")[0]?.trim();
  const proto = forwardedProto || req.protocol;
  const host = forwardedHost || req.get("host");
  return `${proto}://${host}`;
};

const isSecureRequest = (req) => {
  if (issuer?.startsWith("https://")) return true;
  const forwardedProto = req.get("x-forwarded-proto")?.split(",")[0]?.trim();
  return (forwardedProto || req.protocol) === "https";
};

const isValidReturnTo = (returnTo, baseUrl) => {
  if (typeof returnTo !== "string" || !returnTo) return false;
  try {
    const parsedReturn = new URL(returnTo);
    const parsedBase = new URL(baseUrl);
    return (
      parsedReturn.origin === parsedBase.origin &&
      parsedReturn.pathname === "/oauth/authorize"
    );
  } catch {
    return false;
  }
};

const redirectToSignin = (req, res) => {
  const baseUrl = getBaseUrl(req);
  const authorizeUrl = `${baseUrl}${req.originalUrl}`;

  const frontendUrl = process.env.FRONTEND_URL || "https://task-manager-frontend-plum-alpha.vercel.app";
  const loginUrl = new URL("/signin.html", frontendUrl);

  loginUrl.searchParams.set("oauth_return", "true");
  loginUrl.searchParams.set("return_to", authorizeUrl);

  return res.redirect(loginUrl.toString());
};

const hash = (value) =>
  crypto.createHash("sha256").update(value).digest("base64url");

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#39;"
  })[c]);

// OAuth clients
await pool.query(`
  CREATE TABLE IF NOT EXISTS oauth_clients (
    client_id TEXT PRIMARY KEY,
    client_name TEXT NOT NULL,
    redirect_uris JSONB NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  )
`);

// Single-use cross-origin -> first-party OAuth session handoff tickets
await pool.query(`
  CREATE TABLE IF NOT EXISTS oauth_session_handoffs (
    ticket_hash TEXT PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_number INT NOT NULL,
    return_to TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  )
`);

// Dynamic Client Registration
router.post("/oauth/register", async (req, res) => {
  try {
    const { client_name, redirect_uris } = req.body;

    if (
      typeof client_name !== "string" ||
      !Array.isArray(redirect_uris) ||
      !redirect_uris.length
    ) {
      return res.status(400).json({ error: "invalid_client_metadata" });
    }

    for (const uri of redirect_uris) {
      const parsed = new URL(uri);

      if (
        parsed.protocol !== "https:" &&
        !(parsed.protocol === "http:" &&
          ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname))
      ) {
        return res.status(400).json({ error: "invalid_redirect_uri" });
      }

      if (parsed.hash) {
        return res.status(400).json({ error: "invalid_redirect_uri" });
      }
    }

    const clientId = crypto.randomUUID();

    await pool.query(
      `INSERT INTO oauth_clients
       (client_id, client_name, redirect_uris)
       VALUES ($1, $2, $3)`,
      [clientId, client_name, JSON.stringify(redirect_uris)]
    );

    res.status(201).json({
      client_id: clientId,
      client_name,
      redirect_uris,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code"],
      response_types: ["code"]
    });

  } catch (error) {
    console.error(error);
    res.status(400).json({ error: "invalid_client_metadata" });
  }
});

// Existing Task Manager JWT -> OAuth browser session (single-use first-party handoff)
router.post("/oauth/session", authMiddleware, async (req, res) => {
  try {
    const returnTo = req.body?.return_to;
    const baseUrl = getBaseUrl(req);
    const csrf = crypto.randomBytes(24).toString("base64url");

    if (returnTo !== undefined) {
      if (!isValidReturnTo(returnTo, baseUrl)) {
        return res.status(400).json({ error: "Invalid return_to URL" });
      }

      const ticket = crypto.randomBytes(32).toString("base64url");

      await pool.query(
        `INSERT INTO oauth_session_handoffs
         (ticket_hash, user_id, token_number, return_to, expires_at)
         VALUES ($1, $2, $3, $4, NOW() + INTERVAL '2 minutes')`,
        [
          hash(ticket),
          req.loginuser.user_id,
          req.loginuser.token_number,
          returnTo
        ]
      );

      const continueUrl = new URL("/oauth/session/continue", baseUrl);
      continueUrl.searchParams.set("ticket", ticket);

      return res.json({
        success: true,
        csrf,
        redirect_url: continueUrl.toString()
      });
    }

    const session = jwt.sign({
      user_id: req.loginuser.user_id,
      token_number: req.loginuser.token_number,
      purpose: "mcp_oauth_session",
      csrf
    }, secret, { expiresIn: "10d" });

    const secure = isSecureRequest(req);

    res.cookie("mcp_oauth_session", session, {
      httpOnly: true,
      secure,
      sameSite: secure ? "none" : "lax",
      path: "/oauth",
      maxAge:  10 * 24 * 60 * 60 * 1000
    });

    res.json({ success: true, csrf });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to create OAuth session" });
  }
});

// Top-level first-party navigation sets mcp_oauth_session cookie and redirects to /oauth/authorize
router.get("/oauth/session/continue", async (req, res) => {
  try {
    const ticket = req.query?.ticket;

    if (typeof ticket !== "string" || !ticket) {
      return res.status(400).send("Missing OAuth session ticket");
    }

    const consumed = await pool.query(
      `UPDATE oauth_session_handoffs
       SET used_at = NOW()
       WHERE ticket_hash = $1
         AND used_at IS NULL
         AND expires_at > NOW()
       RETURNING user_id, token_number, return_to`,
      [hash(ticket)]
    );

    if (!consumed.rowCount) {
      return res.status(401).send("OAuth session expired, please sign in again");
    }

    const { user_id, token_number, return_to } = consumed.rows[0];
    const baseUrl = getBaseUrl(req);

    if (!isValidReturnTo(return_to, baseUrl)) {
      return res.status(400).send("Invalid OAuth return URL");
    }

    const csrf = crypto.randomBytes(24).toString("base64url");

    const session = jwt.sign({
      user_id,
      token_number,
      purpose: "mcp_oauth_session",
      csrf
    }, secret, { expiresIn: "10m" });

    res.cookie("mcp_oauth_session", session, {
      httpOnly: true,
      secure: isSecureRequest(req),
      sameSite: "lax",
      path: "/oauth",
      maxAge: 7 * 24 * 60 * 60 * 1000
    });

    return res.redirect(return_to);
  } catch (error) {
    console.error(error);
    return res.status(500).send("Failed to continue OAuth session");
  }
});

// Authorization endpoint
router.get("/oauth/authorize", async (req, res) => {
  try {
    const {
      client_id,
      redirect_uri,
      response_type,
      code_challenge,
      code_challenge_method,
      scope,
      resource,
      state
    } = req.query;

    if (
      response_type !== "code" ||
      code_challenge_method !== "S256" ||
      typeof code_challenge !== "string" ||
      !/^[A-Za-z0-9_-]{43}$/.test(code_challenge) ||
      typeof resource !== "string" ||
      !scope?.split(" ").includes("tasks:read")
    ) {
      return res.status(400).send("Invalid OAuth request");
    }

    const client = await pool.query(
      "SELECT * FROM oauth_clients WHERE client_id = $1",
      [client_id]
    );

    if (
      !client.rows.length ||
      !client.rows[0].redirect_uris.includes(redirect_uri)
    ) {
      return res.status(400).send("Invalid OAuth client or redirect URI");
    }

    const session = req.cookies?.mcp_oauth_session;

    if (!session) {
      return redirectToSignin(req, res);
    }

    let user;
    try {
      user = jwt.verify(session, secret);
    } catch (err) {
      if (
        err.name === "TokenExpiredError" ||
        err.name === "JsonWebTokenError" ||
        err.name === "NotBeforeError"
      ) {
        res.clearCookie("mcp_oauth_session", { path: "/oauth" });
        return redirectToSignin(req, res);
      }
      throw err;
    }

    if (user.purpose !== "mcp_oauth_session") {
      res.clearCookie("mcp_oauth_session", { path: "/oauth" });
      return redirectToSignin(req, res);
    }

    res.send(`
      <h2>Authorize ${escapeHtml(client.rows[0].client_name)}</h2>
      <p>This application wants permission to access your Task Manager.</p>
      <p>Requested permissions: ${escapeHtml(scope)}</p>
      <form method="POST" action="/oauth/authorize">
        <input type="hidden" name="client_id" value="${escapeHtml(client_id)}">
        <input type="hidden" name="redirect_uri" value="${escapeHtml(redirect_uri)}">
        <input type="hidden" name="code_challenge" value="${escapeHtml(code_challenge)}">
        <input type="hidden" name="scope" value="${escapeHtml(scope)}">
        <input type="hidden" name="resource" value="${escapeHtml(resource)}">
        <input type="hidden" name="state" value="${escapeHtml(state || "")}">
        <input type="hidden" name="csrf" value="${escapeHtml(user.csrf)}">
        <button type="submit">Authorize</button>
      </form>
    `);

  } catch (error) {
    console.error(error);
    res.status(401).send("Authentication required");
  }
});

// User consent -> authorization code
router.post("/oauth/authorize", async (req, res) => {
  try {
    const session = req.cookies?.mcp_oauth_session;

    if (!session) {
      return res.status(401).send("Authentication required");
    }

    const user = jwt.verify(session, secret);

    if (
      user.purpose !== "mcp_oauth_session" ||
      user.csrf !== req.body.csrf
    ) {
      return res.status(403).send("Invalid authorization request");
    }

    const {
      client_id,
      redirect_uri,
      code_challenge,
      scope,
      resource,
      state
    } = req.body;

    if (
      typeof code_challenge !== "string" ||
      !/^[A-Za-z0-9_-]{43}$/.test(code_challenge) ||
      typeof scope !== "string" ||
      !scope.split(" ").includes("tasks:read") ||
      typeof resource !== "string" ||
      !resource
    ) {
      return res.status(400).send("Invalid authorization request");
    }

    const client = await pool.query(
      "SELECT * FROM oauth_clients WHERE client_id = $1",
      [client_id]
    );

    if (
      !client.rows.length ||
      !client.rows[0].redirect_uris.includes(redirect_uri)
    ) {
      return res.status(400).send("Invalid client");
    }

    const code = crypto.randomBytes(32).toString("base64url");

    await pool.query(
      `INSERT INTO oauth_authorization_codes
       (code_hash, user_id, client_id, redirect_uri,
        code_challenge, scope, resource, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,NOW() + INTERVAL '5 minutes')`,
      [
        hash(code),
        user.user_id,
        client_id,
        redirect_uri,
        code_challenge,
        scope,
        resource
      ]
    );

    const callback = new URL(redirect_uri);
    callback.searchParams.set("code", code);

    if (state) callback.searchParams.set("state", state);

    res.redirect(callback.toString());

  } catch (error) {
    console.error(error);
    res.status(400).send("Authorization failed");
  }
});

// Authorization code -> access token
router.post("/oauth/token", async (req, res) => {
  try {
    const {
      grant_type,
      code,
      client_id,
      redirect_uri,
      code_verifier,
      resource
    } = req.body;

    if (
      grant_type !== "authorization_code" ||
      typeof code !== "string" ||
      typeof code_verifier !== "string" ||
      !/^[A-Za-z0-9._~-]{43,128}$/.test(code_verifier)
    ) {
      return res.status(400).json({ error: "invalid_request" });
    }

    const result = await pool.query(
      `SELECT * FROM oauth_authorization_codes
       WHERE code_hash = $1 AND expires_at > NOW()
       AND used_at IS NULL`,
      [hash(code)]
    );

    if (!result.rows.length) {
      return res.status(400).json({ error: "invalid_grant" });
    }

    const auth = result.rows[0];

    if (
      auth.client_id !== client_id ||
      auth.redirect_uri !== redirect_uri ||
      (resource !== undefined && auth.resource !== resource) ||
      hash(code_verifier) !== auth.code_challenge
    ) {
      return res.status(400).json({ error: "invalid_grant" });
    }

    const consumed = await pool.query(
      `UPDATE oauth_authorization_codes
       SET used_at = NOW()
       WHERE code_hash = $1 AND used_at IS NULL
       AND expires_at > NOW()
       RETURNING user_id`,
      [hash(code)]
    );

    if (!consumed.rowCount) {
      return res.status(400).json({ error: "invalid_grant" });
    }

    const dbUser = await pool.query(
      "SELECT token_number FROM users WHERE id = $1",
      [auth.user_id]
    );

    if (!dbUser.rows.length) {
      return res.status(400).json({ error: "invalid_grant" });
    }

    const accessToken = jwt.sign({
      user_id: auth.user_id,
      token_number: dbUser.rows[0].token_number,
      scope: auth.scope,
      aud: auth.resource
    }, secret, { expiresIn: "15m" });

    res.json({
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: 900,
      scope: auth.scope
    });

  } catch (error) {
    console.error(error);
    res.status(400).json({ error: "invalid_grant" });
  }
});

// OAuth Authorization Server metadata
router.get("/.well-known/oauth-authorization-server", (req, res) => {
    console.log("OAUTH DISCOVERY HIT");
  const base = getBaseUrl(req);

  res.json({
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/oauth/token`,
    registration_endpoint: `${base}/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"]
  });
});
// OAuth Protected Resource metadata
router.get("/.well-known/oauth-protected-resource", (req, res) => {
  const base = getBaseUrl(req);

  res.json({
    resource: `${base}/mcp`,
    authorization_servers: [base],
    scopes_supported: ["tasks:read"],
    bearer_methods_supported: ["header"]
  });
});

export default router;