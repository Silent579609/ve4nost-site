const SUPABASE_SDK_URL = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
const CONTENT_FIELDS = "id,section,title,category,price,image_url,storage_path,deleted_at,created_at";
const MEDIA_BUCKET = "media";
let supabaseSdk;
const contentClients = new Map();

function getSupabaseClient(admin = false) {
  const url = SUPABASE_URL.trim();
  const key = SUPABASE_ANON_KEY.trim();
  if (!url || !key) return Promise.resolve(null);
  if (!supabaseSdk) {
    supabaseSdk = window.supabase ? Promise.resolve(window.supabase) : new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SUPABASE_SDK_URL;
      script.onload = () => window.supabase?.createClient ? resolve(window.supabase) : reject(new Error("Supabase SDK недоступен."));
      script.onerror = () => reject(new Error("Не удалось загрузить Supabase SDK."));
      document.head.append(script);
    }).catch(error => {
      supabaseSdk = null;
      throw error;
    });
  }
  return supabaseSdk.then(sdk => {
    if (!contentClients.has(admin)) {
      contentClients.set(admin, sdk.createClient(url, key, { auth: {
        storageKey: admin ? "ve4nost-admin-session" : "ve4nost-public-session",
        persistSession: admin, autoRefreshToken: admin, detectSessionInUrl: false
      } }));
    }
    return contentClients.get(admin);
  });
}

function publicMediaUrl(value) {
  try {
    const base = new URL(SUPABASE_URL);
    const url = new URL(value);
    return url.origin === base.origin && (url.protocol === "https:" || url.protocol === "http:") &&
      url.pathname.startsWith("/storage/v1/object/public/media/ve4nost/") ? url.href : "";
  } catch {
    return "";
  }
}

function missingItemColumn(error, column) {
  return (error?.code === "42703" || error?.code === "PGRST204") && error.message?.match(/\b\w+\b/g)?.includes(column);
}

async function loadContentItems(client, includeDeleted = false) {
  const rows = [];
  const pageSize = 200;
  let optional = ["description", "position"];
  for (let offset = 0; ;) {
    const fields = [CONTENT_FIELDS, ...optional].join(",");
    let query = client.from("items").select(fields)
      .order("created_at", { ascending: false }).order("id");
    if (!includeDeleted) query = query.is("deleted_at", null);
    const { data, error } = await query.range(offset, offset + pageSize - 1);
    const missing = optional.find(column => missingItemColumn(error, column));
    if (missing) {
      optional = optional.filter(column => column !== missing);
      continue;
    }
    if (error) throw error;
    rows.push(...data);
    if (data.length < pageSize) return rows;
    offset += pageSize;
  }
}
