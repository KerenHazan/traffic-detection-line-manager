const state = {
  lines: [],
  selectedId: null,
  draft: [],
  dragging: null,
  mutationInFlight: false,
  version: 0,
  editorRevision: 0,
  loading: true,
  loadFailed: false,
};

const elements = {
  stage: document.querySelector("#map-stage"),
  svg: document.querySelector("#line-layer"),
  savedLines: document.querySelector("#saved-lines"),
  preview: document.querySelector("#draw-preview"),
  form: document.querySelector("#line-form"),
  name: document.querySelector("#line-name"),
  direction: document.querySelector("#line-direction"),
  save: document.querySelector("#save-button"),
  cancel: document.querySelector("#cancel-button"),
  formError: document.querySelector("#form-error"),
  formHint: document.querySelector("#form-hint"),
  editorTitle: document.querySelector("#editor-title"),
  editBadge: document.querySelector("#edit-badge"),
  list: document.querySelector("#line-list"),
  count: document.querySelector("#line-count"),
  empty: document.querySelector("#empty-state"),
  emptyTitle: document.querySelector("#empty-title"),
  emptyDescription: document.querySelector("#empty-description"),
  retryLoad: document.querySelector("#retry-load"),
  listLoading: document.querySelector("#lines-loading"),
  mapLoading: document.querySelector("#map-loading"),
  mapStatus: document.querySelector("#map-status"),
  mapStatusContainer: document.querySelector(".map-status"),
  toast: document.querySelector("#toast"),
};

const api = {
  async request(path, options = {}) {
    let response;
    try {
      response = await fetch(path, {
        ...options,
        headers: { "Content-Type": "application/json", ...options.headers },
      });
    } catch {
      throw new Error("לא ניתן להתחבר לשרת. בדקי שהשרת פעיל ונסי שוב.");
    }

    if (!response.ok) {
      let message;
      if (response.status === 404) {
        message = "הקו לא נמצא. רענני את הרשימה ונסי שוב.";
      } else {
        message = "הבקשה נכשלה. נסי שוב.";
        try {
          const body = await response.json();
          if (typeof body.detail === "string") message = body.detail;
          else if (Array.isArray(body.detail)) message = "הנתונים אינם תקינים. בדקי את שם הקו, הכיוון ומיקום הנקודות.";
        } catch {
          // Keep the clear fallback for responses without a JSON error body.
        }
      }
      throw new Error(message);
    }
    return response.status === 204 ? null : response.json();
  },
  list() { return this.request("/api/lines"); },
  create(line) { return this.request("/api/lines", { method: "POST", body: JSON.stringify(line) }); },
  update(id, line) { return this.request(`/api/lines/${id}`, { method: "PUT", body: JSON.stringify(line) }); },
  delete(id) { return this.request(`/api/lines/${id}`, { method: "DELETE" }); },
};

function showToast(message, isError = false) {
  elements.toast.textContent = message;
  elements.toast.classList.toggle("is-error", isError);
  elements.toast.classList.add("is-visible");
  clearTimeout(showToast.timeout);
  showToast.timeout = setTimeout(() => elements.toast.classList.remove("is-visible"), 3200);
}

function showError(message) {
  elements.formError.textContent = message;
}

function pointFromEvent(event) {
  const bounds = elements.svg.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
    y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)),
  };
}

function svgPoint(point) {
  return { x: point.x * 1000, y: point.y * 750 };
}

function makeSvgElement(name, attributes = {}) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

function drawLine(line, selected) {
  const start = svgPoint(line.start);
  const end = svgPoint(line.end);
  const direction = selected ? elements.direction.value : line.direction;
  const group = makeSvgElement("g", {
    class: `saved-line${selected ? " is-selected" : ""}`,
    "data-line-id": line.id,
    tabindex: "0",
    role: "button",
    "aria-label": `${line.name}, ${directionLabel(direction)}`,
  });
  const hitArea = makeSvgElement("line", { class: "hit-area", x1: start.x, y1: start.y, x2: end.x, y2: end.y });
  const stroke = makeSvgElement("line", { class: "line-stroke", x1: start.x, y1: start.y, x2: end.x, y2: end.y });
  if (direction === "forward" || direction === "both") stroke.setAttribute("marker-end", "url(#arrow)");
  if (direction === "backward" || direction === "both") stroke.setAttribute("marker-start", "url(#arrow-start)");
  group.append(hitArea, stroke);

  for (const [point, key, number] of [[start, "start", "1"], [end, "end", "2"]]) {
    group.append(makeSvgElement("circle", { class: "endpoint", cx: point.x, cy: point.y, r: selected ? 7 : 5 }));
    if (selected) {
      group.append(makeSvgElement("circle", {
        class: "endpoint-handle",
        "data-endpoint": key,
        cx: point.x,
        cy: point.y,
        r: 13,
        fill: "transparent",
        "aria-label": `גרירת נקודה ${number}`,
      }));
    }
  }

  group.addEventListener("click", (event) => {
    event.stopPropagation();
    selectLine(line.id);
  });
  group.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      selectLine(line.id);
    }
  });
  group.querySelectorAll(".endpoint-handle").forEach((handle) => {
    handle.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      state.dragging = { id: line.id, endpoint: handle.dataset.endpoint, moved: false };
      elements.svg.setPointerCapture(event.pointerId);
    });
  });
  return group;
}

function renderPreview() {
  elements.preview.replaceChildren();
  if (state.selectedId || !state.draft.length) return;
  const first = svgPoint(state.draft[0]);
  elements.preview.append(makeSvgElement("circle", { cx: first.x, cy: first.y, r: 8 }));
  if (state.draft.length === 2) {
    const second = svgPoint(state.draft[1]);
    elements.preview.prepend(makeSvgElement("line", { x1: first.x, y1: first.y, x2: second.x, y2: second.y }));
    elements.preview.append(makeSvgElement("circle", { cx: second.x, cy: second.y, r: 8 }));
  }
}

function directionLabel(direction) {
  return { forward: "קדימה", backward: "אחורה", both: "דו־כיווני" }[direction] || direction;
}

function render() {
  const visibleLines = state.lines.map((line) => line.id === state.selectedId && state.draft.length === 2
    ? {
        ...line,
        name: elements.name.value.trim() || line.name,
        direction: elements.direction.value,
        start: state.draft[0],
        end: state.draft[1],
      }
    : line);
  elements.savedLines.replaceChildren(...visibleLines.map((line) => drawLine(line, line.id === state.selectedId)));
  elements.list.replaceChildren(...state.lines.map((line) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = `line-card${line.id === state.selectedId ? " is-selected" : ""}`;
    button.setAttribute("aria-pressed", String(line.id === state.selectedId));
    const icon = document.createElement("span");
    icon.className = "line-symbol";
    icon.textContent = line.direction === "backward" ? "←" : line.direction === "both" ? "↔" : "→";
    const copy = document.createElement("span");
    copy.className = "line-card-copy";
    const name = document.createElement("strong");
    name.textContent = line.name;
    const direction = document.createElement("small");
    direction.textContent = directionLabel(line.direction);
    copy.append(name, direction);
    button.append(icon, copy);
    button.addEventListener("click", () => selectLine(line.id));

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "delete-button";
    remove.textContent = "×";
    remove.title = `מחיקת ${line.name}`;
    remove.setAttribute("aria-label", `מחיקת ${line.name}`);
    remove.disabled = state.mutationInFlight;
    remove.addEventListener("click", async (event) => {
      event.stopPropagation();
      await deleteLine(line);
    });
    item.append(button, remove);
    return item;
  }));
  elements.count.textContent = String(state.lines.length);
  elements.empty.classList.toggle("hidden", state.lines.length > 0 || state.loading);
  elements.emptyTitle.textContent = state.loadFailed ? "טעינת הקווים נכשלה" : "עדיין אין קווים";
  elements.emptyDescription.textContent = state.loadFailed
    ? "בדקי את החיבור לשרת ונסי לטעון שוב."
    : "סמני שתי נקודות על התמונה כדי ליצור את הראשון.";
  elements.retryLoad.classList.toggle("hidden", !state.loadFailed);
  elements.listLoading.classList.toggle("hidden", !state.loading);
  elements.mapLoading.classList.toggle("is-hidden", !state.loading);
  elements.save.disabled = state.mutationInFlight || !isFormReady();
  elements.save.textContent = state.mutationInFlight ? "שומרת…" : state.selectedId ? "שמירת שינויים" : "שמירת קו";
  renderPreview();
}

function isFormReady() {
  return state.draft.length === 2
    && elements.name.value.trim().length > 0
    && (state.draft[0].x !== state.draft[1].x || state.draft[0].y !== state.draft[1].y);
}

function refreshStatus(text, isError = false) {
  elements.mapStatus.textContent = text;
  elements.mapStatusContainer.classList.toggle("is-error", isError);
}

async function loadLines() {
  const requestVersion = state.version;
  try {
    const lines = await api.list();
    if (requestVersion === state.version) state.lines = lines;
    state.loadFailed = false;
    refreshStatus("הקווים מסונכרנים");
  } catch (error) {
    state.loadFailed = true;
    refreshStatus("לא ניתן לטעון קווים", true);
    showToast(error.message, true);
  } finally {
    state.loading = false;
    render();
  }
}

function beginNewLine() {
  state.editorRevision += 1;
  state.selectedId = null;
  state.draft = [];
  elements.form.reset();
  elements.direction.value = "forward";
  elements.formError.textContent = "";
  elements.editorTitle.textContent = "הוספת קו חדש";
  elements.editBadge.textContent = "חדש";
  elements.formHint.textContent = "בחרי שתי נקודות על התמונה כדי להתחיל.";
  elements.cancel.classList.add("hidden");
  refreshStatus(state.loading ? "טוען קווים שמורים" : "סמני שתי נקודות על התמונה");
  render();
}

function selectLine(lineId) {
  const line = state.lines.find((candidate) => candidate.id === lineId);
  if (!line) return;
  state.editorRevision += 1;
  state.selectedId = line.id;
  state.draft = [line.start, line.end].map((point) => ({ ...point }));
  elements.name.value = line.name;
  elements.direction.value = line.direction;
  elements.formError.textContent = "";
  elements.editorTitle.textContent = "עריכת קו";
  elements.editBadge.textContent = `#${line.id}`;
  elements.formHint.textContent = "אפשר לעדכן פרטים או לגרור נקודה בתמונה.";
  elements.cancel.classList.remove("hidden");
  refreshStatus(`נבחר: ${line.name}`);
  render();
}

function setDraftPoint(point) {
  if (state.selectedId) beginNewLine();
  if (state.draft.length >= 2) state.draft = [];
  state.editorRevision += 1;
  state.draft.push(point);
  elements.formError.textContent = "";
  elements.formHint.textContent = state.draft.length === 1
    ? "נקודה 1 סומנה. סמני עכשיו נקודת סיום."
    : "שתי הנקודות סומנו. תני לקו שם ובחרי כיוון.";
  refreshStatus(state.draft.length === 1 ? "סמני נקודה שנייה" : "הקו מוכן לשמירה");
  render();
}

function eventHitsLine(event) {
  return event.target.closest?.("[data-line-id]");
}

elements.svg.addEventListener("click", (event) => {
  if (eventHitsLine(event) || state.dragging?.moved) return;
  setDraftPoint(pointFromEvent(event));
});

elements.svg.addEventListener("pointermove", (event) => {
  if (!state.dragging) return;
  const line = state.lines.find((candidate) => candidate.id === state.dragging.id);
  if (!line) return;
  state.dragging.moved = true;
  line[state.dragging.endpoint] = pointFromEvent(event);
  state.draft = [line.start, line.end].map((point) => ({ ...point }));
  state.editorRevision += 1;
  render();
});

elements.svg.addEventListener("pointerup", () => {
  state.dragging = null;
});
elements.svg.addEventListener("pointercancel", () => {
  state.dragging = null;
});

elements.name.addEventListener("input", () => {
  state.editorRevision += 1;
  elements.formError.textContent = "";
  elements.save.disabled = state.mutationInFlight || !isFormReady();
});
elements.direction.addEventListener("change", () => {
  state.editorRevision += 1;
  render();
});

elements.form.addEventListener("submit", async (event) => {
  event.preventDefault();
  elements.formError.textContent = "";
  const name = elements.name.value.trim();
  if (!name) {
    showError("יש להזין שם לקו.");
    elements.name.focus();
    return;
  }
  if (state.draft.length !== 2) {
    showError("יש לסמן שתי נקודות על התמונה.");
    return;
  }
  if (state.draft[0].x === state.draft[1].x && state.draft[0].y === state.draft[1].y) {
    showError("נקודות ההתחלה והסיום צריכות להיות שונות.");
    return;
  }

  const payload = {
    name,
    direction: elements.direction.value,
    start: state.draft[0],
    end: state.draft[1],
  };
  const editingId = state.selectedId;
  const submittedRevision = state.editorRevision;
  state.mutationInFlight = true;
  refreshStatus(editingId ? "שומרת שינויים…" : "שומרת קו…");
  render();
  try {
    const saved = editingId ? await api.update(editingId, payload) : await api.create(payload);
    state.version += 1;
    state.lines = editingId
      ? state.lines.map((line) => line.id === saved.id ? saved : line)
      : [...state.lines, saved];
    if (state.editorRevision === submittedRevision) {
      state.selectedId = saved.id;
      state.draft = [saved.start, saved.end].map((point) => ({ ...point }));
      elements.name.value = saved.name;
      elements.direction.value = saved.direction;
      elements.editorTitle.textContent = "עריכת קו";
      elements.editBadge.textContent = `#${saved.id}`;
      elements.formHint.textContent = "הקו נשמר. אפשר להמשיך לערוך או לבחור קו אחר.";
      elements.cancel.classList.remove("hidden");
    }
    refreshStatus("השינויים נשמרו");
    showToast(editingId ? "השינויים נשמרו בהצלחה" : "הקו נוסף בהצלחה");
  } catch (error) {
    showError(error.message);
    showToast(error.message, true);
  } finally {
    state.mutationInFlight = false;
    render();
  }
});

async function deleteLine(line) {
  if (state.mutationInFlight) return;
  if (!window.confirm(`למחוק את הקו "${line.name}"?`)) return;
  state.mutationInFlight = true;
  refreshStatus("מוחקת קו…");
  render();
  try {
    await api.delete(line.id);
    state.version += 1;
    state.lines = state.lines.filter((candidate) => candidate.id !== line.id);
    if (state.selectedId === line.id) beginNewLine();
    refreshStatus("הקו נמחק");
    showToast("הקו נמחק בהצלחה");
  } catch (error) {
    showToast(error.message, true);
    refreshStatus("המחיקה נכשלה", true);
  } finally {
    state.mutationInFlight = false;
    render();
  }
}

document.querySelector("#new-line-button").addEventListener("click", beginNewLine);
elements.cancel.addEventListener("click", beginNewLine);
elements.retryLoad.addEventListener("click", () => {
  state.loading = true;
  render();
  loadLines();
});

render();
loadLines();
