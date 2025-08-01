// Simple Logging Middleware for Analytics
function analyticsLogger(req: express.Request, res: express.Response, next: express.NextFunction) {
  const logEntry = {
    method: req.method,
    path: req.originalUrl,
    ip: req.ip || "",
    timestamp: new Date().toISOString()
  };
  console.log("[Analytics]", JSON.stringify(logEntry));
  next();
}
import express from "express";
import swaggerUi from "swagger-ui-express";
import swaggerJSDoc from "swagger-jsdoc";
import { MikroORM, EntityManager } from "@mikro-orm/core";
import { PostgreSqlDriver } from "@mikro-orm/postgresql";


const app = express();
app.use(express.json());

// Swagger setup
const swaggerDefinition = {
  openapi: "3.0.0",
  info: {
    title: "Hellobook Analytics API",
    version: "1.0.0",
    description: "API documentation for analytics endpoints."
  },
  servers: [
    { url: "http://localhost:3000", description: "Local server" }
  ]
};

const swaggerOptions = {
  swaggerDefinition,
  apis: [__filename], // You can add more files for endpoint annotation
};

const swaggerSpec = swaggerJSDoc(swaggerOptions);
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// Simple API Key Authentication Middleware
const API_KEY = process.env.ANALYTICS_API_KEY || "test-api-key";
function requireApiKey(req: express.Request, res: express.Response, next: express.NextFunction) {
  const key = req.headers["x-api-key"];
  if (key !== API_KEY) {
    return res.status(401).json({ error: "Unauthorized: Invalid API key" });
  }
  next();
}

// Simple Rate Limiting Middleware (per IP, 60 requests/minute)
const rateLimitWindowMs = 60 * 1000;
const rateLimitMax = 60;
const rateLimitMap = new Map<string, { count: number, start: number }>();
function rateLimiter(req: express.Request, res: express.Response, next: express.NextFunction) {
  const ip = req.ip || "";
  const now = Date.now();
  let entry = rateLimitMap.get(ip);
  if (!entry || now - entry.start > rateLimitWindowMs) {
    entry = { count: 1, start: now };
    rateLimitMap.set(ip, entry);
  } else {
    entry.count++;
    if (entry.count > rateLimitMax) {
      return res.status(429).json({ error: "Rate limit exceeded. Try again later." });
    }
  }
  next();
}

let em: EntityManager<PostgreSqlDriver>;

MikroORM.init({
  dbName: "aria_finance",
  host: "localhost",
  port: 5432,
  user: "postgres",
  password: "",
  driver: PostgreSqlDriver,
  entities: [__dirname + "/models/*.ts"],
}).then((orm) => {
  em = orm.em as EntityManager<PostgreSqlDriver>;
  // Organization Account Type Summary Endpoint
  app.get("/analytics/organization_account_type_summary", async (req, res) => {
    const { org_id } = req.query;
    if (!org_id) {
      return res.status(400).json({ error: "org_id is required" });
    }
    const result = await em.getConnection().execute("SELECT * FROM organization_account_type_summary WHERE organization_id = ?", [org_id]);
    res.json(result);
  });

  // Organization Account Trend Endpoint
  app.get("/analytics/organization_account_trend", async (req, res) => {
    const { org_id, account_id } = req.query;
    if (!org_id || !account_id) {
      return res.status(400).json({ error: "org_id and account_id are required" });
    }
    const result = await em.getConnection().execute("SELECT * FROM organization_account_trend WHERE organization_id = ? AND account_id = ? ORDER BY month ASC", [org_id, account_id]);
    res.json(result);
  });
  // Organization Asset Breakdown by Account Endpoint
  app.get("/analytics/organization_asset_breakdown_by_account", async (req, res) => {
    const { org_id } = req.query;
    if (!org_id) {
      return res.status(400).json({ error: "org_id is required" });
    }
    const result = await em.getConnection().execute("SELECT * FROM organization_asset_breakdown WHERE organization_id = ?", [org_id]);
    res.json(result);
  });

  // Organization Liability Breakdown by Account Endpoint
  app.get("/analytics/organization_liability_breakdown_by_account", async (req, res) => {
    const { org_id } = req.query;
    if (!org_id) {
      return res.status(400).json({ error: "org_id is required" });
    }
    const result = await em.getConnection().execute("SELECT * FROM organization_liability_breakdown WHERE organization_id = ?", [org_id]);
    res.json(result);
  });
  // Organization Cash Position Endpoint
  app.get("/analytics/organization_cash_position", async (req, res) => {
    const { org_id } = req.query;
    if (!org_id) {
      return res.status(400).json({ error: "org_id is required" });
    }
    const result = await em.getConnection().execute("SELECT * FROM organization_cash_position WHERE organization_id = ?", [org_id]);
    res.json(result);
  });

  // Organization Net Worth Endpoint
  app.get("/analytics/organization_net_worth", async (req, res) => {
    const { org_id } = req.query;
    if (!org_id) {
      return res.status(400).json({ error: "org_id is required" });
    }
    const result = await em.getConnection().execute("SELECT * FROM organization_net_worth WHERE organization_id = ?", [org_id]);
    res.json(result);
  });

  // Organization Expense Breakdown by Account Endpoint
  app.get("/analytics/organization_expense_breakdown_by_account", async (req, res) => {
    const { org_id } = req.query;
    if (!org_id) {
      return res.status(400).json({ error: "org_id is required" });
    }
    const result = await em.getConnection().execute("SELECT * FROM organization_expense_breakdown WHERE organization_id = ?", [org_id]);
    res.json(result);
  });

  // Organization Revenue Breakdown by Account Endpoint
  app.get("/analytics/organization_revenue_breakdown_by_account", async (req, res) => {
    const { org_id } = req.query;
    if (!org_id) {
      return res.status(400).json({ error: "org_id is required" });
    }
    const result = await em.getConnection().execute("SELECT * FROM organization_revenue_breakdown WHERE organization_id = ?", [org_id]);
    res.json(result);
  });

  // Anomaly Detection: Unusual Transactions
  app.get("/analytics/organization_anomaly_transactions", async (req, res) => {
    const { org_id } = req.query;
    if (!org_id) {
      return res.status(400).json({ error: "org_id is required" });
    }
    // Example: Use a view or function that flags anomalies
    // Replace with your actual anomaly detection logic or view
    const sql = "SELECT * FROM organization_anomaly_transactions WHERE organization_id = ?";
    const result = await em.getConnection().execute(sql, [org_id]);
    res.json(result);
  });

  // Anomaly Detection: Outlier Expenses
  app.get("/analytics/organization_outlier_expenses", async (req, res) => {
    const { org_id, month, year } = req.query;
    if (!org_id || !month || !year) {
      return res.status(400).json({ error: "org_id, month, and year are required" });
    }
    // Example: Use a view or function that identifies outlier expenses
    // Replace with your actual outlier detection logic or view
    const sql = "SELECT * FROM organization_outlier_expenses WHERE organization_id = ? AND month = ? AND year = ?";
    const result = await em.getConnection().execute(sql, [org_id, month, year]);
    res.json(result);
  });

  // Anomaly Detection: Revenue Spikes
  app.get("/analytics/organization_revenue_spikes", async (req, res) => {
    const { org_id, month, year } = req.query;
    if (!org_id || !month || !year) {
      return res.status(400).json({ error: "org_id, month, and year are required" });
    }
    // Example: Use a view or function that identifies revenue spikes
    // Replace with your actual spike detection logic or view
    const sql = "SELECT * FROM organization_revenue_spikes WHERE organization_id = ? AND month = ? AND year = ?";
    const result = await em.getConnection().execute(sql, [org_id, month, year]);
    res.json(result);
  });
  // Organization Summary Endpoint
  app.get("/analytics/organization_summary", async (req, res) => {
    const { org_id } = req.query;
    if (!org_id) {
      return res.status(400).json({ error: "org_id is required" });
    }
    // Example: Use organization_summary view for snapshot
    const result = await em.getConnection().execute("SELECT * FROM organization_summary WHERE organization_id = ?", [org_id]);
    res.json(result);
  });

  // Organization Account Balances Endpoint
  app.get("/analytics/organization_account_balances", async (req, res) => {
    const { org_id } = req.query;
    if (!org_id) {
      return res.status(400).json({ error: "org_id is required" });
    }
    // Example: Use org_account_balances view for all account balances
    const result = await em.getConnection().execute("SELECT * FROM org_account_balances WHERE organization_id = ?", [org_id]);
    res.json(result);
  });
  // Chart of Accounts update and delete
app.put("/chart_of_accounts/:id", async (req, res) => {
    const { organization_id, account_name, account_type } = req.body;
    if (!organization_id || !account_name || !account_type) {
      return res.status(400).json({ error: "organization_id, account_name, and account_type are required" });
    }
    const result = await em.getConnection().execute('UPDATE chart_of_accounts SET organization_id = ?, account_name = ?, account_type = ? WHERE id = ? RETURNING *', [organization_id, account_name, account_type, req.params.id]);
    res.json(result[0]);
  });
app.delete("/chart_of_accounts/:id", async (req, res) => {
    await em.getConnection().execute('DELETE FROM chart_of_accounts WHERE id = ?', [req.params.id]);
    res.json({ deleted: true });
  });

  // Bank Transactions update and delete
app.put("/bank_transactions/:id", async (req, res) => {
    const { organization_id, bank_account_id, date, amount } = req.body;
    if (!organization_id || !bank_account_id || !date || !amount) {
      return res.status(400).json({ error: "organization_id, bank_account_id, date, and amount are required" });
    }
    const result = await em.getConnection().execute('UPDATE bank_transactions SET organization_id = ?, bank_account_id = ?, date = ?, amount = ? WHERE id = ? RETURNING *', [organization_id, bank_account_id, date, amount, req.params.id]);
    res.json(result[0]);
  });
app.delete("/bank_transactions/:id", async (req, res) => {
    await em.getConnection().execute('DELETE FROM bank_transactions WHERE id = ?', [req.params.id]);
    res.json({ deleted: true });
  });

  // General Ledger Entries update and delete
app.put("/general_ledger_entries/:id", async (req, res) => {
    const { organization_id, date, description, created_by } = req.body;
    if (!organization_id || !date || !description || !created_by) {
      return res.status(400).json({ error: "organization_id, date, description, and created_by are required" });
    }
    const result = await em.getConnection().execute('UPDATE general_ledger_entries SET organization_id = ?, date = ?, description = ?, created_by = ? WHERE id = ? RETURNING *', [organization_id, date, description, created_by, req.params.id]);
    res.json(result[0]);
  });
app.delete("/general_ledger_entries/:id", async (req, res) => {
    await em.getConnection().execute('DELETE FROM general_ledger_entries WHERE id = ?', [req.params.id]);
    res.json({ deleted: true });
  });

  // General Ledger Lines update and delete
app.put("/general_ledger_lines/:id", async (req, res) => {
    const { entry_id, account_id } = req.body;
    if (!entry_id || !account_id) {
      return res.status(400).json({ error: "entry_id and account_id are required" });
    }
    const result = await em.getConnection().execute('UPDATE general_ledger_lines SET entry_id = ?, account_id = ? WHERE id = ? RETURNING *', [entry_id, account_id, req.params.id]);
    res.json(result[0]);
  });
app.delete("/general_ledger_lines/:id", async (req, res) => {
    await em.getConnection().execute('DELETE FROM general_ledger_lines WHERE id = ?', [req.params.id]);
    res.json({ deleted: true });
  });

  // Organizations update and delete
app.put("/organizations/:id", async (req, res) => {
    await em.getConnection().execute('UPDATE organizations SET name = ? WHERE id = ? RETURNING *', [req.body.name, req.params.id]);
    const updated = await em.getConnection().execute('SELECT * FROM organizations WHERE id = ?', [req.params.id]);
    res.json(updated[0]);
  });
app.delete("/organizations/:id", async (req, res) => {
    await em.getConnection().execute('DELETE FROM organizations WHERE id = ?', [req.params.id]);
    res.json({ deleted: true });
  });

  // Users update and delete
app.put("/users/:id", async (req, res) => {
    await em.getConnection().execute('UPDATE users SET name = ? WHERE id = ? RETURNING *', [req.body.name, req.params.id]);
    const updated = await em.getConnection().execute('SELECT * FROM users WHERE id = ?', [req.params.id]);
    res.json(updated[0]);
  });
app.delete("/users/:id", async (req, res) => {
    await em.getConnection().execute('DELETE FROM users WHERE id = ?', [req.params.id]);
    res.json({ deleted: true });
  });
  // Chart of Accounts endpoints
app.get("/chart_of_accounts", async (req, res) => {
    const accounts = await em.getConnection().execute('SELECT * FROM chart_of_accounts');
    res.json(accounts);
  });

app.post("/chart_of_accounts", async (req, res) => {
    const { organization_id, account_name, account_type } = req.body;
    if (!organization_id || !account_name || !account_type) {
      return res.status(400).json({ error: "organization_id, account_name, and account_type are required" });
    }
    // For inserts, use native query
    const result = await em.getConnection().execute('INSERT INTO chart_of_accounts (organization_id, account_name, account_type) VALUES (?, ?, ?) RETURNING *', [organization_id, account_name, account_type]);
    res.json(result[0]);
  });

  // Bank Transactions endpoints
app.get("/bank_transactions", async (req, res) => {
    const txs = await em.getConnection().execute('SELECT * FROM bank_transactions');
    res.json(txs);
  });

app.post("/bank_transactions", async (req, res) => {
    const { organization_id, bank_account_id, date, amount } = req.body;
    if (!organization_id || !bank_account_id || !date || !amount) {
      return res.status(400).json({ error: "organization_id, bank_account_id, date, and amount are required" });
    }
    const result = await em.getConnection().execute('INSERT INTO bank_transactions (organization_id, bank_account_id, date, amount) VALUES (?, ?, ?, ?) RETURNING *', [organization_id, bank_account_id, date, amount]);
    res.json(result[0]);
  });

  // General Ledger Entries endpoints
app.get("/general_ledger_entries", async (req, res) => {
    const entries = await em.getConnection().execute('SELECT * FROM general_ledger_entries');
    res.json(entries);
  });

app.post("/general_ledger_entries", async (req, res) => {
    const { organization_id, date, description, created_by } = req.body;
    if (!organization_id || !date || !description || !created_by) {
      return res.status(400).json({ error: "organization_id, date, description, and created_by are required" });
    }
    const result = await em.getConnection().execute('INSERT INTO general_ledger_entries (organization_id, date, description, created_by) VALUES (?, ?, ?, ?) RETURNING *', [organization_id, date, description, created_by]);
    res.json(result[0]);
  });

  // General Ledger Lines endpoints
app.get("/general_ledger_lines", async (req, res) => {
    const lines = await em.getConnection().execute('SELECT * FROM general_ledger_lines');
    res.json(lines);
  });

app.post("/general_ledger_lines", async (req, res) => {
    const { entry_id, account_id } = req.body;
    if (!entry_id || !account_id) {
      return res.status(400).json({ error: "entry_id and account_id are required" });
    }
    const result = await em.getConnection().execute('INSERT INTO general_ledger_lines (entry_id, account_id) VALUES (?, ?) RETURNING *', [entry_id, account_id]);
    res.json(result[0]);
  });
app.get("/organizations", async (req, res) => {
    const orgs = await em.getConnection().execute('SELECT * FROM organizations');
    res.json(orgs);
  });

app.post("/organizations", async (req, res) => {
    const { name } = req.body;
    if (!name) {
      return res.status(400).json({ error: "name is required" });
    }
    const result = await em.getConnection().execute('INSERT INTO organizations (name) VALUES (?) RETURNING *', [name]);
    res.json(result[0]);
});

app.get("/users", async (req, res) => {
    const users = await em.getConnection().execute('SELECT * FROM users');
    res.json(users);
  });

app.post("/users", async (req, res) => {
    const { name, organization_id, email } = req.body;
    if (!name || !organization_id || !email) {
      return res.status(400).json({ error: "name, organization_id, and email are required" });
    }
    const result = await em.getConnection().execute('INSERT INTO users (name, organization_id, email) VALUES (?, ?, ?) RETURNING *', [name, organization_id, email]);
    res.json(result[0]);
  });

  app.listen(3000, () => {
    console.log("Server running on port 3000");
  });
  // Advanced Analytics Endpoints
  // Apply logging, API key, and rate limiting middleware to all analytics endpoints
  app.use("/analytics", analyticsLogger, requireApiKey, rateLimiter);
  // Organization Monthly Net Worth Trend
  app.get("/analytics/organization_monthly_net_worth_trend", async (req, res) => {
    const result = await em.getConnection().execute("SELECT * FROM organization_monthly_net_worth_trend");
    res.json(result);
  });

  // Organization Monthly Expense by Account Type
  app.get("/analytics/organization_monthly_expense_by_type", async (req, res) => {
    const result = await em.getConnection().execute("SELECT * FROM organization_monthly_expense_by_type");
    res.json(result);
  });

  // Organization Monthly Revenue by Account Type
  app.get("/analytics/organization_monthly_revenue_by_type", async (req, res) => {
    const result = await em.getConnection().execute("SELECT * FROM organization_monthly_revenue_by_type");
    res.json(result);
  });

  // Organization Top 5 Revenue Accounts by Month
  app.get("/analytics/organization_monthly_top_revenue_accounts", async (req, res) => {
    const result = await em.getConnection().execute("SELECT * FROM organization_monthly_top_revenue_accounts");
    res.json(result);
  });

  // Organization Asset/Liability Trend by Month
  app.get("/analytics/organization_monthly_asset_liability_trend", async (req, res) => {
    const result = await em.getConnection().execute("SELECT * FROM organization_monthly_asset_liability_trend");
    res.json(result);
  });

  // Organization Monthly Cash Position Trend
  app.get("/analytics/organization_monthly_cash_position_trend", async (req, res) => {
    // Optional: org_id, start_date, end_date as query params
    const { org_id, start_date, end_date } = req.query;
    let sql = "SELECT * FROM get_organization_monthly_cash_position($1, $2, $3)";
    if (!org_id || !start_date || !end_date) {
      return res.status(400).json({ error: "org_id, start_date, and end_date are required" });
    }
    const result = await em.getConnection().execute(sql, [org_id, start_date, end_date]);
    res.json(result);
  });

  // Organization Yearly Summary
  app.get("/analytics/organization_yearly_summary", async (req, res) => {
    const result = await em.getConnection().execute("SELECT * FROM organization_yearly_summary");
    res.json(result);
  });

  // Organization Cash Flow Statement
  app.get("/analytics/organization_cash_flow_statement", async (req, res) => {
    const result = await em.getConnection().execute("SELECT * FROM cash_flow_statement");
    res.json(result);
  });

  // Organization Expense Breakdown
  app.get("/analytics/organization_expense_breakdown", async (req, res) => {
    const result = await em.getConnection().execute("SELECT * FROM organization_expense_breakdown");
    res.json(result);
  });

  // Organization Revenue Breakdown
  app.get("/analytics/organization_revenue_breakdown", async (req, res) => {
    const result = await em.getConnection().execute("SELECT * FROM organization_revenue_breakdown");
    res.json(result);
  });

  // Organization Yearly Net Income Trend
  app.get("/analytics/organization_yearly_net_income_trend", async (req, res) => {
    const result = await em.getConnection().execute("SELECT * FROM monthly_trends");
    res.json(result);
  });

  // Top Expense Accounts
  app.get("/analytics/top_expense_accounts", async (req, res) => {
    const { org_id, month, year } = req.query;
    if (!org_id || !month || !year) {
      return res.status(400).json({ error: "org_id, month, and year are required" });
    }
    const sql = "SELECT * FROM get_top_expense_accounts($1, $2, $3)";
    const result = await em.getConnection().execute(sql, [org_id, month, year]);
    res.json(result);
  });

  // Organization Equity Trend
  app.get("/analytics/organization_equity_trend", async (req, res) => {
    const { org_id } = req.query;
    if (!org_id) {
      return res.status(400).json({ error: "org_id is required" });
    }
    const sql = "SELECT * FROM get_organization_equity_trend($1)";
    const result = await em.getConnection().execute(sql, [org_id]);
    res.json(result);
  });

  // Predictive Analytics: Forecasted Cash Flow
  app.get("/analytics/forecasted_cash_flow", async (req, res) => {
    const { org_id, months_ahead } = req.query;
    if (!org_id || !months_ahead) {
      return res.status(400).json({ error: "org_id and months_ahead are required" });
    }
    // Example: Use historical monthly cash flow to forecast
    const sql = "SELECT * FROM organization_monthly_cash_flow WHERE organization_id = $1 ORDER BY month DESC LIMIT 12";
    const history = await em.getConnection().execute(sql, [org_id]);
    // Simple forecast: average monthly cash flow * months_ahead
    const avg = history.length ? history.reduce((sum: number, r: any) => sum + Number(r.cash_flow), 0) / history.length : 0;
    res.json({ org_id, months_ahead, forecasted_cash_flow: avg * Number(months_ahead) });
  });

  // Predictive Analytics: Forecasted Net Income
  app.get("/analytics/forecasted_net_income", async (req, res) => {
    const { org_id, months_ahead } = req.query;
    if (!org_id || !months_ahead) {
      return res.status(400).json({ error: "org_id and months_ahead are required" });
    }
    const sql = "SELECT * FROM monthly_trends WHERE organization_id = $1 ORDER BY month DESC LIMIT 12";
    const history = await em.getConnection().execute(sql, [org_id]);
    const avg = history.length ? history.reduce((sum: number, r: any) => sum + Number(r.net_income), 0) / history.length : 0;
    res.json({ org_id, months_ahead, forecasted_net_income: avg * Number(months_ahead) });
  });

  // Predictive Analytics: Forecasted Top Expense Accounts
  app.get("/analytics/forecasted_top_expense_accounts", async (req, res) => {
    const { org_id, months_ahead } = req.query;
    if (!org_id || !months_ahead) {
      return res.status(400).json({ error: "org_id and months_ahead are required" });
    }
    const sql = "SELECT account_id, AVG(amount) as avg_monthly_expense FROM organization_expense_breakdown WHERE organization_id = $1 GROUP BY account_id ORDER BY avg_monthly_expense DESC LIMIT 5";
    const topAccounts = await em.getConnection().execute(sql, [org_id]);
    topAccounts.forEach((acc: any) => acc.forecasted_expense = Number(acc.avg_monthly_expense) * Number(months_ahead));
    res.json({ org_id, months_ahead, forecasted_top_expense_accounts: topAccounts });
  });

  // Business Intelligence: Financial Health Score
  app.get("/analytics/financial_health_score", async (req, res) => {
    const { org_id } = req.query;
    if (!org_id) {
      return res.status(400).json({ error: "org_id is required" });
    }
    // Example: Use net income, cash position, and equity trend
    const netIncomeSql = "SELECT SUM(net_income) as total_net_income FROM monthly_trends WHERE organization_id = $1";
    const cashSql = "SELECT SUM(cash_position) as total_cash FROM organization_cash_position WHERE organization_id = $1";
    const equitySql = "SELECT SUM(equity) as total_equity FROM organization_net_worth WHERE organization_id = $1";
    const [netIncome] = await em.getConnection().execute(netIncomeSql, [org_id]);
    const [cash] = await em.getConnection().execute(cashSql, [org_id]);
    const [equity] = await em.getConnection().execute(equitySql, [org_id]);
    // Simple scoring: weighted sum
    const score = (Number(netIncome?.total_net_income || 0) * 0.4) + (Number(cash?.total_cash || 0) * 0.3) + (Number(equity?.total_equity || 0) * 0.3);
    res.json({ org_id, financial_health_score: score });
  });

  // Custom SQL Analytics Endpoint
  app.post("/analytics/custom_query", async (req, res) => {
    const { sql, params } = req.body;
    if (!sql) {
      return res.status(400).json({ error: "SQL query is required" });
    }
    try {
      const result = await em.getConnection().execute(sql, params || []);
      res.json(result);
    } catch (err) {
      let message = "Unknown error";
      if (err instanceof Error) message = err.message;
      res.status(400).json({ error: "Invalid query", details: message });
    }
  });

  // Organization Risk Metrics Endpoint
  app.get("/analytics/organization_risk_metrics", async (req, res) => {
    const { org_id } = req.query;
    if (!org_id) {
      return res.status(400).json({ error: "org_id is required" });
    }
    // Example: Calculate liquidity ratio, debt-to-equity, current ratio
    // These require relevant views/functions in your DB
    const liquiditySql = "SELECT (SUM(current_assets)/NULLIF(SUM(current_liabilities),0)) AS liquidity_ratio FROM balance_sheet WHERE organization_id = $1";
    const debtEquitySql = "SELECT (SUM(total_liabilities)/NULLIF(SUM(equity),0)) AS debt_to_equity FROM balance_sheet WHERE organization_id = $1";
    const currentRatioSql = "SELECT (SUM(current_assets)/NULLIF(SUM(current_liabilities),0)) AS current_ratio FROM balance_sheet WHERE organization_id = $1";
    const [liquidity] = await em.getConnection().execute(liquiditySql, [org_id]);
    const [debtEquity] = await em.getConnection().execute(debtEquitySql, [org_id]);
    const [currentRatio] = await em.getConnection().execute(currentRatioSql, [org_id]);
    res.json({
      org_id,
      liquidity_ratio: liquidity?.liquidity_ratio ?? null,
      debt_to_equity: debtEquity?.debt_to_equity ?? null,
      current_ratio: currentRatio?.current_ratio ?? null
    });
  });

  // Analytics Export as CSV Endpoint
  app.post("/analytics/export_csv", async (req, res) => {
    const { sql, params, filename } = req.body;
    if (!sql) {
      return res.status(400).json({ error: "SQL query is required" });
    }
    try {
      const result = await em.getConnection().execute(sql, params || []);
      if (!Array.isArray(result) || result.length === 0) {
        return res.status(404).json({ error: "No data found" });
      }
      // Convert result to CSV
      const fields = Object.keys(result[0]);
      const csvRows = [fields.join(",")];
      result.forEach((row: any) => {
        csvRows.push(fields.map(f => JSON.stringify(row[f] ?? "")).join(","));
      });
      const csv = csvRows.join("\n");
      res.setHeader("Content-Type", "text/csv");
      res.setHeader("Content-Disposition", `attachment; filename=${filename || "analytics.csv"}`);
      res.send(csv);
    } catch (err) {
      let message = "Unknown error";
      if (err instanceof Error) message = err.message;
      res.status(400).json({ error: "Invalid query", details: message });
    }
  });

  // Scheduled Analytics Reporting Stub
  app.post("/analytics/schedule_report", async (req, res) => {
    const { org_id, report_type, schedule } = req.body;
    if (!org_id || !report_type || !schedule) {
      return res.status(400).json({ error: "org_id, report_type, and schedule are required" });
    }
    // Stub: In production, integrate with a job scheduler (e.g., cron, Bull, Agenda)
    // For now, just acknowledge the request
    res.json({
      message: "Report scheduled",
      org_id,
      report_type,
      schedule
    });
  });

  // External ML/BI Integration Stub
  app.post("/analytics/external_integration", async (req, res) => {
    const { org_id, service, payload } = req.body;
    if (!org_id || !service || !payload) {
      return res.status(400).json({ error: "org_id, service, and payload are required" });
    }
    // Stub: In production, call external ML/BI service API
    // For now, just acknowledge the request
    res.json({
      message: "External integration request received",
      org_id,
      service,
      payload
    });
  });

  // API Documentation Endpoint
  app.get("/analytics/docs", (req, res) => {
    res.json({
      endpoints: [
        "/analytics/organization_monthly_net_worth_trend",
        "/analytics/organization_monthly_expense_by_type",
        "/analytics/organization_monthly_revenue_by_type",
        "/analytics/organization_monthly_top_revenue_accounts",
        "/analytics/organization_monthly_asset_liability_trend",
        "/analytics/organization_monthly_cash_position_trend",
        "/analytics/organization_yearly_summary",
        "/analytics/organization_cash_flow_statement",
        "/analytics/organization_expense_breakdown",
        "/analytics/organization_revenue_breakdown",
        "/analytics/organization_yearly_net_income_trend",
        "/analytics/top_expense_accounts",
        "/analytics/organization_equity_trend",
        "/analytics/forecasted_cash_flow",
        "/analytics/forecasted_net_income",
        "/analytics/forecasted_top_expense_accounts",
        "/analytics/financial_health_score",
        "/analytics/custom_query",
        "/analytics/organization_risk_metrics",
        "/analytics/export_csv",
        "/analytics/schedule_report",
        "/analytics/external_integration",
        "/analytics/organization_anomaly_transactions",
        "/analytics/organization_outlier_expenses",
        "/analytics/organization_revenue_spikes",
        "/analytics/list_report_types",
        "/analytics/health"
      ]
    });
  });

  // List Available Analytics/Report Types Endpoint
  app.get("/analytics/list_report_types", (req, res) => {
    res.json({
      report_types: [
        "monthly_net_worth_trend",
        "monthly_expense_by_type",
        "monthly_revenue_by_type",
        "monthly_top_revenue_accounts",
        "monthly_asset_liability_trend",
        "monthly_cash_position_trend",
        "yearly_summary",
        "cash_flow_statement",
        "expense_breakdown",
        "revenue_breakdown",
        "yearly_net_income_trend",
        "top_expense_accounts",
        "equity_trend",
        "forecasted_cash_flow",
        "forecasted_net_income",
        "forecasted_top_expense_accounts",
        "financial_health_score",
        "risk_metrics",
        "anomaly_transactions",
        "outlier_expenses",
        "revenue_spikes"
      ]
    });
  });

  // Health Check Endpoint
  app.get("/analytics/health", (req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });
});

export { app };
