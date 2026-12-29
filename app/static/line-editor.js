import { hasDistinctEndpoints } from "./map-view.js";

const POINTS_OVERLAP_ERROR = "The start and end points are too close together. Choose a different end point.";

export class LineEditor {
  constructor({ elements, getLines, isLoading, refreshStatus, onChange, onSubmit }) {
    this.elements = elements;
    this.getLines = getLines;
    this.isLoading = isLoading;
    this.refreshStatus = refreshStatus;
    this.onChange = onChange;
    this.onSubmit = onSubmit;
    this.selectedId = null;
    this.draft = [];
    this.revision = 0;

    elements.name.addEventListener("input", () => this.handleNameInput());
    elements.direction.addEventListener("change", () => {
      this.revision += 1;
      this.onChange();
    });
    elements.form.addEventListener("submit", (event) => {
      void this.handleSubmit(event);
    });
    elements.cancel.addEventListener("click", () => this.beginNewLine(true));
  }

  get name() {
    return this.elements.name.value;
  }

  get direction() {
    return this.elements.direction.value;
  }

  render(mutationInFlight, imageReady) {
    this.elements.save.disabled = mutationInFlight || !imageReady || !this.isFormReady();
    this.elements.save.textContent = mutationInFlight
      ? "Saving…"
      : this.selectedId ? "Save changes" : "Save line";
  }

  isFormReady() {
    if (this.draft.length !== 2) return false;
    if (hasDistinctEndpoints(this.draft[0], this.draft[1])) return true;

    const savedLine = this.getLines().find((line) => line.id === this.selectedId);
    return savedLine !== undefined
      && Math.abs(this.draft[0].x - savedLine.start.x) < 1e-6
      && Math.abs(this.draft[0].y - savedLine.start.y) < 1e-6
      && Math.abs(this.draft[1].x - savedLine.end.x) < 1e-6
      && Math.abs(this.draft[1].y - savedLine.end.y) < 1e-6;
  }

  addPoint(point) {
    if (this.selectedId && !this.beginNewLine()) return;
    if (this.draft.length === 2) {
      this.draft[1] = point;
    } else {
      this.draft.push(point);
    }
    this.revision += 1;
    const pointsReady = this.updatePointFeedback();
    if (pointsReady) {
      this.elements.formError.textContent = "";
      this.elements.formHint.textContent = this.draft.length === 1
        ? "Point 1 marked. Select the end point."
        : "Both points are marked. Name the line and choose a direction.";
      this.refreshStatus(this.draft.length === 1 ? "Select the second point" : "Line ready to save");
    }
    this.onChange();
  }

  moveEndpoint(endpoint, point) {
    if (this.draft.length !== 2) return;
    const endpointIndex = endpoint === "start" ? 0 : 1;
    this.draft[endpointIndex] = point;
    this.revision += 1;
    this.updatePointFeedback();
    this.onChange();
  }

  beginNewLine(force = false) {
    if (
      !force
      && this.editorHasUnsavedChanges()
      && !window.confirm("Discard your unsaved line changes?")
    ) return false;

    this.revision += 1;
    this.resetEditor("Select two points on the image to get started.");
    this.refreshStatus(this.isLoading() ? "Loading saved lines" : "Select two points on the image");
    this.onChange();
    return true;
  }

  selectLine(lineId) {
    if (lineId === this.selectedId) return;
    if (
      this.editorHasUnsavedChanges()
      && !window.confirm("Discard your unsaved line changes?")
    ) return;
    const line = this.getLines().find((candidate) => candidate.id === lineId);
    if (!line) return;
    this.revision += 1;
    this.selectedId = line.id;
    this.draft = [line.start, line.end].map((point) => ({ ...point }));
    this.elements.name.value = line.name;
    this.elements.direction.value = line.direction;
    this.elements.formError.textContent = "";
    this.elements.name.removeAttribute("aria-invalid");
    this.elements.editorTitle.textContent = "Edit detection line";
    this.elements.editBadge.textContent = `#${line.id}`;
    this.elements.formHint.textContent = "Update the details or drag an endpoint on the image.";
    this.elements.cancel.classList.remove("hidden");
    this.refreshStatus(`Selected: ${line.name}`);
    this.onChange();
  }

  saveSucceeded(saved, editingId, submittedRevision) {
    if (!editingId && this.revision === submittedRevision) {
      this.revision += 1;
      this.resetEditor("Line saved. Select two points to draw another line.");
    } else if (this.revision === submittedRevision) {
      this.selectedId = saved.id;
      this.draft = [saved.start, saved.end].map((point) => ({ ...point }));
      this.elements.name.value = saved.name;
      this.elements.direction.value = saved.direction;
      this.elements.formError.textContent = "";
      this.elements.name.removeAttribute("aria-invalid");
      this.elements.editorTitle.textContent = "Edit detection line";
      this.elements.editBadge.textContent = `#${saved.id}`;
      this.elements.formHint.textContent = "Line saved. Continue editing or select another line.";
      this.elements.cancel.classList.remove("hidden");
    }
  }

  showError(message) {
    this.elements.formError.textContent = message;
  }

  editorHasUnsavedChanges() {
    if (this.selectedId) {
      const savedLine = this.getLines().find((line) => line.id === this.selectedId);
      if (!savedLine) return false;
      return this.name.trim() !== savedLine.name
        || this.direction !== savedLine.direction
        || this.draft[0]?.x !== savedLine.start.x
        || this.draft[0]?.y !== savedLine.start.y
        || this.draft[1]?.x !== savedLine.end.x
        || this.draft[1]?.y !== savedLine.end.y;
    }
    return this.draft.length > 0
      || this.name.trim().length > 0
      || this.direction !== "forward";
  }

  resetEditor(hint) {
    this.selectedId = null;
    this.draft = [];
    this.elements.form.reset();
    this.elements.direction.value = "forward";
    this.elements.formError.textContent = "";
    this.elements.name.removeAttribute("aria-invalid");
    this.elements.editorTitle.textContent = "New detection line";
    this.elements.editBadge.textContent = "New";
    this.elements.formHint.textContent = hint;
    this.elements.cancel.classList.add("hidden");
  }

  updatePointFeedback() {
    if (this.draft.length === 2 && !this.isFormReady()) {
      this.showError(POINTS_OVERLAP_ERROR);
      this.elements.formHint.textContent = "The points overlap or are too close. Move point 2 farther away.";
      this.refreshStatus("Choose a different end point", true);
      return false;
    }

    if (this.elements.formError.textContent === POINTS_OVERLAP_ERROR) {
      this.elements.formError.textContent = "";
      this.elements.formHint.textContent = this.selectedId
        ? "Endpoint updated. Save changes to apply the new position."
        : "Both points are marked. Name the line and choose a direction.";
      this.refreshStatus("Line ready to save");
    }
    return true;
  }

  handleNameInput() {
    this.revision += 1;
    this.elements.name.removeAttribute("aria-invalid");
    if (this.draft.length === 2 && !this.isFormReady()) {
      this.showError(POINTS_OVERLAP_ERROR);
    } else {
      this.elements.formError.textContent = "";
    }
    this.onChange();
  }

  async handleSubmit(event) {
    event.preventDefault();
    this.elements.formError.textContent = "";
    const name = this.name.trim();
    if (!name) {
      this.showError("Enter a name for the line.");
      this.elements.name.setAttribute("aria-invalid", "true");
      this.elements.name.focus();
      return;
    }
    if (this.draft.length !== 2) {
      this.showError("Select two points on the image.");
      return;
    }
    if (!this.isFormReady()) {
      this.showError(POINTS_OVERLAP_ERROR);
      return;
    }

    await this.onSubmit({
      payload: {
        name,
        direction: this.direction,
        start: this.draft[0],
        end: this.draft[1],
      },
      editingId: this.selectedId,
      submittedRevision: this.revision,
    });
  }
}
