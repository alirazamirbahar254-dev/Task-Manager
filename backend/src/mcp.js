import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { z } from "zod";
import jwt from "jsonwebtoken";
import pool from "./db.js";

// Add user_id to existing MCP tasks table
await pool.query(`
  ALTER TABLE mcp_tasks
  ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE CASCADE
`);
await pool.query(`
  CREATE TABLE IF NOT EXISTS oauth_authorization_codes (
    code_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    client_id TEXT NOT NULL,
    redirect_uri TEXT NOT NULL,
    code_challenge TEXT NOT NULL,
    scope TEXT NOT NULL,
    resource TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  )
`);

// Verify existing Task Manager JWT
const verifyToken = async (req, bearerToken) => {
  if (!bearerToken) return undefined;

  try {
    const decode = jwt.verify(bearerToken, process.env.JWT_SECRET);

    const user = await pool.query(
      "SELECT token_number FROM users WHERE id = $1",
      [decode.user_id]
    );

    if (!user.rows.length) return undefined;

    if (
      String(user.rows[0].token_number) !==
      String(decode.token_number)
    ) {
      return undefined;
    }

    return {
      token: bearerToken,
      clientId: String(decode.user_id),
      scopes: ["tasks:read", "tasks:write"],
      extra: {
        userId: decode.user_id
      }
    };
  } catch {
    return undefined;
  }
};

const handler = createMcpHandler((server) => {

  server.registerTool(
    "create_task",
    {
      description: "Create a task",
      inputSchema: z.object({
        title: z.string(),
        description: z.string().optional(),
        columnid: z.string().default("box2")
      })
    },
    async ({ title, description, columnid }, ctx) => {
      const userId = ctx.http?.authInfo?.extra?.userId;

if (!userId) {
  throw new Error("User authentication required");
}

      const result = await pool.query(
        `INSERT INTO mcp_tasks
         (title, description, columnid, user_id)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [title, description || "", columnid, userId]
      );

      return {
        content: [{
          type: "text",
          text: JSON.stringify(result.rows[0])
        }]
      };
    }
  );

  server.registerTool(
    "get_tasks",
    { description: "Get user's tasks" },
    async (_, ctx) => {
      const userId = ctx.http?.authInfo?.extra?.userId;

if (!userId) {
  throw new Error("User authentication required");
}

      const result = await pool.query(
        "SELECT * FROM mcp_tasks WHERE user_id = $1 ORDER BY id DESC",
        [userId]
      );

      return {
        content: [{
          type: "text",
          text: JSON.stringify(result.rows)
        }]
      };
    }
  );

  server.registerTool(
    "update_task",
    {
      description: "Update a task",
      inputSchema: z.object({
        id: z.number().int(),
        title: z.string().optional(),
        description: z.string().optional(),
        columnid: z.string().optional(),
        completed: z.boolean().optional()
      })
    },
    async ({ id, ...fields }, ctx) => {
      const userId = ctx.http?.authInfo?.extra?.userId;

if (!userId) {
  throw new Error("User authentication required");
}

      const updates = Object.entries(fields).filter(
        ([, value]) => value !== undefined
      );

      if (!updates.length) {
        throw new Error("No fields to update");
      }

      const values = updates.map(([, value]) => value);

      const setClause = updates
        .map(([key], index) => `${key} = $${index + 1}`)
        .join(", ");

      values.push(id, userId);

      const result = await pool.query(
        `UPDATE mcp_tasks SET ${setClause}
         WHERE id = $${values.length - 1}
         AND user_id = $${values.length}
         RETURNING *`,
        values
      );

      return {
        content: [{
          type: "text",
          text: JSON.stringify(result.rows[0] || "Task not found")
        }]
      };
    }
  );

  server.registerTool(
    "delete_task",
    {
      description: "Delete a task",
      inputSchema: z.object({
        id: z.number().int()
      })
    },
    async ({ id }, ctx) => {
      const userId = ctx.http?.authInfo?.extra?.userId;

if (!userId) {
  throw new Error("User authentication required");
}

      const result = await pool.query(
        `DELETE FROM mcp_tasks
         WHERE id = $1 AND user_id = $2
         RETURNING *`,
        [id, userId]
      );

      return {
        content: [{
          type: "text",
          text: result.rowCount ? "Task deleted" : "Task not found"
        }]
      };
    }
  );

});

const authHandler = withMcpAuth(handler, verifyToken, {
  required: true,
  requiredScopes: ["tasks:read"],
  resourceMetadataPath: "/.well-known/oauth-protected-resource"
});

export default authHandler;