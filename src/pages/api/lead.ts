import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";

export const prerender = false;

const DEFAULT_LARK_APP_TOKEN = "MuzqbMSB3a3nt0sZR6bllTNcgxd";
const DEFAULT_LARK_API_BASE = "https://open.larksuite.com/open-apis";

interface LeadPayload {
  event?: string;
  company?: string;
  email?: string;
  phone?: string;
  country?: string;
  product?: string;
  volume?: string;
  notes?: string;
  pageUrl?: string;
  language?: string;
  timezone?: string;
  timestamp?: string;
  userAgent?: string;
}

interface EnvBindings {
  DB?: D1Database;
  LARK_WEBHOOK_URL?: string;
  PUBLIC_LEAD_WEBHOOK_URL?: string;
  LARK_APP_ID?: string;
  LARK_APP_SECRET?: string;
  App_ID?: string;
  App_Secret?: string;
  LARK_APP_TOKEN?: string;
  LARK_TABLE_ID?: string;
  LARK_API_BASE?: string;
}

interface LarkField {
  field_id: string;
  field_name: string;
  type: number;
}

function normalizeStr(val: unknown, maxLen = 500): string {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, maxLen);
}

function normalizeKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function buildSmartLarkFields(
  schemaFields: LarkField[],
  lead: Required<
    Pick<
      LeadPayload,
      | "event"
      | "company"
      | "email"
      | "phone"
      | "country"
      | "product"
      | "volume"
      | "notes"
      | "pageUrl"
      | "language"
      | "timestamp"
    >
  >
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  const tsMs = Date.parse(lead.timestamp) || Date.now();
  const eventLabel =
    lead.event === "quote_request" ? "Quote Request" : "Website Registration";

  const matchers: Array<{
    keys: string[];
    value: string;
    isDate?: boolean;
    isUrl?: boolean;
  }> = [
    {
      keys: ["company", "congty", "tencongty", "thuonghieu", "brand", "khachhang", "ten", "name", "organization"],
      value: lead.company,
    },
    {
      keys: ["email", "mail", "thu", "businessemail", "emaildoanhnghiep"],
      value: lead.email,
    },
    {
      keys: ["phone", "tel", "whatsapp", "sdt", "sodienthoai", "dienthoai", "mobile", "zalo", "contact"],
      value: lead.phone,
    },
    {
      keys: ["country", "market", "quocgia", "thitruong", "port", "cang", "diachi", "location", "destination"],
      value: lead.country,
    },
    {
      keys: ["product", "sanpham", "maubong", "model", "item", "collection"],
      value: lead.product,
    },
    {
      keys: ["volume", "quantity", "qty", "soluong", "moq", "order"],
      value: lead.volume,
    },
    {
      keys: ["notes", "note", "ghichu", "yeucau", "message", "noidung", "specs", "detail", "mota"],
      value: lead.notes,
    },
    {
      keys: ["event", "source", "nguon", "type", "loai", "form", "trangthai"],
      value: eventLabel,
    },
    {
      keys: ["pageurl", "url", "link", "trang", "website"],
      value: lead.pageUrl,
      isUrl: true,
    },
    {
      keys: ["language", "lang", "ngonngu"],
      value: lead.language,
    },
    {
      keys: ["timestamp", "time", "date", "ngay", "thoigian", "createdat", "ngaydangky"],
      value: lead.timestamp,
      isDate: true,
    },
  ];

  const used = new Set<string>();
  for (const field of schemaFields) {
    // Skip auto-computed Lark field types (formula=20, createdTime=1001, modifiedTime=1002, etc.)
    if (field.type >= 19) continue;

    const norm = normalizeKey(field.field_name);
    for (const m of matchers) {
      if (!m.value) continue;
      if (m.keys.some((k) => norm === k || norm.includes(k))) {
        if (field.type === 5 && m.isDate) {
          // Lark DateTime field expects Unix ms
          result[field.field_name] = tsMs;
        } else if (field.type === 15 && m.isUrl) {
          // Lark URL field expects { text, link }
          result[field.field_name] = { text: m.value, link: m.value };
        } else {
          result[field.field_name] = m.value;
        }
        used.add(field.field_name);
        break;
      }
    }
  }

  // Fallback: if table has completely custom column names, put a clean summary in the first text column
  if (Object.keys(result).length === 0) {
    const firstText = schemaFields.find((f) => f.type === 1);
    if (firstText) {
      result[firstText.field_name] = [
        `[${eventLabel}] ${lead.company}`,
        `Email: ${lead.email}`,
        `Phone: ${lead.phone}`,
        lead.country ? `Market: ${lead.country}` : "",
        lead.product ? `Product: ${lead.product}` : "",
        lead.volume ? `Qty: ${lead.volume}` : "",
        lead.notes ? `Notes: ${lead.notes}` : "",
      ]
        .filter(Boolean)
        .join(" | ");
    }
  }

  return result;
}

async function syncToLarkBitableApi(
  cfEnv: EnvBindings,
  lead: Required<
    Pick<
      LeadPayload,
      | "event"
      | "company"
      | "email"
      | "phone"
      | "country"
      | "product"
      | "volume"
      | "notes"
      | "pageUrl"
      | "language"
      | "timestamp"
    >
  >
): Promise<{ synced: boolean; detail: string }> {
  const appId = (cfEnv.LARK_APP_ID || cfEnv.App_ID || "").trim();
  const appSecret = (cfEnv.LARK_APP_SECRET || cfEnv.App_Secret || "").trim();
  if (!appId || !appSecret) {
    return { synced: false, detail: "LARK_APP_ID/LARK_APP_SECRET (or App_ID/App_Secret) not configured" };
  }

  const apiBase = (cfEnv.LARK_API_BASE?.trim() || DEFAULT_LARK_API_BASE).replace(/\/$/, "");
  const appToken = cfEnv.LARK_APP_TOKEN?.trim() || DEFAULT_LARK_APP_TOKEN;

  // 1. Obtain tenant_access_token
  const tokenRes = await fetch(`${apiBase}/auth/v3/tenant_access_token/internal`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ app_id: appId, app_secret: appSecret }),
  });
  const tokenJson = (await tokenRes.json()) as {
    code?: number;
    msg?: string;
    tenant_access_token?: string;
  };
  if (!tokenRes.ok || tokenJson.code !== 0 || !tokenJson.tenant_access_token) {
    return {
      synced: false,
      detail: `Lark auth failed (${tokenJson.code ?? tokenRes.status}): ${tokenJson.msg ?? "unknown"}`,
    };
  }
  const authHeaders = {
    Authorization: `Bearer ${tokenJson.tenant_access_token}`,
    "Content-Type": "application/json",
  };

  // 2. Resolve table_id (use configured LARK_TABLE_ID or auto-discover first table in Base)
  let tableId = cfEnv.LARK_TABLE_ID?.trim() || "";
  if (!tableId) {
    const tablesRes = await fetch(`${apiBase}/bitable/v1/apps/${appToken}/tables?page_size=20`, {
      headers: authHeaders,
    });
    const tablesJson = (await tablesRes.json()) as {
      code?: number;
      msg?: string;
      data?: { items?: Array<{ table_id: string; name: string }> };
    };
    const firstTable = tablesJson.data?.items?.[0];
    if (!tablesRes.ok || tablesJson.code !== 0 || !firstTable) {
      return {
        synced: false,
        detail: `Lark list tables failed (${tablesJson.code ?? tablesRes.status}): ${tablesJson.msg ?? "no tables"}`,
      };
    }
    tableId = firstTable.table_id;
  }

  // 3. Read table fields for automatic column matching
  const fieldsRes = await fetch(
    `${apiBase}/bitable/v1/apps/${appToken}/tables/${tableId}/fields?page_size=100`,
    { headers: authHeaders }
  );
  const fieldsJson = (await fieldsRes.json()) as {
    code?: number;
    data?: { items?: LarkField[] };
  };
  const schemaFields = fieldsJson.data?.items ?? [];

  const mappedFields =
    schemaFields.length > 0
      ? buildSmartLarkFields(schemaFields, lead)
      : {
          "Company Name": lead.company,
          "Business Email": lead.email,
          "Phone / WhatsApp": lead.phone,
          "Destination Market": lead.country,
          Event: lead.event,
          Product: lead.product,
          Quantity: lead.volume,
          Notes: lead.notes,
          Timestamp: lead.timestamp,
        };

  // 4. Create record in Lark Base
  const createRes = await fetch(
    `${apiBase}/bitable/v1/apps/${appToken}/tables/${tableId}/records`,
    {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ fields: mappedFields }),
    }
  );
  const createJson = (await createRes.json()) as {
    code?: number;
    msg?: string;
    data?: { record?: { record_id?: string } };
  };
  if (!createRes.ok || createJson.code !== 0) {
    return {
      synced: false,
      detail: `Lark create record failed (${createJson.code ?? createRes.status}): ${createJson.msg ?? "unknown"}`,
    };
  }

  return {
    synced: true,
    detail: `lark_bitable:${tableId}:${createJson.data?.record?.record_id ?? "ok"}`,
  };
}

async function syncToWebhook(
  cfEnv: EnvBindings,
  payload: Record<string, unknown>
): Promise<{ synced: boolean; detail: string }> {
  const url = (cfEnv.LARK_WEBHOOK_URL || cfEnv.PUBLIC_LEAD_WEBHOOK_URL || "").trim();
  if (!url || url.includes("YOUR_WEBHOOK_URL_HERE")) {
    return { synced: false, detail: "No Lark/external webhook URL configured" };
  }

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  const text = await res.text().catch(() => "");
  return {
    synced: res.ok,
    detail: `webhook:${res.status}:${text.slice(0, 160)}`,
  };
}

export const POST: APIRoute = async ({ request }) => {
  try {
    const raw = (await request.json().catch(() => ({}))) as LeadPayload;

    const company = normalizeStr(raw.company, 200);
    const email = normalizeStr(raw.email, 200);
    const phone = normalizeStr(raw.phone, 80);
    const country = normalizeStr(raw.country, 120);
    const product = normalizeStr(raw.product, 240);
    const volume = normalizeStr(raw.volume, 160);
    const notes = normalizeStr(raw.notes, 2000);
    const event = normalizeStr(raw.event, 60) || "lead_gate_unlock";
    const pageUrl = normalizeStr(raw.pageUrl, 400) || "https://chopkii.com/";
    const language = normalizeStr(raw.language, 16) || "en";
    const timezone = normalizeStr(raw.timezone, 80) || "UTC";
    const timestamp = normalizeStr(raw.timestamp, 60) || new Date().toISOString();

    if (company.length < 2 || !email.includes("@") || phone.replace(/[^0-9+]/g, "").length < 7) {
      return new Response(
        JSON.stringify({ ok: false, error: "Invalid required B2B contact fields." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const cfEnv = env as unknown as EnvBindings;
    const leadData = {
      brand: "Chopkii Co., Ltd",
      domain: "chopkii.com",
      event,
      company,
      email,
      phone,
      country,
      product,
      volume,
      notes,
      pageUrl,
      language,
      timezone,
      timestamp,
    };

    // 1. Always persist lead to Cloudflare D1 backup table first (zero data loss)
    let leadRowId: number | null = null;
    if (cfEnv.DB) {
      try {
        await cfEnv.DB.prepare(
          `CREATE TABLE IF NOT EXISTS chopkii_leads (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            event TEXT NOT NULL,
            company TEXT NOT NULL,
            email TEXT NOT NULL,
            phone TEXT NOT NULL,
            country TEXT DEFAULT '',
            product TEXT DEFAULT '',
            volume TEXT DEFAULT '',
            notes TEXT DEFAULT '',
            page_url TEXT DEFAULT '',
            language TEXT DEFAULT 'en',
            timezone TEXT DEFAULT 'UTC',
            created_at TEXT NOT NULL,
            lark_synced INTEGER DEFAULT 0,
            lark_detail TEXT DEFAULT ''
          )`
        ).run();

        const insertRes = await cfEnv.DB.prepare(
          `INSERT INTO chopkii_leads
            (event, company, email, phone, country, product, volume, notes, page_url, language, timezone, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            event,
            company,
            email,
            phone,
            country,
            product,
            volume,
            notes,
            pageUrl,
            language,
            timezone,
            timestamp
          )
          .run();
        leadRowId = typeof insertRes.meta?.last_row_id === "number" ? insertRes.meta.last_row_id : null;
      } catch (dbErr) {
        console.error("[Chopkii /api/lead] D1 backup error:", dbErr);
      }
    }

    // 2. Sync to Lark Base (supports BOTH Lark Automation Webhook AND Official Lark Bitable API)
    const syncResults: Array<{ target: string; synced: boolean; detail: string }> = [];

    try {
      const wh = await syncToWebhook(cfEnv, leadData);
      if (wh.synced || !wh.detail.includes("No Lark/external")) {
        syncResults.push({ target: "lark_webhook", ...wh });
      }
    } catch (whErr) {
      syncResults.push({ target: "lark_webhook", synced: false, detail: String(whErr) });
    }

    try {
      const api = await syncToLarkBitableApi(cfEnv, leadData);
      if (api.synced || !api.detail.includes("not configured")) {
        syncResults.push({ target: "lark_bitable_api", ...api });
      }
    } catch (apiErr) {
      syncResults.push({ target: "lark_bitable_api", synced: false, detail: String(apiErr) });
    }

    const anySynced = syncResults.some((r) => r.synced);
    const detailSummary =
      syncResults.map((r) => `${r.target}:${r.detail}`).join(" ; ") ||
      "saved_in_d1_waiting_lark_secret";

    if (cfEnv.DB && leadRowId !== null) {
      try {
        await cfEnv.DB.prepare(
          `UPDATE chopkii_leads SET lark_synced = ?, lark_detail = ? WHERE id = ?`
        )
          .bind(anySynced ? 1 : 0, detailSummary.slice(0, 500), leadRowId)
          .run();
      } catch (_) {
        // Non-blocking
      }
    }

    return new Response(
      JSON.stringify({
        ok: true,
        storedInD1: leadRowId !== null,
        larkSynced: anySynced,
        larkBase: cfEnv.LARK_APP_TOKEN || DEFAULT_LARK_APP_TOKEN,
        larkDetail: detailSummary,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("[Chopkii /api/lead] Unexpected error:", err);
    return new Response(
      JSON.stringify({ ok: false, error: "Internal server error" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
};
