(() => {
  const login = document.getElementById("login");
  const workspace = document.getElementById("workspace");
  const signOut = document.getElementById("sign-out");
  const upload = document.getElementById("upload");
  const uploadTitle = document.getElementById("upload-title");
  const uploadSubmit = document.getElementById("upload-submit");
  const cancelEdit = document.getElementById("cancel-edit");
  const photoNote = document.getElementById("photo-note");
  const items = document.getElementById("items");
  const empty = document.getElementById("items-empty");
  const status = document.getElementById("status");
  const refreshButton = document.getElementById("refresh");
  const tabs = [...workspace.querySelectorAll("[data-section]")];
  const jewelryFields = document.getElementById("jewelry-fields");
  const categorySelect = upload.elements.category;
  const categoryPlaceholder = categorySelect.options[0];
  const otherCategory = categorySelect.querySelector("[data-other-category]");
  const newCategory = upload.elements.newCategory;
  const imageExtensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif", "image/gif": "gif" };
  const rubles = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", maximumFractionDigits: 2, minimumFractionDigits: 0 });
  let client, allowed = false, busy = false, section = "jewelry", rows = [], revision = 0;
  let catalogCategories = [];
  let editing = null;

  function message(text, error = false) {
    status.textContent = text;
    status.toggleAttribute("data-error", error);
  }

  function updateCustomCategory() {
    const custom = !jewelryFields.hidden && categorySelect.selectedOptions[0] === otherCategory;
    newCategory.disabled = !custom;
    newCategory.closest("label").hidden = !custom;
  }

  function renderCategories() {
    const current = categorySelect.selectedOptions[0];
    const remote = rows.filter(row => row.section === "jewelry" && !row.deleted_at && publicMediaUrl(row.image_url));
    const values = [...catalogCategories, ...remote.map(row => row.category)];
    const categories = new Set(values.map(value => typeof value === "string" ? value.trim() : "").filter(Boolean));
    const options = [...categories].map(value => new Option(value, value));
    const selected = current === otherCategory ? otherCategory : options.find(option => option.value === current?.value);
    categorySelect.replaceChildren(categoryPlaceholder, ...options, otherCategory);
    (selected || categoryPlaceholder).selected = true;
    updateCustomCategory();
  }

  function setEditing(row = null) {
    editing = row;
    upload.reset();
    uploadTitle.textContent = row ? "Редактирование карточки" : "Новая карточка";
    uploadSubmit.textContent = row ? "Сохранить изменения" : "Добавить";
    cancelEdit.hidden = !row;
    upload.elements.photo.required = !row;
    photoNote.textContent = row ? "Выберите файл, если хотите заменить текущее фото." : "JPEG, PNG, WebP, AVIF или GIF.";
    if (row) {
      upload.elements.title.value = row.title;
      upload.elements.position.value = row.position === "end" ? "end" : "start";
      if (row.section === "jewelry") {
        const category = row.category?.trim() || "";
        const option = [...categorySelect.options].find(option => option !== otherCategory && option.value === category);
        (option || otherCategory).selected = true;
        newCategory.value = option ? "" : category;
        upload.elements.price.value = row.price ?? "";
        upload.elements.description.value = row.description ?? "";
      }
    }
    updateCustomCategory();
  }

  function render() {
    renderCategories();
    const visible = rows.filter(row => row.section === section);
    const fragment = document.createDocumentFragment();
    for (const row of visible) {
      const card = document.createElement("li");
      card.className = "entry";
      const url = !row.deleted_at && publicMediaUrl(row.image_url);
      const img = document.createElement(url ? "img" : "span");
      if (url) {
        img.src = url;
        img.alt = "";
        img.loading = "lazy";
      } else img.className = "entry-placeholder";
      const info = document.createElement("div");
      info.className = "entry-info";
      const title = document.createElement("strong");
      title.textContent = row.title;
      const details = document.createElement("small");
      details.textContent = row.deleted_at ? "Ожидает удаления" :
        [row.category, row.price == null ? "" : rubles.format(row.price)].filter(Boolean).join(" · ");
      info.append(title, details);
      const actions = document.createElement("div");
      actions.className = "entry-actions";
      if (!row.deleted_at) {
        const edit = document.createElement("button");
        edit.type = "button";
        edit.textContent = "Редактировать";
        edit.disabled = busy;
        edit.addEventListener("click", () => {
          setEditing(row);
          message("");
          upload.scrollIntoView({ block: "start" });
          upload.elements.title.focus({ preventScroll: true });
        });
        actions.append(edit);
      }
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "remove-item";
      remove.textContent = row.deleted_at ? "Повторить удаление" : "Удалить";
      remove.disabled = busy;
      remove.addEventListener("click", () => removeItem(row));
      actions.append(remove);
      card.append(img, info, actions);
      fragment.append(card);
    }
    items.replaceChildren(fragment);
    empty.hidden = visible.length > 0;
    empty.textContent = "В этом разделе пока нет добавленных карточек.";
  }

  function activate(tab) {
    if (editing && section !== tab.dataset.section) setEditing();
    section = tab.dataset.section;
    for (const item of tabs) {
      item.setAttribute("aria-selected", item === tab);
      item.tabIndex = item === tab ? 0 : -1;
    }
    document.getElementById("editor").setAttribute("aria-labelledby", tab.id);
    jewelryFields.hidden = section !== "jewelry";
    for (const field of jewelryFields.querySelectorAll("input, select, textarea")) field.disabled = jewelryFields.hidden;
    render();
  }

  function sessionChanged(session) {
    revision++;
    allowed = session?.user?.app_metadata?.ve4nost_admin === true;
    login.hidden = Boolean(session);
    signOut.hidden = !session;
    workspace.hidden = !allowed;
    if (!allowed) {
      rows = [];
      setEditing();
      render();
    }
    message(session && !allowed ? "У этой учётной записи нет доступа к управлению витриной." : "", Boolean(session && !allowed));
  }

  async function refresh() {
    const expected = ++revision;
    const result = await loadContentItems(client, true);
    if (!allowed || expected !== revision) return;
    rows = result;
    render();
  }

  async function run(operation) {
    if (busy) return;
    busy = true;
    for (const button of document.querySelectorAll('#login button, #upload button, #sign-out, #refresh, [data-section], .entry button')) button.disabled = true;
    message("");
    try {
      await operation();
    } catch (error) {
      message(error.message || "Операция не завершилась.", true);
    } finally {
      busy = false;
      for (const button of document.querySelectorAll('#login button, #upload button, #sign-out, #refresh, [data-section], .entry button')) button.disabled = false;
    }
  }

  function writeError(error) {
    if (missingItemColumn(error, "position")) return new Error("Выполните обновлённый supabase.sql в SQL Editor, чтобы сохранять позицию карточки.");
    if (missingItemColumn(error, "description")) return new Error("Добавьте колонку description в таблицу items через SQL Editor и повторите загрузку.");
    return error;
  }

  async function removePhoto(path) {
    const { error } = await client.storage.from(MEDIA_BUCKET).remove([path]);
    return error && String(error.statusCode) !== "404" ? error : null;
  }

  async function discardUnlinkedPhoto(path) {
    if (await removePhoto(path)) throw new Error(`Карточка не сохранена. Не удалось удалить загруженное фото (${path}).`);
  }

  async function uploadPhoto(file, path) {
    const bucket = client.storage.from(MEDIA_BUCKET);
    const { error } = await bucket.upload(path, file, { upsert: false, contentType: file.type, cacheControl: "3600" });
    if (error) throw error;
    return { storage_path: path, image_url: bucket.getPublicUrl(path).data.publicUrl };
  }

  async function addItem(row) {
    const { error } = await client.from("items").insert(row);
    if (!error) return;
    const { data: found, error: checkError } = await client.from("items").select("id").eq("id", row.id).maybeSingle();
    if (found) return;
    if (checkError) throw new Error("Не удалось проверить сохранение. Обновите список перед повторной загрузкой.");
    await discardUnlinkedPhoto(row.storage_path);
    throw writeError(error);
  }

  async function updateItem(row, changes) {
    const replacement = changes.storage_path;
    const { data, error } = await client.from("items").update(changes).eq("id", row.id)
      .eq("storage_path", row.storage_path).is("deleted_at", null).select("id").maybeSingle();
    let saved = Boolean(data);
    if (!saved && replacement && error) {
      const { data: found, error: checkError } = await client.from("items").select("storage_path").eq("id", row.id).maybeSingle();
      saved = found?.storage_path === replacement;
      if (!saved && (checkError || !error.code)) throw new Error("Не удалось подтвердить сохранение. Обновите список перед повторным редактированием.");
    }
    if (!saved) {
      if (replacement) await discardUnlinkedPhoto(replacement);
      throw error ? writeError(error) : new Error("Карточка изменилась или была удалена. Обновите список и откройте её заново.");
    }
    if (replacement && await removePhoto(row.storage_path)) return "Изменения сохранены. Старое фото осталось в Storage.";
  }

  async function saveItem(fields, current) {
    const title = fields.get("title").trim();
    const file = fields.get("photo");
    const extension = imageExtensions[file?.type];
    if (!allowed || !title) throw new Error("Укажите название карточки.");
    if ((!current || file?.name) && (!file?.size || !extension)) throw new Error("Выберите фото поддерживаемого формата.");
    const changes = { title, position: fields.get("position") === "end" ? "end" : "start" };
    if (section === "jewelry") {
      changes.category = (fields.get("newCategory") ?? fields.get("category"))?.trim();
      if (!changes.category) throw new Error("Укажите категорию украшения.");
      changes.price = Number(fields.get("price"));
      const description = fields.get("description")?.trim();
      if (description || current?.description != null) changes.description = description || null;
    }
    const id = current?.id || crypto.randomUUID();
    if (file?.size) {
      const version = current ? `-${crypto.randomUUID().replaceAll("-", "")}` : "";
      Object.assign(changes, await uploadPhoto(file, `ve4nost/${section}/${id}${version}.${extension}`));
    }
    if (current) return updateItem(current, changes);
    await addItem({ id, section, ...changes });
  }

  function removeItem(row) {
    if (!allowed || busy || !confirm(`Удалить «${row.title}» и её фото?`)) return;
    run(async () => {
      if (!row.deleted_at) {
        const deletedAt = new Date().toISOString();
        const { data, error } = await client.from("items").update({ deleted_at: deletedAt }).eq("id", row.id)
          .is("deleted_at", null).select("deleted_at,storage_path").maybeSingle();
        if (error) throw error;
        if (!data) throw new Error("Карточка уже удалена. Обновите список.");
        Object.assign(row, data);
        render();
      }
      if (editing?.id === row.id) setEditing();
      const storageError = await removePhoto(row.storage_path);
      if (storageError) throw storageError;
      const { error } = await client.from("items").delete().eq("id", row.id);
      if (error) throw error;
      rows = rows.filter(item => item.id !== row.id);
      render();
      message("Карточка и фото удалены.");
    });
  }

  for (const tab of tabs) tab.addEventListener("click", () => activate(tab));
  tabs[0].parentElement.addEventListener("keydown", event => {
    const index = tabs.indexOf(event.target);
    if (index < 0 || busy) return;
    const next = { ArrowLeft: (index + tabs.length - 1) % tabs.length, ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    activate(tabs[next]);
    tabs[next].focus();
  });
  login.addEventListener("submit", event => {
    event.preventDefault();
    const fields = new FormData(login);
    run(async () => {
      const { data, error } = await client.auth.signInWithPassword({ email: fields.get("email").trim(), password: fields.get("password") });
      if (error) throw error;
      login.reset();
      sessionChanged(data.session);
      if (allowed) await refresh();
    });
  });
  signOut.addEventListener("click", () => run(async () => {
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) throw error;
    sessionChanged(null);
  }));
  refreshButton.addEventListener("click", () => run(refresh));
  categorySelect.addEventListener("change", updateCustomCategory);
  cancelEdit.addEventListener("click", () => {
    setEditing();
    message("");
    upload.elements.title.focus();
  });
  upload.addEventListener("submit", event => {
    event.preventDefault();
    const fields = new FormData(upload);
    const current = editing;
    run(async () => {
      const warning = await saveItem(fields, current);
      setEditing();
      await refresh();
      message(warning || (current ? "Изменения сохранены." : "Карточка добавлена."));
    });
  });

  fetch("jewelry.json", { cache: "no-cache" })
    .then(response => response.ok ? response.json() : null)
    .then(items => {
      if (!Array.isArray(items)) return;
      catalogCategories = items.map(item => item?.category);
      renderCategories();
    })
    .catch(() => {});

  run(async () => {
    client = await getSupabaseClient(true);
    if (!client) {
      message("Подключение к Supabase ещё не настроено. Заполните URL проекта и публичный ключ в supabase-config.js.");
      return;
    }
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    client.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || (event === "TOKEN_REFRESHED" && session?.user?.app_metadata?.ve4nost_admin !== true)) sessionChanged(session);
    });
    sessionChanged(data.session);
    if (allowed) await refresh();
  });
})();
