import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";

export const prerender = false;

const DEFAULT_LARK_APP_TOKEN = "MuzqbMSB3a3nt0sZR6bllTNcgxd";
const DEFAULT_LARK_API_BASE = "https://open.larksuite.com/open-apis";

interface LeadPayload {
  event?: string;
  source?: string;
  name?: string;
  company?: string;
  email?: string;
  phone?: string;
  country?: string;
  product?: string;
  volume?: string;
  notes?: string;
  message?: string;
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

const REQUIRED_LARK_COLUMNS: Array<{
  name: string;
  type: number;
  aliases: string[];
}> = [
  {
    name: "Tên công ty / Khách hàng",
    type: 1,
    aliases: ["company", "congty", "tencongty", "khachhang", "tenkhachhang", "thuonghieu", "brand", "name"],
  },
  {
    name: "Email",
    type: 1,
    aliases: ["email", "mail", "businessemail", "emaildoanhnghiep"],
  },
  {
    name: "Số điện thoại / WhatsApp",
    type: 1,
    aliases: ["phone", "tel", "whatsapp", "sdt", "sodienthoai", "dienthoai", "mobile", "zalo"],
  },
  {
    name: "Địa chỉ / Quốc gia",
    type: 1,
    aliases: ["diachi", "address", "country", "quocgia", "thitruong", "market", "port", "location"],
  },
  {
    name: "Loại đăng ký",
    type: 1,
    aliases: ["loaidangky", "event", "source", "nguon", "type", "form"],
  },
  {
    name: "Sản phẩm quan tâm",
    type: 1,
    aliases: ["sanpham", "product", "maubong", "model", "collection"],
  },
  {
    name: "Số lượng dự kiến",
    type: 1,
    aliases: ["soluong", "volume", "quantity", "qty", "moq"],
  },
  {
    name: "Ghi chú / Yêu cầu",
    type: 1,
    aliases: ["ghichu", "yeucau", "notes", "note", "message", "noidung", "specs"],
  },
  {
    name: "Trang truy cập",
    type: 1,
    aliases: ["trangtruycap", "pageurl", "url", "link", "website"],
  },
  {
    name: "Thời gian đăng ký",
    type: 5,
    aliases: ["thoigiandangky", "thoigian", "timestamp", "ngaydangky", "createdat", "date", "time"],
  },
];

function findMatchingField(fields: LarkField[], aliases: string[], exactName: string): LarkField | undefined {
  const exactNorm = normalizeKey(exactName);
  const byExact = fields.find((f) => normalizeKey(f.field_name) === exactNorm);
  if (byExact) return byExact;
  return fields.find((f) => {
    const n = normalizeKey(f.field_name);
    return aliases.some((a) => n === a || n.includes(a));
  });
}

async function ensureLarkBaseColumns(
  apiBase: string,
  appToken: string,
  tableId: string,
  authHeaders: Record<string, string>,
  existingFields: LarkField[]
): Promise<{ fields: LarkField[]; provisioned: string[] }> {
  const fields = [...existingFields];
  const provisioned: string[] = [];

  // 1. Rename default unnamed primary column ("Text" / "Đoạn văn bản" / "多行文本") to "Tên công ty / Khách hàng"
  const primaryCol = fields[0];
  const primaryNorm = primaryCol ? normalizeKey(primaryCol.field_name) : "";
  if (
    primaryCol &&
    primaryCol.type === 1 &&
    ["text", "oanvanban", "doanvanban", "vanban", "multiline", "untitled", ""].includes(primaryNorm)
  ) {
    try {
      const renameRes = await fetch(
        `${apiBase}/bitable/v1/apps/${appToken}/tables/${tableId}/fields/${primaryCol.field_id}`,
        {
          method: "PUT",
          headers: authHeaders,
          body: JSON.stringify({
            field_name: REQUIRED_LARK_COLUMNS[0].name,
            type: 1,
          }),
        }
      );
      const renameJson = (await renameRes.json()) as { code?: number };
      if (renameRes.ok && renameJson.code === 0) {
        primaryCol.field_name = REQUIRED_LARK_COLUMNS[0].name;
        provisioned.push(`renamed:${REQUIRED_LARK_COLUMNS[0].name}`);
      }
    } catch (_) {
      // Non-blocking
    }
  }

  // 2. Create any missing separate columns cleanly
  for (const col of REQUIRED_LARK_COLUMNS) {
    const existing = findMatchingField(fields, col.aliases, col.name);
    if (existing) continue;

    try {
      const addRes = await fetch(
        `${apiBase}/bitable/v1/apps/${appToken}/tables/${tableId}/fields`,
        {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            field_name: col.name,
            type: col.type,
          }),
        }
      );
      const addJson = (await addRes.json()) as {
        code?: number;
        data?: { field?: LarkField };
      };
      if (addRes.ok && addJson.code === 0 && addJson.data?.field) {
        fields.push(addJson.data.field);
        provisioned.push(`created:${col.name}`);
      }
    } catch (_) {
      // Non-blocking
    }
  }

  return { fields, provisioned };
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
    lead.event === "facebook_lead_ad"
      ? "Facebook Lead Ads"
      : lead.event === "marketing_landing_page"
        ? "Trang Marketing / Ads (Mẫu 48h)"
        : lead.event === "quote_request"
          ? "Yêu cầu báo giá (Quote)"
          : "Đăng ký vào Web (Lead Gate)";

  const valueByCol: Record<string, { value: string; isDate?: boolean; isUrl?: boolean }> = {
    "Tên công ty / Khách hàng": { value: lead.company },
    "Email": { value: lead.email },
    "Số điện thoại / WhatsApp": { value: lead.phone },
    "Địa chỉ / Quốc gia": { value: lead.country },
    "Loại đăng ký": { value: eventLabel },
    "Sản phẩm quan tâm": { value: lead.product },
    "Số lượng dự kiến": { value: lead.volume },
    "Ghi chú / Yêu cầu": { value: lead.notes },
    "Trang truy cập": { value: lead.pageUrl, isUrl: true },
    "Thời gian đăng ký": { value: lead.timestamp, isDate: true },
  };

  for (const col of REQUIRED_LARK_COLUMNS) {
    const spec = valueByCol[col.name];
    if (!spec || !spec.value) continue;
    const matched = findMatchingField(schemaFields, col.aliases, col.name);
    if (!matched || matched.type >= 19) continue;

    if (matched.type === 5 && spec.isDate) {
      result[matched.field_name] = tsMs;
    } else if (matched.type === 15 && spec.isUrl) {
      result[matched.field_name] = { text: spec.value, link: spec.value };
    } else {
      result[matched.field_name] = spec.value;
    }
  }

  // Fallback if somehow no column matched
  if (Object.keys(result).length === 0) {
    const firstText = schemaFields.find((f) => f.type === 1);
    if (firstText) {
      result[firstText.field_name] = [
        `[${eventLabel}] ${lead.company}`,
        `Email: ${lead.email}`,
        `Phone: ${lead.phone}`,
        lead.country ? `Địa chỉ: ${lead.country}` : "",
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

  // 3. Read table fields & auto-provision separate clean columns if missing
  const fieldsRes = await fetch(
    `${apiBase}/bitable/v1/apps/${appToken}/tables/${tableId}/fields?page_size=100`,
    { headers: authHeaders }
  );
  const fieldsJson = (await fieldsRes.json()) as {
    code?: number;
    data?: { items?: LarkField[] };
  };
  const rawFields = fieldsJson.data?.items ?? [];
  const { fields: schemaFields, provisioned } = await ensureLarkBaseColumns(
    apiBase,
    appToken,
    tableId,
    authHeaders,
    rawFields
  );

  const mappedFields = buildSmartLarkFields(schemaFields, lead);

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

  const provNote = provisioned.length > 0 ? `:cols[${provisioned.join(",")}]` : "";
  return {
    synced: true,
    detail: `lark_bitable:${tableId}:${createJson.data?.record?.record_id ?? "ok"}${provNote}`,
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

    const rawName = normalizeStr(raw.name, 120);
    const rawCompany = normalizeStr(raw.company, 200);
    const company =
      rawCompany && rawName && !rawCompany.toLowerCase().includes(rawName.toLowerCase())
        ? `${rawName} — ${rawCompany}`.slice(0, 200)
        : rawCompany || rawName;
    const email = normalizeStr(raw.email, 200);
    const phone = normalizeStr(raw.phone, 80);
    const country = normalizeStr(raw.country, 120);
    const product = normalizeStr(raw.product, 240);
    const volume = normalizeStr(raw.volume, 160);
    const notes = normalizeStr(raw.notes || raw.message, 2000);
    const event = normalizeStr(raw.event || raw.source, 60) || "lead_gate_unlock";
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
