(() => {
  const STORAGE_KEYS = {
    insertos: "controlInsertos.insertos.v1",
    movimientos: "controlInsertos.movimientos.v1",
  };

  const SUPABASE_TABLES = {
    insertos: "insertos",
    movimientos: "movimientos",
  };

  const MONTHS = [
    "Enero",
    "Febrero",
    "Marzo",
    "Abril",
    "Mayo",
    "Junio",
    "Julio",
    "Agosto",
    "Septiembre",
    "Octubre",
    "Noviembre",
    "Diciembre",
  ];

  const state = {
    insertos: [],
    movimientos: [],
    selectedInserto: null,
    charts: {},
    supabase: null,
    storageMode: "local",
  };

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => Array.from(document.querySelectorAll(selector));

  document.addEventListener("DOMContentLoaded", () => {
    init().catch((error) => {
      console.error(error);
      showToast("error", "Error de inicio", "No se pudo inicializar la aplicacion.");
    });
  });

  async function init() {
    await initDataProvider();
    await loadData();
    bindNavigation();
    bindGlobalActions();
    bindStockControls();
    bindMovementControls();
    bindHistoryControls();
    bindDashboardControls();
    bindNewInsertControls();
    populateMonthFilters();
    setMovementDateToday();
    renderAll();
  }

  async function initDataProvider() {
    const config = window.SUPABASE_CONFIG || {};
    const hasCredentials = Boolean(
      config.enabled
      && config.url
      && config.anonKey
      && !String(config.url).includes("TU-PROYECTO")
      && !String(config.anonKey).includes("TU-ANON-KEY")
    );

    if (!hasCredentials) {
      state.storageMode = "local";
      updateStorageStatus();
      return;
    }

    if (!window.supabase?.createClient) {
      state.storageMode = "local";
      updateStorageStatus("Supabase no cargo. Usando local.");
      return;
    }

    try {
      state.supabase = window.supabase.createClient(config.url, config.anonKey);
      const { error } = await state.supabase
        .from(SUPABASE_TABLES.insertos)
        .select("id")
        .limit(1);

      if (error) {
        throw error;
      }

      state.storageMode = "supabase";
      updateStorageStatus();
    } catch (error) {
      console.error("No se pudo conectar Supabase", error);
      state.supabase = null;
      state.storageMode = "local";
      updateStorageStatus("Fallo Supabase. Usando local.");
    }
  }

  async function loadData() {
    if (state.storageMode === "supabase") {
      const loaded = await loadSupabaseData();
      if (loaded) {
        return;
      }
    }

    const storedInsertos = readStorage(STORAGE_KEYS.insertos);
    const storedMovimientos = readStorage(STORAGE_KEYS.movimientos);

    if (Array.isArray(storedInsertos) && Array.isArray(storedMovimientos)) {
      state.insertos = storedInsertos.map(normalizeInserto);
      state.movimientos = storedMovimientos.map(normalizeMovement);
      return;
    }

    await restoreSeedData(false);
  }

  async function restoreSeedData(showMessage = true) {
    const seed = window.INSERTOS_SEED || { insertos: [], movimientos: [] };
    state.insertos = (seed.insertos || []).map(normalizeInserto);
    state.movimientos = (seed.movimientos || []).map(normalizeMovement);
    state.selectedInserto = null;
    await saveData();

    if (showMessage) {
      showToast("success", "Datos restaurados", "Se cargaron los datos iniciales del Excel semilla.");
    }
  }

  async function saveData() {
    cacheLocalData();

    if (state.storageMode !== "supabase" || !state.supabase) {
      return false;
    }

    try {
      await saveSupabaseData();
      return true;
    } catch (error) {
      console.error("No se pudo guardar en Supabase", error);
      showToast("warning", "Guardado local", "No se pudo sincronizar con Supabase. La informacion quedo en este navegador.");
      return false;
    }
  }

  function cacheLocalData() {
    writeStorage(STORAGE_KEYS.insertos, state.insertos.map(normalizeInserto));
    writeStorage(STORAGE_KEYS.movimientos, state.movimientos.map(normalizeMovement));
  }

  async function loadSupabaseData() {
    try {
      const [insertosResult, movimientosResult] = await Promise.all([
        state.supabase
          .from(SUPABASE_TABLES.insertos)
          .select("*")
          .order("codigo", { ascending: true }),
        state.supabase
          .from(SUPABASE_TABLES.movimientos)
          .select("*")
          .order("fecha_hora_registro", { ascending: true }),
      ]);

      if (insertosResult.error) {
        throw insertosResult.error;
      }
      if (movimientosResult.error) {
        throw movimientosResult.error;
      }

      if (!insertosResult.data?.length) {
        const seed = window.INSERTOS_SEED || { insertos: [], movimientos: [] };
        state.insertos = (seed.insertos || []).map(normalizeInserto);
        state.movimientos = (seed.movimientos || []).map(normalizeMovement);
        await saveSupabaseData();
        cacheLocalData();
        showToast("success", "Supabase inicializado", "Se cargaron los datos iniciales en la base compartida.");
        return true;
      }

      state.insertos = (insertosResult.data || []).map(fromSupabaseInserto);
      state.movimientos = (movimientosResult.data || []).map(fromSupabaseMovement);
      state.selectedInserto = null;
      cacheLocalData();
      return true;
    } catch (error) {
      console.error("No se pudo leer Supabase", error);
      state.supabase = null;
      state.storageMode = "local";
      updateStorageStatus("Fallo Supabase. Usando local.");
      showToast("warning", "Modo local", "No se pudo leer Supabase. Se usaran datos guardados en este navegador.");
      return false;
    }
  }

  async function saveSupabaseData() {
    const insertos = state.insertos.map(toSupabaseInserto);
    const movimientos = state.movimientos.map(toSupabaseMovement);

    const { error: insertosError } = await state.supabase
      .from(SUPABASE_TABLES.insertos)
      .upsert(insertos, { onConflict: "id" });

    if (insertosError) {
      throw insertosError;
    }

    if (!movimientos.length) {
      return;
    }

    const { error: movimientosError } = await state.supabase
      .from(SUPABASE_TABLES.movimientos)
      .upsert(movimientos, { onConflict: "id" });

    if (movimientosError) {
      throw movimientosError;
    }
  }

  function updateStorageStatus(message) {
    const status = $("#storageStatus");
    if (!status) {
      return;
    }

    if (state.storageMode === "supabase") {
      status.textContent = "Supabase conectado";
      status.classList.add("connected");
      return;
    }

    status.textContent = message || "Modo local";
    status.classList.remove("connected");
  }

  function readStorage(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      console.warn("No se pudo leer localStorage", error);
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      showToast("error", "Error de almacenamiento", "El navegador no pudo guardar los datos localmente.");
      console.error(error);
    }
  }

  function normalizeInserto(inserto) {
    const stockActual = toNumber(inserto.stockActual, 0);
    const stockMinimo = Math.max(0, toNumber(inserto.stockMinimo, 0));
    return {
      id: inserto.id || makeId("ins"),
      codigo: String(inserto.codigo || "").trim(),
      descripcion: String(inserto.descripcion || "").trim(),
      subfamilia: String(inserto.subfamilia || "").trim(),
      stockActual,
      stockMinimo,
      unidad: String(inserto.unidad || "UND").trim() || "UND",
      estado: stockState(stockActual, stockMinimo),
      fechaCreacion: inserto.fechaCreacion || new Date().toISOString(),
    };
  }

  function normalizeMovement(movement) {
    const fechaMovimiento = movement.fechaMovimiento || todayInputValue();
    const parts = dateParts(fechaMovimiento);
    return {
      id: movement.id || makeId("mov"),
      fechaMovimiento,
      dia: toNumber(movement.dia, parts.dia),
      mes: toNumber(movement.mes, parts.mes),
      anio: toNumber(movement.anio ?? movement.año, parts.anio),
      codigoInserto: String(movement.codigoInserto || "").trim(),
      descripcion: String(movement.descripcion || "").trim(),
      subfamilia: String(movement.subfamilia || "").trim(),
      tipoMovimiento: movement.tipoMovimiento === "Entrada" ? "Entrada" : "Salida",
      cantidad: toNumber(movement.cantidad, 0),
      stockAnterior: toNumber(movement.stockAnterior, 0),
      stockPosterior: toNumber(movement.stockPosterior, 0),
      comentario: String(movement.comentario || "").trim(),
      usuario: String(movement.usuario || "Operador").trim(),
      fechaHoraRegistro: movement.fechaHoraRegistro || new Date().toISOString(),
    };
  }

  function toSupabaseInserto(inserto) {
    const item = normalizeInserto(inserto);
    return {
      id: item.id,
      codigo: item.codigo,
      descripcion: item.descripcion,
      subfamilia: item.subfamilia,
      stock_actual: Math.max(0, Math.trunc(toNumber(item.stockActual, 0))),
      stock_minimo: Math.max(0, Math.trunc(toNumber(item.stockMinimo, 0))),
      unidad: item.unidad,
      estado: stockState(item.stockActual, item.stockMinimo),
      fecha_creacion: item.fechaCreacion,
    };
  }

  function fromSupabaseInserto(row) {
    return normalizeInserto({
      id: row.id,
      codigo: row.codigo,
      descripcion: row.descripcion,
      subfamilia: row.subfamilia,
      stockActual: row.stock_actual,
      stockMinimo: row.stock_minimo,
      unidad: row.unidad,
      estado: row.estado,
      fechaCreacion: row.fecha_creacion,
    });
  }

  function toSupabaseMovement(movement) {
    const item = normalizeMovement(movement);
    return {
      id: item.id,
      fecha_movimiento: item.fechaMovimiento,
      dia: Math.trunc(toNumber(item.dia, 1)),
      mes: Math.trunc(toNumber(item.mes, 1)),
      anio: Math.trunc(toNumber(item.anio, new Date().getFullYear())),
      codigo_inserto: item.codigoInserto,
      descripcion: item.descripcion,
      subfamilia: item.subfamilia,
      tipo_movimiento: item.tipoMovimiento,
      cantidad: Math.max(1, Math.trunc(toNumber(item.cantidad, 1))),
      stock_anterior: Math.max(0, Math.trunc(toNumber(item.stockAnterior, 0))),
      stock_posterior: Math.max(0, Math.trunc(toNumber(item.stockPosterior, 0))),
      comentario: item.comentario,
      usuario: item.usuario,
      fecha_hora_registro: item.fechaHoraRegistro,
    };
  }

  function fromSupabaseMovement(row) {
    return normalizeMovement({
      id: row.id,
      fechaMovimiento: row.fecha_movimiento,
      dia: row.dia,
      mes: row.mes,
      anio: row.anio,
      codigoInserto: row.codigo_inserto,
      descripcion: row.descripcion,
      subfamilia: row.subfamilia,
      tipoMovimiento: row.tipo_movimiento,
      cantidad: row.cantidad,
      stockAnterior: row.stock_anterior,
      stockPosterior: row.stock_posterior,
      comentario: row.comentario,
      usuario: row.usuario,
      fechaHoraRegistro: row.fecha_hora_registro,
    });
  }

  function bindNavigation() {
    $$(".nav-link").forEach((button) => {
      button.addEventListener("click", () => {
        $$(".nav-link").forEach((item) => item.classList.remove("active"));
        $$(".view").forEach((view) => view.classList.remove("active"));
        button.classList.add("active");
        $(`#view-${button.dataset.target}`).classList.add("active");
        renderDashboard();
      });
    });
  }

  function bindGlobalActions() {
    $("#excelInput").addEventListener("change", handleExcelImport);
  }

  function bindStockControls() {
    ["#stockSearch", "#stockSubfamily", "#stockSort"].forEach((selector) => {
      $(selector).addEventListener("input", renderStockTable);
      $(selector).addEventListener("change", renderStockTable);
    });
  }

  function bindMovementControls() {
    $("#movementForm").addEventListener("submit", saveMovement);
    $("#todayBtn").addEventListener("click", setMovementDateToday);
    $("#clearMovementBtn").addEventListener("click", resetMovementForm);
    $("#movementSearch").addEventListener("input", renderMovementSuggestions);
    $("#movementQuantity").addEventListener("input", enforceNaturalNumberInput);

    document.addEventListener("click", (event) => {
      if (!event.target.closest(".autocomplete-field")) {
        $("#movementSuggestions").classList.remove("active");
      }
    });
  }

  function bindHistoryControls() {
    ["#historySearch", "#historyDate", "#historyMonth", "#historyType", "#historySubfamily"].forEach((selector) => {
      $(selector).addEventListener("input", renderHistoryTable);
      $(selector).addEventListener("change", renderHistoryTable);
    });

    $("#exportCsvBtn").addEventListener("click", exportHistoryCsv);
    $("#exportExcelBtn").addEventListener("click", exportHistoryExcel);
  }

  function bindDashboardControls() {
    [
      "#dashInsertSearch",
      "#dashMonth",
      "#dashYear",
      "#dashAllowGeneral",
    ].forEach((selector) => {
      $(selector).addEventListener("input", renderDashboard);
      $(selector).addEventListener("change", renderDashboard);
    });
  }

  function bindNewInsertControls() {
    $("#newInsertForm").addEventListener("submit", saveNewInserto);
    $("#clearNewInsertBtn").addEventListener("click", () => $("#newInsertForm").reset());
  }

  function renderAll() {
    syncSubfamilyControls();
    syncDashboardYearFilter();
    renderStockTable();
    renderHistoryTable();
    renderDashboard();
    renderSelectedMovementStock();
  }

  function syncSubfamilyControls() {
    const subfamilias = uniqueSorted(state.insertos.map((item) => item.subfamilia).filter(Boolean));
    setSelectOptions("#stockSubfamily", subfamilias, "Todas");
    setSelectOptions("#historySubfamily", subfamilias, "Todas");
    $("#subfamilyList").innerHTML = subfamilias.map((item) => `<option value="${escapeHtml(item)}"></option>`).join("");
  }

  function populateMonthFilters() {
    const monthOptions = ["<option value=\"\">Todos</option>"].concat(
      MONTHS.map((month, index) => `<option value="${index + 1}">${month}</option>`),
    ).join("");
    $("#historyMonth").innerHTML = monthOptions;
    $("#dashMonth").innerHTML = monthOptions;
  }

  function syncDashboardYearFilter() {
    const years = [...new Set(state.movimientos.map((movement) => toNumber(movement.anio, 0)).filter(Boolean))]
      .sort((a, b) => b - a);
    const select = $("#dashYear");
    const previous = select.value;
    select.innerHTML = `<option value="">Todos</option>` + years.map((year) => (
      `<option value="${year}">${year}</option>`
    )).join("");
    select.value = years.map(String).includes(previous) ? previous : "";
  }

  function setSelectOptions(selector, values, allLabel) {
    const select = $(selector);
    if (!select) {
      return;
    }
    const previous = select.value;
    select.innerHTML = `<option value="">${allLabel}</option>` + values.map((value) => (
      `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`
    )).join("");
    select.value = values.includes(previous) ? previous : "";
  }

  function renderStockTable() {
    const query = normalizedText($("#stockSearch").value);
    const subfamily = $("#stockSubfamily").value;
    const sort = $("#stockSort").value;

    let rows = state.insertos.filter((item) => {
      const matchesQuery = !query || normalizedText(`${item.codigo} ${item.descripcion} ${item.subfamilia}`).includes(query);
      const matchesSubfamily = !subfamily || item.subfamilia === subfamily;
      return matchesQuery && matchesSubfamily;
    });

    rows = sortInsertos(rows, sort);
    $("#stockCount").textContent = `${rows.length} registros`;
    $("#stockTableBody").innerHTML = rows.length
      ? rows.map(renderStockRow).join("")
      : `<tr><td colspan="6" class="empty-state">No se encontraron insertos con los filtros aplicados.</td></tr>`;
  }

  function renderStockRow(item) {
    const estado = stockState(item.stockActual, item.stockMinimo);
    return `
      <tr>
        <td class="mono">${escapeHtml(item.codigo)}</td>
        <td>${escapeHtml(item.descripcion)}</td>
        <td>${escapeHtml(item.subfamilia)}</td>
        <td class="numeric">${formatNumber(item.stockActual)}</td>
        <td>${escapeHtml(item.unidad)}</td>
        <td><span class="status-badge ${estadoClass(estado)}">${estado}</span></td>
      </tr>
    `;
  }

  function renderMovementSuggestions() {
    const query = normalizedText($("#movementSearch").value);
    const container = $("#movementSuggestions");
    state.selectedInserto = null;
    renderSelectedMovementStock();

    if (!query) {
      container.classList.remove("active");
      container.innerHTML = "";
      clearMovementAutofill();
      return;
    }

    const matches = state.insertos
      .filter((item) => normalizedText(`${item.codigo} ${item.descripcion} ${item.subfamilia}`).includes(query))
      .slice(0, 12);

    if (!matches.length) {
      container.innerHTML = `<div class="empty-state">Sin coincidencias.</div>`;
      container.classList.add("active");
      clearMovementAutofill();
      return;
    }

    container.innerHTML = matches.map((item) => `
      <button class="suggestion-item" type="button" data-code="${escapeHtml(item.codigo)}">
        <strong class="mono">${escapeHtml(item.codigo)}</strong>
        <span>${escapeHtml(item.descripcion)}</span>
        <span class="status-badge ${estadoClass(stockState(item.stockActual, item.stockMinimo))}">${formatNumber(item.stockActual)} ${escapeHtml(item.unidad)}</span>
      </button>
    `).join("");

    $$("#movementSuggestions .suggestion-item").forEach((button) => {
      button.addEventListener("click", () => selectMovementInserto(button.dataset.code));
    });

    container.classList.add("active");
  }

  function selectMovementInserto(codigo) {
    const inserto = state.insertos.find((item) => item.codigo === codigo);
    if (!inserto) {
      return;
    }

    state.selectedInserto = inserto;
    $("#movementSearch").value = `${inserto.codigo} - ${inserto.descripcion}`;
    $("#movementDescription").value = inserto.descripcion;
    $("#movementSubfamily").value = inserto.subfamilia;
    $("#movementCurrentStock").value = `${formatNumber(inserto.stockActual)} ${inserto.unidad}`;
    $("#movementSuggestions").classList.remove("active");
    renderSelectedMovementStock();
  }

  function clearMovementAutofill() {
    $("#movementDescription").value = "";
    $("#movementSubfamily").value = "";
    $("#movementCurrentStock").value = "";
  }

  function renderSelectedMovementStock() {
    const badge = $("#selectedStockBadge");
    if (!state.selectedInserto) {
      badge.textContent = "Seleccione un inserto";
      badge.className = "counter-pill muted";
      return;
    }

    const estado = stockState(state.selectedInserto.stockActual, state.selectedInserto.stockMinimo);
    badge.textContent = `Stock disponible: ${formatNumber(state.selectedInserto.stockActual)} ${state.selectedInserto.unidad}`;
    badge.className = `counter-pill ${estadoClass(estado)}`;
  }

  async function refreshInsertoFromSupabase(codigo) {
    if (state.storageMode !== "supabase" || !state.supabase) {
      return state.insertos.find((item) => item.codigo === codigo) || null;
    }

    try {
      const { data, error } = await state.supabase
        .from(SUPABASE_TABLES.insertos)
        .select("*")
        .eq("codigo", codigo)
        .maybeSingle();

      if (error) {
        throw error;
      }
      if (!data) {
        return state.insertos.find((item) => item.codigo === codigo) || null;
      }

      const latest = fromSupabaseInserto(data);
      const index = state.insertos.findIndex((item) => item.codigo === codigo);
      if (index >= 0) {
        state.insertos[index] = latest;
      }
      state.selectedInserto = latest;
      $("#movementCurrentStock").value = `${formatNumber(latest.stockActual)} ${latest.unidad}`;
      renderSelectedMovementStock();
      return latest;
    } catch (error) {
      console.error("No se pudo actualizar stock desde Supabase", error);
      showToast("warning", "Stock local", "No se pudo confirmar stock en Supabase. Se usara el stock cargado en pantalla.");
      return state.insertos.find((item) => item.codigo === codigo) || null;
    }
  }

  async function saveMovement(event) {
    event.preventDefault();

    let inserto = state.selectedInserto;
    const fechaMovimiento = $("#movementDate").value || todayInputValue();
    const tipoMovimiento = $("#movementType").value;
    const cantidad = toNumber($("#movementQuantity").value, 0);
    const comentario = $("#movementComment").value.trim();
    const usuario = $("#movementUser").value.trim() || "Operador";

    if (!inserto) {
      showToast("error", "Falta seleccionar inserto", "Use el buscador y seleccione un item de la lista.");
      return;
    }
    if (!tipoMovimiento) {
      showToast("error", "Tipo de movimiento requerido", "Seleccione Entrada o Salida.");
      return;
    }
    if (!Number.isInteger(cantidad) || cantidad <= 0) {
      showToast("error", "Cantidad invalida", "La cantidad debe ser un numero entero natural mayor a cero.");
      return;
    }

    inserto = await refreshInsertoFromSupabase(inserto.codigo);
    if (!inserto) {
      showToast("error", "Inserto no encontrado", "No se pudo validar el item seleccionado.");
      return;
    }

    const stockAnterior = toNumber(inserto.stockActual, 0);
    if (tipoMovimiento === "Salida" && cantidad > stockAnterior) {
      showToast("error", "Stock insuficiente", `Disponible: ${formatNumber(stockAnterior)}. No se guardo el movimiento.`);
      return;
    }

    const stockPosterior = tipoMovimiento === "Entrada" ? stockAnterior + cantidad : stockAnterior - cantidad;
    const message = `Confirmar ${tipoMovimiento.toLowerCase()} de ${formatNumber(cantidad)} ${inserto.unidad} para ${inserto.codigo}. Stock posterior: ${formatNumber(stockPosterior)}.`;
    if (!confirm(message)) {
      return;
    }

    const movement = createMovement({
      fechaMovimiento,
      inserto,
      tipoMovimiento,
      cantidad,
      stockAnterior,
      stockPosterior,
      comentario,
      usuario,
    });

    const index = state.insertos.findIndex((item) => item.codigo === inserto.codigo);
    if (index < 0) {
      showToast("error", "Inserto no encontrado", "No se pudo actualizar el stock del item seleccionado.");
      return;
    }
    state.insertos[index] = normalizeInserto({ ...state.insertos[index], stockActual: stockPosterior });
    state.movimientos.push(movement);
    const wasSupabase = state.storageMode === "supabase";
    const synced = await saveData();
    resetMovementForm();
    renderAll();
    showToast(
      synced || !wasSupabase ? "success" : "warning",
      synced ? "Movimiento sincronizado" : "Movimiento guardado",
      synced
        ? "El historial y el stock fueron actualizados en Supabase."
        : "El historial y el stock fueron guardados en este navegador.",
    );
  }

  function createMovement({ fechaMovimiento, inserto, tipoMovimiento, cantidad, stockAnterior, stockPosterior, comentario, usuario }) {
    const parts = dateParts(fechaMovimiento);
    return normalizeMovement({
      id: makeId("mov"),
      fechaMovimiento,
      dia: parts.dia,
      mes: parts.mes,
      anio: parts.anio,
      codigoInserto: inserto.codigo,
      descripcion: inserto.descripcion,
      subfamilia: inserto.subfamilia,
      tipoMovimiento,
      cantidad,
      stockAnterior,
      stockPosterior,
      comentario,
      usuario,
      fechaHoraRegistro: new Date().toISOString(),
    });
  }

  function resetMovementForm() {
    const user = $("#movementUser").value;
    $("#movementForm").reset();
    $("#movementUser").value = user;
    setMovementDateToday();
    state.selectedInserto = null;
    clearMovementAutofill();
    $("#movementSuggestions").classList.remove("active");
    renderSelectedMovementStock();
  }

  function enforceNaturalNumberInput(event) {
    const integerPart = event.target.value.split(/[.,eE+-]/)[0];
    const digitsOnly = integerPart.replace(/\D/g, "");
    event.target.value = digitsOnly.replace(/^0+(?=\d)/, "");
  }

  function setMovementDateToday() {
    $("#movementDate").value = todayInputValue();
  }

  function renderHistoryTable() {
    const rows = getFilteredHistory();
    const numbers = getMovementNumbers();

    $("#historyTableBody").innerHTML = rows.length
      ? rows.map((movement) => renderHistoryRow(movement, numbers.get(movement.id))).join("")
      : `<tr><td colspan="15" class="empty-state">No hay movimientos para los filtros seleccionados.</td></tr>`;
  }

  function renderHistoryRow(movement, number) {
    return `
      <tr>
        <td class="numeric">${number || ""}</td>
        <td>${formatDate(movement.fechaMovimiento)}</td>
        <td class="numeric">${movement.dia}</td>
        <td>${MONTHS[movement.mes - 1] || movement.mes}</td>
        <td class="numeric">${movement.anio}</td>
        <td class="mono">${escapeHtml(movement.codigoInserto)}</td>
        <td>${escapeHtml(movement.descripcion)}</td>
        <td>${escapeHtml(movement.subfamilia)}</td>
        <td class="${movement.tipoMovimiento === "Entrada" ? "mov-entrada" : "mov-salida"}">${movement.tipoMovimiento}</td>
        <td class="numeric">${formatNumber(movement.cantidad)}</td>
        <td class="numeric">${formatNumber(movement.stockAnterior)}</td>
        <td class="numeric">${formatNumber(movement.stockPosterior)}</td>
        <td>${escapeHtml(movement.comentario)}</td>
        <td>${escapeHtml(movement.usuario)}</td>
        <td>${formatDateTime(movement.fechaHoraRegistro)}</td>
      </tr>
    `;
  }

  function getFilteredHistory() {
    const query = normalizedText($("#historySearch").value);
    const selectedDate = $("#historyDate").value;
    const selectedMonth = toNumber($("#historyMonth").value, 0);
    const selectedType = $("#historyType").value;
    const selectedSubfamily = $("#historySubfamily").value;

    return state.movimientos
      .filter((movement) => {
        const matchesQuery = !query || normalizedText(`${movement.codigoInserto} ${movement.descripcion} ${movement.subfamilia}`).includes(query);
        const matchesDate = !selectedDate || movement.fechaMovimiento === selectedDate;
        const matchesMonth = !selectedMonth || movement.mes === selectedMonth;
        const matchesType = !selectedType || movement.tipoMovimiento === selectedType;
        const matchesSubfamily = !selectedSubfamily || movement.subfamilia === selectedSubfamily;
        return matchesQuery && matchesDate && matchesMonth && matchesType && matchesSubfamily;
      })
      .sort((a, b) => compareDateTimeDesc(a.fechaHoraRegistro, b.fechaHoraRegistro));
  }

  function getMovementNumbers() {
    const map = new Map();
    [...state.movimientos]
      .sort((a, b) => compareDateTimeAsc(a.fechaHoraRegistro, b.fechaHoraRegistro))
      .forEach((movement, index) => map.set(movement.id, index + 1));
    return map;
  }

  function exportHistoryCsv() {
    const rows = historyExportRows(getFilteredHistory());
    if (!rows.length) {
      showToast("warning", "Sin datos", "No hay movimientos filtrados para exportar.");
      return;
    }

    const csv = jsonToCsv(rows);
    downloadBlob(csv, "historial_insertos.csv", "text/csv;charset=utf-8");
    showToast("success", "CSV exportado", "El historial filtrado fue descargado.");
  }

  function exportHistoryExcel() {
    const rows = historyExportRows(getFilteredHistory());
    if (!rows.length) {
      showToast("warning", "Sin datos", "No hay movimientos filtrados para exportar.");
      return;
    }

    if (!window.XLSX) {
      showToast("warning", "SheetJS no disponible", "Se descargara un CSV como respaldo.");
      downloadBlob(jsonToCsv(rows), "historial_insertos.csv", "text/csv;charset=utf-8");
      return;
    }

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Historial");
    XLSX.writeFile(workbook, "historial_insertos.xlsx");
    showToast("success", "Excel exportado", "El historial filtrado fue descargado en formato XLSX.");
  }

  function historyExportRows(rows) {
    const numbers = getMovementNumbers();
    return rows.map((movement) => ({
      "Numero de registro": numbers.get(movement.id),
      Fecha: movement.fechaMovimiento,
      Dia: movement.dia,
      Mes: MONTHS[movement.mes - 1] || movement.mes,
      Año: movement.anio,
      Codigo: movement.codigoInserto,
      Descripcion: movement.descripcion,
      Subfamilia: movement.subfamilia,
      "Tipo de movimiento": movement.tipoMovimiento,
      Cantidad: movement.cantidad,
      "Stock anterior": movement.stockAnterior,
      "Stock posterior": movement.stockPosterior,
      Comentario: movement.comentario,
      Usuario: movement.usuario,
      "Fecha y hora de registro": movement.fechaHoraRegistro,
    }));
  }

  function renderDashboard() {
    renderKpis();
    renderDashboardTables();
    renderCharts();
  }

  function renderKpis() {
    const current = new Date();
    const selectedMonth = toNumber($("#dashMonth").value, 0) || current.getMonth() + 1;
    const selectedYear = toNumber($("#dashYear").value, 0) || current.getFullYear();
    const monthMovements = state.movimientos.filter((movement) => movement.mes === selectedMonth && movement.anio === selectedYear);
    const entradasMes = sumBy(monthMovements.filter((item) => item.tipoMovimiento === "Entrada"), "cantidad");
    const salidasMes = sumBy(monthMovements.filter((item) => item.tipoMovimiento === "Salida"), "cantidad");
    const lowStock = state.insertos.filter((item) => stockState(item.stockActual, item.stockMinimo) === "Stock bajo").length;
    const zeroStock = state.insertos.filter((item) => stockState(item.stockActual, item.stockMinimo) === "Sin stock").length;
    const filteredMovements = getDashboardMovements();
    const mostConsumed = topGrouped(filteredMovements.filter((item) => item.tipoMovimiento === "Salida"), "codigoInserto", "cantidad", 1)[0];
    const mostMovedSubfamily = topGrouped(filteredMovements, "subfamilia", "cantidad", 1)[0];

    const kpis = [
      ["Total insertos registrados", state.insertos.length],
      ["Total stock general", formatNumber(sumBy(state.insertos, "stockActual"))],
      [`Entradas de ${MONTHS[selectedMonth - 1]}`, formatNumber(entradasMes)],
      [`Salidas de ${MONTHS[selectedMonth - 1]}`, formatNumber(salidasMes)],
      ["Insertos con stock bajo", lowStock],
      ["Insertos sin stock", zeroStock],
      ["Inserto mas consumido", mostConsumed ? mostConsumed.key : "Sin consumo"],
      ["Subfamilia con mayor movimiento", mostMovedSubfamily ? mostMovedSubfamily.key : "Sin movimiento"],
    ];

    $("#kpiGrid").innerHTML = kpis.map(([label, value]) => `
      <article class="kpi">
        <span>${escapeHtml(label)}</span>
        <strong>${escapeHtml(String(value))}</strong>
      </article>
    `).join("");
  }

  function renderDashboardTables() {
    const stockRows = getDashboardStockRows().slice(0, 40);
    $("#dashStockTableBody").innerHTML = stockRows.length
      ? stockRows.map((item) => {
        const estado = stockState(item.stockActual, item.stockMinimo);
        return `
          <tr>
            <td class="mono">${escapeHtml(item.codigo)}</td>
            <td>${escapeHtml(item.descripcion)}</td>
            <td>${escapeHtml(item.subfamilia)}</td>
            <td class="numeric">${formatNumber(item.stockActual)}</td>
            <td><span class="status-badge ${estadoClass(estado)}">${estado}</span></td>
          </tr>
        `;
      }).join("")
      : `<tr><td colspan="5" class="empty-state">Sin resultados de stock.</td></tr>`;

    const movementRows = movementSummaryRows(getDashboardMovements()).slice(0, 40);
    $("#dashMovementTableBody").innerHTML = movementRows.length
      ? movementRows.map((item) => `
        <tr>
          <td><span class="mono">${escapeHtml(item.codigo)}</span><br>${escapeHtml(item.descripcion)}</td>
          <td class="numeric mov-entrada">${formatNumber(item.entradas)}</td>
          <td class="numeric mov-salida">${formatNumber(item.salidas)}</td>
          <td class="numeric">${formatNumber(item.neto)}</td>
        </tr>
      `).join("")
      : `<tr><td colspan="4" class="empty-state">Sin movimientos para los filtros aplicados.</td></tr>`;
  }

  function renderCharts() {
    const movements = getDashboardMovements();
    const salidas = movements.filter((movement) => movement.tipoMovimiento === "Salida");
    const query = normalizedText($("#dashInsertSearch").value);
    const selectedMonth = toNumber($("#dashMonth").value, 0);
    const selectedYear = toNumber($("#dashYear").value, 0);
    const allowGeneral = $("#dashAllowGeneral").checked;
    const canRenderChart = Boolean(query || selectedMonth || selectedYear || allowGeneral);

    if (!canRenderChart) {
      renderRanking([]);
      $("#consumptionChartTitle").textContent = "Consumo de inserto por mes";
      clearChart("consumption", "consumptionChart", "Sin grafico general activo.");
      return;
    }

    const chartRows = query
      ? monthlyConsumptionRows(salidas)
      : topGrouped(salidas, "codigoInserto", "cantidad", 12);

    renderRanking(chartRows);
    $("#consumptionChartTitle").textContent = query
      ? "Consumo mensual del inserto filtrado"
      : "Consumo por inserto filtrado";

    if (!chartRows.length) {
      clearChart("consumption", "consumptionChart", "Sin consumo para los filtros actuales.");
      return;
    }

    if (!window.Chart) {
      drawCanvasMessage("consumptionChart", "Chart.js no esta disponible.");
      return;
    }

    updateChart("consumption", "consumptionChart", {
      type: "bar",
      data: {
        labels: chartRows.map((item) => item.key),
        datasets: [{
          label: "Cantidad consumida",
          data: chartRows.map((item) => item.total),
          backgroundColor: "#ffb23f",
          borderColor: "#ffcf82",
          borderWidth: 1,
        }],
      },
      options: chartOptions(),
    });
  }

  function renderRanking(rows) {
    const max = rows.reduce((highest, item) => Math.max(highest, item.total), 1);
    $("#rankingList").innerHTML = rows.length
      ? rows.slice(0, 8).map((item, index) => {
        const inserto = state.insertos.find((candidate) => candidate.codigo === item.key);
        const width = Math.max(5, (item.total / max) * 100);
        return `
          <div class="rank-row">
            <div class="rank-label">
              <strong>${index + 1}. ${escapeHtml(item.key)}</strong>
              <span>${escapeHtml(inserto ? inserto.descripcion : "")}</span>
            </div>
            <strong>${formatNumber(item.total)}</strong>
            <div class="rank-bar"><i style="width:${width}%"></i></div>
          </div>
        `;
      }).join("")
      : `<div class="empty-state">No hay salidas registradas con los filtros actuales.</div>`;
  }

  function getDashboardMovements() {
    const query = normalizedText($("#dashInsertSearch").value);
    const selectedMonth = toNumber($("#dashMonth").value, 0);
    const selectedYear = toNumber($("#dashYear").value, 0);

    return state.movimientos.filter((movement) => {
      const matchesQuery = !query || normalizedText(`${movement.codigoInserto} ${movement.descripcion} ${movement.subfamilia}`).includes(query);
      const matchesMonth = !selectedMonth || movement.mes === selectedMonth;
      const matchesYear = !selectedYear || movement.anio === selectedYear;
      return matchesQuery && matchesMonth && matchesYear;
    });
  }

  function getDashboardStockRows() {
    const query = normalizedText($("#dashInsertSearch").value);

    return sortInsertos(state.insertos.filter((item) => {
      const matchesQuery = !query || normalizedText(`${item.codigo} ${item.descripcion} ${item.subfamilia}`).includes(query);
      return matchesQuery;
    }), "stockAsc");
  }

  async function codigoExistsInSupabase(codigo) {
    if (state.storageMode !== "supabase" || !state.supabase) {
      return false;
    }

    try {
      const { data, error } = await state.supabase
        .from(SUPABASE_TABLES.insertos)
        .select("id")
        .eq("codigo", codigo)
        .maybeSingle();

      if (error) {
        throw error;
      }
      return Boolean(data);
    } catch (error) {
      console.error("No se pudo validar codigo en Supabase", error);
      showToast("warning", "Validacion local", "No se pudo consultar Supabase para validar duplicados.");
      return false;
    }
  }

  async function saveNewInserto(event) {
    event.preventDefault();

    const codigo = $("#newCode").value.trim();
    const descripcion = $("#newDescription").value.trim();
    const subfamilia = $("#newSubfamily").value.trim();
    const stockActual = toNumber($("#newInitialStock").value, -1);
    const unidad = $("#newUnit").value.trim() || "UND";
    const stockMinimo = toNumber($("#newMinimumStock").value, -1);
    const comentario = $("#newComment").value.trim() || "Registro inicial de nuevo inserto";

    if (!codigo || !descripcion || !subfamilia) {
      showToast("error", "Campos obligatorios", "Complete codigo, descripcion y subfamilia.");
      return;
    }
    if (!Number.isInteger(stockActual) || !Number.isInteger(stockMinimo) || stockActual < 0 || stockMinimo < 0) {
      showToast("error", "Stock invalido", "El stock inicial y el minimo deben ser numeros enteros no negativos.");
      return;
    }
    if (state.insertos.some((item) => normalizedText(item.codigo) === normalizedText(codigo))) {
      showToast("error", "Codigo duplicado", "Ya existe un inserto registrado con ese codigo.");
      return;
    }
    if (await codigoExistsInSupabase(codigo)) {
      showToast("error", "Codigo duplicado", "Ese codigo ya existe en Supabase.");
      return;
    }

    const inserto = normalizeInserto({
      id: makeId("ins"),
      codigo,
      descripcion,
      subfamilia,
      stockActual,
      stockMinimo,
      unidad,
      fechaCreacion: new Date().toISOString(),
    });

    state.insertos.push(inserto);
    if (stockActual > 0) {
      state.movimientos.push(createMovement({
        fechaMovimiento: todayInputValue(),
        inserto,
        tipoMovimiento: "Entrada",
        cantidad: stockActual,
        stockAnterior: 0,
        stockPosterior: stockActual,
        comentario,
        usuario: "Alta de catalogo",
      }));
    }

    const wasSupabase = state.storageMode === "supabase";
    const synced = await saveData();
    $("#newInsertForm").reset();
    $("#newUnit").value = "UND";
    $("#newInitialStock").value = "0";
    $("#newMinimumStock").value = "2";
    renderAll();
    showToast(
      synced || !wasSupabase ? "success" : "warning",
      synced ? "Inserto sincronizado" : "Inserto registrado",
      synced
        ? "El item fue agregado en Supabase."
        : "El item fue agregado en este navegador.",
    );
  }

  function mergeInsertosPreservingCurrentStock(importedInsertos) {
    const currentByCode = new Map(state.insertos.map((item) => [normalizedText(item.codigo), item]));
    const importedCodes = new Set(importedInsertos.map((item) => normalizedText(item.codigo)));
    const merged = importedInsertos.map((item) => {
      const current = currentByCode.get(normalizedText(item.codigo));
      return current
        ? normalizeInserto({
          ...current,
          descripcion: item.descripcion || current.descripcion,
          subfamilia: item.subfamilia || current.subfamilia,
          unidad: item.unidad || current.unidad,
        })
        : item;
    });

    state.insertos.forEach((item) => {
      if (!importedCodes.has(normalizedText(item.codigo))) {
        merged.push(item);
      }
    });

    return merged;
  }

  function mergeMovimientos(importedMovimientos) {
    const currentById = new Map(state.movimientos.map((item) => [item.id, item]));
    const merged = [...state.movimientos];

    importedMovimientos.forEach((movement) => {
      if (!currentById.has(movement.id)) {
        merged.push(movement);
      }
    });

    return merged;
  }

  async function handleExcelImport(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    if (!window.XLSX) {
      showToast("error", "SheetJS no disponible", "No se pudo leer Excel. Verifique conexion a internet o cargue con los datos semilla.");
      return;
    }
    const importMessage = state.storageMode === "supabase"
      ? "La importacion agregara o actualizara datos base en Supabase y conservara movimientos ya registrados. ¿Desea continuar?"
      : "La importacion reemplazara el stock y el historial guardado localmente. ¿Desea continuar?";

    if (!confirm(importMessage)) {
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array", cellDates: true });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1, raw: true, defval: null });
      const seed = buildSeedFromExcelRows(rows, file.name);

      const importedInsertos = seed.insertos.map(normalizeInserto);
      const importedMovimientos = seed.movimientos.map(normalizeMovement);

      if (state.storageMode === "supabase") {
        state.insertos = mergeInsertosPreservingCurrentStock(importedInsertos);
        state.movimientos = mergeMovimientos(importedMovimientos);
      } else {
        state.insertos = importedInsertos;
        state.movimientos = importedMovimientos;
      }

      state.selectedInserto = null;
      const wasSupabase = state.storageMode === "supabase";
      const synced = await saveData();
      resetMovementForm();
      renderAll();
      showToast(
        synced || !wasSupabase ? "success" : "warning",
        synced ? "Excel sincronizado" : "Excel importado",
        `${state.insertos.length} insertos y ${state.movimientos.length} movimientos disponibles.`,
      );
    } catch (error) {
      console.error(error);
      showToast("error", "Error al importar", "Revise que el Excel tenga columnas de codigo, descripcion, subfamilia, unidad y stock actual.");
    }
  }

  function buildSeedFromExcelRows(rows, sourceName) {
    if (!rows.length) {
      throw new Error("Hoja vacia");
    }

    const headers = rows[0];
    const columns = findExcelColumns(headers);
    const excludedColumns = new Set(Object.values(columns).filter((value) => Number.isInteger(value)));
    const monthColumns = headers
      .map((header, index) => ({ index, date: parseExcelMonthHeader(header) }))
      .filter((item) => item.date && !excludedColumns.has(item.index));

    const insertos = [];
    const movimientos = [];
    const seenCodes = new Set();
    const now = new Date().toISOString();
    let movementCounter = 1;

    rows.slice(1).forEach((row, rowIndex) => {
      const codigo = String(row[columns.codigo] || "").trim();
      if (!codigo || seenCodes.has(normalizedText(codigo))) {
        return;
      }
      seenCodes.add(normalizedText(codigo));

      const descripcion = String(row[columns.descripcion] || "").trim();
      const subfamilia = String(row[columns.subfamilia] || "").trim();
      const unidad = String(row[columns.unidad] || "UND").trim() || "UND";
      const stockActual = toNumber(row[columns.stock], 0);
      const stockMinimo = 2;
      const inserto = normalizeInserto({
        id: `ins_excel_${String(rowIndex + 1).padStart(4, "0")}`,
        codigo,
        descripcion,
        subfamilia,
        stockActual,
        stockMinimo,
        unidad,
        fechaCreacion: now,
      });
      insertos.push(inserto);

      const monthly = monthColumns
        .map((column) => ({
          fecha: column.date,
          cantidad: Math.abs(toNumber(row[column.index], 0)),
          tipoMovimiento: toNumber(row[column.index], 0) >= 0 ? "Salida" : "Entrada",
        }))
        .filter((movement) => movement.cantidad > 0)
        .sort((a, b) => a.fecha - b.fecha);

      let runningStock = stockActual;
      const computed = [];
      [...monthly].reverse().forEach((movement) => {
        let stockAnterior;
        const stockPosterior = runningStock;
        if (movement.tipoMovimiento === "Salida") {
          stockAnterior = runningStock + movement.cantidad;
        } else {
          stockAnterior = Math.max(0, runningStock - movement.cantidad);
        }
        runningStock = stockAnterior;
        computed.push({ ...movement, stockAnterior, stockPosterior });
      });

      computed.reverse().forEach((movement) => {
        const fechaMovimiento = dateObjectToInput(movement.fecha);
        const parts = dateParts(fechaMovimiento);
        movimientos.push(normalizeMovement({
          id: `mov_excel_${String(movementCounter).padStart(5, "0")}`,
          fechaMovimiento,
          dia: 1,
          mes: parts.mes,
          anio: parts.anio,
          codigoInserto: codigo,
          descripcion,
          subfamilia,
          tipoMovimiento: movement.tipoMovimiento,
          cantidad: movement.cantidad,
          stockAnterior: movement.stockAnterior,
          stockPosterior: movement.stockPosterior,
          comentario: `Consumo historico importado de ${sourceName} (${String(parts.mes).padStart(2, "0")}/${parts.anio})`,
          usuario: "Importacion Excel",
          fechaHoraRegistro: new Date(parts.anio, parts.mes - 1, 1, 8, 0, 0).toISOString(),
        }));
        movementCounter += 1;
      });
    });

    return { source: sourceName, generatedAt: now, insertos, movimientos };
  }

  function findExcelColumns(headers) {
    const normalized = headers.map(normalizedText);
    const columns = {};

    normalized.forEach((header, index) => {
      if (["codigo", "cod", "item", "inserto"].includes(header)) {
        columns.codigo = index;
      } else if (header.includes("descripcion")) {
        columns.descripcion = index;
      } else if (header.includes("subfamilia") || header.includes("sub familia")) {
        columns.subfamilia = index;
      } else if (["und", "unidad", "unid"].includes(header)) {
        columns.unidad = index;
      } else if (header.includes("stock actual")) {
        columns.stock = index;
      } else if (header.includes("inventario")) {
        columns.inventario = index;
      } else if (header.includes("total salida")) {
        columns.totalSalida = index;
      }
    });

    ["codigo", "descripcion", "subfamilia", "unidad", "stock"].forEach((key) => {
      if (!Number.isInteger(columns[key])) {
        throw new Error(`Falta columna ${key}`);
      }
    });
    return columns;
  }

  function parseExcelMonthHeader(value) {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      return new Date(value.getFullYear(), value.getMonth(), 1);
    }
    if (typeof value === "number" && window.XLSX?.SSF?.parse_date_code) {
      const parsed = XLSX.SSF.parse_date_code(value);
      if (parsed?.y && parsed?.m) {
        return new Date(parsed.y, parsed.m - 1, 1);
      }
    }
    if (typeof value === "string") {
      const clean = normalizedText(value);
      const numericDate = clean.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
      if (numericDate) {
        const year = normalizeYear(numericDate[3]);
        return new Date(year, Number(numericDate[2]) - 1, 1);
      }
      const yearMatch = clean.match(/(20\d{2}|19\d{2})/);
      const month = monthFromText(clean);
      if (yearMatch && month) {
        return new Date(Number(yearMatch[1]), month - 1, 1);
      }
    }
    return null;
  }

  function monthFromText(text) {
    const map = {
      enero: 1,
      ene: 1,
      febrero: 2,
      feb: 2,
      marzo: 3,
      mar: 3,
      abril: 4,
      abr: 4,
      mayo: 5,
      may: 5,
      junio: 6,
      jun: 6,
      julio: 7,
      jul: 7,
      agosto: 8,
      ago: 8,
      septiembre: 9,
      setiembre: 9,
      sep: 9,
      set: 9,
      octubre: 10,
      oct: 10,
      noviembre: 11,
      nov: 11,
      diciembre: 12,
      dic: 12,
    };
    return Object.entries(map).find(([key]) => text.includes(key))?.[1] || 0;
  }

  function normalizeYear(value) {
    const year = Number(value);
    return year < 100 ? 2000 + year : year;
  }

  function movementSummaryRows(movements) {
    const map = new Map();
    movements.forEach((movement) => {
      if (!map.has(movement.codigoInserto)) {
        map.set(movement.codigoInserto, {
          codigo: movement.codigoInserto,
          descripcion: movement.descripcion,
          entradas: 0,
          salidas: 0,
          neto: 0,
        });
      }
      const row = map.get(movement.codigoInserto);
      if (movement.tipoMovimiento === "Entrada") {
        row.entradas += movement.cantidad;
      } else {
        row.salidas += movement.cantidad;
      }
      row.neto = row.entradas - row.salidas;
    });

    return [...map.values()].sort((a, b) => (b.salidas - a.salidas) || (b.entradas - a.entradas));
  }

  function monthlyMovementRows(movements) {
    const map = new Map();
    movements.forEach((movement) => {
      const key = `${movement.anio}-${String(movement.mes).padStart(2, "0")}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          label: `${MONTHS[movement.mes - 1]?.slice(0, 3) || movement.mes} ${movement.anio}`,
          entradas: 0,
          salidas: 0,
        });
      }
      const row = map.get(key);
      if (movement.tipoMovimiento === "Entrada") {
        row.entradas += movement.cantidad;
      } else {
        row.salidas += movement.cantidad;
      }
    });
    return [...map.values()].sort((a, b) => a.key.localeCompare(b.key));
  }

  function monthlyConsumptionRows(movements) {
    return monthlyMovementRows(movements)
      .map((row) => ({ key: row.label, total: row.salidas }))
      .filter((row) => row.total > 0);
  }

  function clearChart(key, canvasId, message) {
    if (state.charts[key]) {
      state.charts[key].destroy();
      state.charts[key] = null;
    }
    drawCanvasMessage(canvasId, message);
  }

  function updateChart(key, canvasId, config) {
    const canvas = $(`#${canvasId}`);
    if (!canvas) {
      return;
    }
    if (state.charts[key]) {
      state.charts[key].destroy();
    }
    state.charts[key] = new Chart(canvas, config);
  }

  function chartOptions(extra = {}) {
    return {
      responsive: true,
      maintainAspectRatio: false,
      indexAxis: extra.indexAxis || "x",
      plugins: {
        legend: {
          labels: { color: "#f4f8fb" },
        },
      },
      scales: {
        x: {
          ticks: { color: "#b7c6d5" },
          grid: { color: "rgba(183, 198, 213, 0.12)" },
        },
        y: {
          ticks: {
            color: "#b7c6d5",
            precision: 0,
            callback: (value) => Number.isInteger(Number(value)) ? value : "",
          },
          grid: { color: "rgba(183, 198, 213, 0.12)" },
          beginAtZero: true,
        },
      },
    };
  }

  function drawCanvasMessage(canvasId, message) {
    const canvas = $(`#${canvasId}`);
    if (!canvas) {
      return;
    }
    const context = canvas.getContext("2d");
    const width = canvas.clientWidth || 600;
    const height = 220;
    canvas.width = width;
    canvas.height = height;
    context.clearRect(0, 0, width, height);
    context.fillStyle = "#9fb0bf";
    context.font = "14px Segoe UI, Arial";
    context.textAlign = "center";
    context.fillText(message, width / 2, height / 2);
  }

  function sortInsertos(rows, sort) {
    const sorted = [...rows];
    if (sort === "stockDesc") {
      return sorted.sort((a, b) => b.stockActual - a.stockActual);
    }
    if (sort === "stockAsc") {
      return sorted.sort((a, b) => a.stockActual - b.stockActual);
    }
    if (sort === "subfamilia") {
      return sorted.sort((a, b) => a.subfamilia.localeCompare(b.subfamilia) || a.descripcion.localeCompare(b.descripcion));
    }
    return sorted.sort((a, b) => a.descripcion.localeCompare(b.descripcion));
  }

  function topGrouped(rows, keyField, valueField, limit) {
    const map = new Map();
    rows.forEach((row) => {
      const key = row[keyField] || "Sin clasificar";
      map.set(key, (map.get(key) || 0) + toNumber(row[valueField], 0));
    });
    return [...map.entries()]
      .map(([key, total]) => ({ key, total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, limit);
  }

  function sumBy(rows, field) {
    return rows.reduce((total, row) => total + toNumber(row[field], 0), 0);
  }

  function stockState(stock, minimum) {
    if (stock <= 0) {
      return "Sin stock";
    }
    if (stock <= minimum) {
      return "Stock bajo";
    }
    return "Stock suficiente";
  }

  function estadoClass(estado) {
    if (estado === "Sin stock") {
      return "estado-sin";
    }
    if (estado === "Stock bajo") {
      return "estado-bajo";
    }
    return "estado-suficiente";
  }

  function dateParts(dateValue) {
    const [anio, mes, dia] = String(dateValue || todayInputValue()).split("-").map(Number);
    return {
      dia: dia || 1,
      mes: mes || 1,
      anio: anio || new Date().getFullYear(),
    };
  }

  function todayInputValue() {
    return dateObjectToInput(new Date());
  }

  function dateObjectToInput(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function formatDate(dateValue) {
    const parts = dateParts(dateValue);
    return `${String(parts.dia).padStart(2, "0")}/${String(parts.mes).padStart(2, "0")}/${parts.anio}`;
  }

  function formatDateTime(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return "";
    }
    return date.toLocaleString("es-PE", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function compareDateTimeDesc(a, b) {
    return new Date(b).getTime() - new Date(a).getTime();
  }

  function compareDateTimeAsc(a, b) {
    return new Date(a).getTime() - new Date(b).getTime();
  }

  function toNumber(value, fallback = 0) {
    if (value === null || value === undefined || value === "") {
      return fallback;
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
    const parsed = Number(String(value).replace(",", ".").trim());
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function formatNumber(value) {
    return new Intl.NumberFormat("es-PE", { maximumFractionDigits: 2 }).format(toNumber(value, 0));
  }

  function normalizedText(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase();
  }

  function uniqueSorted(values) {
    return [...new Set(values)].sort((a, b) => a.localeCompare(b));
  }

  function makeId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function jsonToCsv(rows) {
    const headers = Object.keys(rows[0]);
    const lines = [headers.join(";")].concat(
      rows.map((row) => headers.map((header) => escapeCsv(row[header])).join(";")),
    );
    return `\uFEFF${lines.join("\n")}`;
  }

  function escapeCsv(value) {
    const text = String(value ?? "");
    if (/[;"\n\r]/.test(text)) {
      return `"${text.replace(/"/g, '""')}"`;
    }
    return text;
  }

  function downloadBlob(content, filename, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function showToast(type, title, message) {
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.innerHTML = `<strong>${escapeHtml(title)}</strong><span>${escapeHtml(message)}</span>`;
    $("#toastHost").appendChild(toast);
    setTimeout(() => toast.remove(), 5200);
  }
})();
