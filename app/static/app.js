import { api } from "./api.js";
import { directionLabel, hasDistinctEndpoints, MapView } from "./map-view.js";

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
  imageReady: false,
  imageFailed: false,
};

const POINTS_OVERLAP_ERROR = "The start and end points are too close together. Choose a different end point.";

const elements = {
  stage: document.querySelector("#map-stage"),
  image: document.querySelector("#intersection-image"),
  imageError: document.querySelector("#map-error"),
  svg: document.querySelector("#line-layer"),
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

const mapView = new MapView({
  svg: elements.svg,
  savedLines: document.querySelector("#saved-lines"),
  preview: document.querySelector("#draw-preview"),
  onSelectLine: selectLine,
  onStartDragging(lineId, endpoint, event) {
    event.preventDefault();
    event.stopPropagation();
    state.dragging = { id: lineId, endpoint, moved: false };
    elements.svg.setPointerCapture(event.pointerId);
  },
});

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

function render() {
  mapView.render(
    state.lines,
    state.selectedId,
    state.draft,
    elements.name.value,
    elements.direction.value,
  );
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
    remove.title = `Delete ${line.name}`;
    remove.setAttribute("aria-label", `Delete ${line.name}`);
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
  elements.emptyTitle.textContent = state.loadFailed ? "Could not load lines" : "No lines yet";
  elements.emptyDescription.textContent = state.loadFailed
    ? "Check the server connection and try loading again."
    : "Select two points on the image to create the first line.";
  elements.retryLoad.classList.toggle("hidden", !state.loadFailed);
  elements.retryLoad.disabled = state.loading;
  elements.retryLoad.textContent = state.loading ? "Retrying…" : "Retry loading";
  elements.listLoading.classList.toggle("hidden", !state.loading);
  elements.mapLoading.classList.toggle("is-hidden", !state.loading);
  elements.imageError.classList.toggle("hidden", !state.imageFailed);
  elements.save.disabled = state.mutationInFlight || !state.imageReady || !isFormReady();
  elements.save.textContent = state.mutationInFlight ? "Saving…" : state.selectedId ? "Save changes" : "Save line";
}

function isFormReady() {
  if (state.draft.length !== 2) return false;
  if (hasDistinctEndpoints(state.draft[0], state.draft[1])) return true;

  const savedLine = state.lines.find((line) => line.id === state.selectedId);
  return savedLine !== undefined
    && Math.abs(state.draft[0].x - savedLine.start.x) < 1e-6
    && Math.abs(state.draft[0].y - savedLine.start.y) < 1e-6
    && Math.abs(state.draft[1].x - savedLine.end.x) < 1e-6
    && Math.abs(state.draft[1].y - savedLine.end.y) < 1e-6;
}

function updatePointFeedback() {
  if (state.draft.length === 2 && !isFormReady()) {
    showError(POINTS_OVERLAP_ERROR);
    elements.formHint.textContent = "The points overlap or are too close. Move point 2 farther away.";
    refreshStatus("Choose a different end point", true);
    return false;
  }

  if (elements.formError.textContent === POINTS_OVERLAP_ERROR) {
    elements.formError.textContent = "";
    elements.formHint.textContent = state.selectedId
      ? "Endpoint updated. Save changes to apply the new position."
      : "Both points are marked. Name the line and choose a direction.";
    refreshStatus("Line ready to save");
  }
  return true;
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
    refreshStatus("Lines are up to date");
  } catch (error) {
    state.loadFailed = true;
    refreshStatus("Could not load lines", true);
    showToast(error.message, true);
  } finally {
    state.loading = false;
    render();
  }
}

function resetEditor(hint) {
  state.selectedId = null;
  state.draft = [];
  elements.form.reset();
  elements.direction.value = "forward";
  elements.formError.textContent = "";
  elements.name.removeAttribute("aria-invalid");
  elements.editorTitle.textContent = "New detection line";
  elements.editBadge.textContent = "New";
  elements.formHint.textContent = hint;
  elements.cancel.classList.add("hidden");
}

function editorHasUnsavedChanges() {
  if (state.selectedId) {
    const savedLine = state.lines.find((line) => line.id === state.selectedId);
    if (!savedLine) return false;
    return elements.name.value.trim() !== savedLine.name
      || elements.direction.value !== savedLine.direction
      || state.draft[0]?.x !== savedLine.start.x
      || state.draft[0]?.y !== savedLine.start.y
      || state.draft[1]?.x !== savedLine.end.x
      || state.draft[1]?.y !== savedLine.end.y;
  }
  return state.draft.length > 0
    || elements.name.value.trim().length > 0
    || elements.direction.value !== "forward";
}

function beginNewLine(force = false) {
  if (
    !force
    && editorHasUnsavedChanges()
    && !window.confirm("Discard your unsaved line changes?")
  ) return false;

  state.editorRevision += 1;
  resetEditor("Select two points on the image to get started.");
  refreshStatus(state.loading ? "Loading saved lines" : "Select two points on the image");
  render();
  return true;
}

function selectLine(lineId) {
  if (lineId === state.selectedId) return;
  if (
    editorHasUnsavedChanges()
    && !window.confirm("Discard your unsaved line changes?")
  ) return;
  const line = state.lines.find((candidate) => candidate.id === lineId);
  if (!line) return;
  state.editorRevision += 1;
  state.selectedId = line.id;
  state.draft = [line.start, line.end].map((point) => ({ ...point }));
  elements.name.value = line.name;
  elements.direction.value = line.direction;
  elements.formError.textContent = "";
  elements.name.removeAttribute("aria-invalid");
  elements.editorTitle.textContent = "Edit detection line";
  elements.editBadge.textContent = `#${line.id}`;
  elements.formHint.textContent = "Update the details or drag an endpoint on the image.";
  elements.cancel.classList.remove("hidden");
  refreshStatus(`Selected: ${line.name}`);
  render();
}

function setDraftPoint(point) {
  if (state.selectedId && !beginNewLine()) return;
  if (state.draft.length === 2) {
    state.draft[1] = point;
  } else {
    state.draft.push(point);
  }
  state.editorRevision += 1;
  const pointsReady = updatePointFeedback();
  if (pointsReady) {
    elements.formError.textContent = "";
    elements.formHint.textContent = state.draft.length === 1
      ? "Point 1 marked. Select the end point."
      : "Both points are marked. Name the line and choose a direction.";
    refreshStatus(state.draft.length === 1 ? "Select the second point" : "Line ready to save");
  }
  render();
}

elements.svg.addEventListener("click", (event) => {
  if (!state.imageReady || state.imageFailed) return;
  if (mapView.eventHitsLine(event) || state.dragging?.moved) return;
  setDraftPoint(mapView.pointFromEvent(event));
});

elements.svg.addEventListener("pointermove", (event) => {
  if (!state.dragging) return;
  if (state.dragging.id !== state.selectedId || state.draft.length !== 2) return;
  state.dragging.moved = true;
  const endpointIndex = state.dragging.endpoint === "start" ? 0 : 1;
  state.draft[endpointIndex] = mapView.pointFromEvent(event);
  state.editorRevision += 1;
  updatePointFeedback();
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
  elements.name.removeAttribute("aria-invalid");
  if (state.draft.length === 2 && !isFormReady()) {
    showError(POINTS_OVERLAP_ERROR);
  } else {
    elements.formError.textContent = "";
  }
  elements.save.disabled = state.mutationInFlight || !state.imageReady || !isFormReady();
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
    showError("Enter a name for the line.");
    elements.name.setAttribute("aria-invalid", "true");
    elements.name.focus();
    return;
  }
  if (state.draft.length !== 2) {
    showError("Select two points on the image.");
    return;
  }
  if (!isFormReady()) {
    showError(POINTS_OVERLAP_ERROR);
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
  refreshStatus(editingId ? "Saving changes…" : "Saving line…");
  render();
  try {
    const saved = editingId ? await api.update(editingId, payload) : await api.create(payload);
    state.version += 1;
    state.lines = editingId
      ? state.lines.map((line) => line.id === saved.id ? saved : line)
      : [...state.lines, saved];
    if (!editingId && state.editorRevision === submittedRevision) {
      state.editorRevision += 1;
      resetEditor("Line saved. Select two points to draw another line.");
    } else if (state.editorRevision === submittedRevision) {
      state.selectedId = saved.id;
      state.draft = [saved.start, saved.end].map((point) => ({ ...point }));
      elements.name.value = saved.name;
      elements.direction.value = saved.direction;
      elements.formError.textContent = "";
      elements.name.removeAttribute("aria-invalid");
      elements.editorTitle.textContent = "Edit detection line";
      elements.editBadge.textContent = `#${saved.id}`;
      elements.formHint.textContent = "Line saved. Continue editing or select another line.";
      elements.cancel.classList.remove("hidden");
    }
    refreshStatus("Changes saved");
    showToast(editingId ? "Changes saved successfully" : "Line added successfully");
  } catch (error) {
    showError(error.message);
    showToast(error.message, true);
    refreshStatus(editingId ? "Could not save changes" : "Could not save line", true);
  } finally {
    state.mutationInFlight = false;
    render();
  }
});

async function deleteLine(line) {
  if (state.mutationInFlight) return;
  if (!window.confirm(`Delete the line "${line.name}"?`)) return;
  state.mutationInFlight = true;
  refreshStatus("Deleting line…");
  render();
  try {
    await api.delete(line.id);
    state.version += 1;
    state.lines = state.lines.filter((candidate) => candidate.id !== line.id);
    if (state.selectedId === line.id) beginNewLine(true);
    refreshStatus("Line deleted");
    showToast("Line deleted successfully");
  } catch (error) {
    showToast(error.message, true);
    refreshStatus("Could not delete the line", true);
  } finally {
    state.mutationInFlight = false;
    render();
  }
}

document.querySelector("#new-line-button").addEventListener("click", () => beginNewLine());
elements.cancel.addEventListener("click", () => beginNewLine(true));
elements.retryLoad.addEventListener("click", () => {
  state.loading = true;
  render();
  loadLines();
});

elements.image.addEventListener("load", () => {
  state.imageReady = true;
  state.imageFailed = false;
  render();
});
elements.image.addEventListener("error", () => {
  state.imageReady = false;
  state.imageFailed = true;
  refreshStatus("Intersection image unavailable", true);
  render();
});
if (elements.image.complete) {
  state.imageReady = elements.image.naturalWidth > 0;
  state.imageFailed = !state.imageReady;
}

render();
loadLines();
