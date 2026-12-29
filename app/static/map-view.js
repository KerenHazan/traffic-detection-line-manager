const SVG_WIDTH = 1000;
const SVG_HEIGHT = 750;
const MIN_ENDPOINT_DISTANCE = 14;

export function directionLabel(direction) {
  return { forward: "Forward", backward: "Backward", both: "Both directions" }[direction] || direction;
}

export function hasDistinctEndpoints(start, end) {
  const dx = (start.x - end.x) * SVG_WIDTH;
  const dy = (start.y - end.y) * SVG_HEIGHT;
  return Math.hypot(dx, dy) >= MIN_ENDPOINT_DISTANCE;
}

function svgPoint(point) {
  return { x: point.x * SVG_WIDTH, y: point.y * SVG_HEIGHT };
}

function makeSvgElement(name, attributes = {}) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

export class MapView {
  constructor({ svg, savedLines, preview, onSelectLine, onStartDragging }) {
    this.svg = svg;
    this.savedLines = savedLines;
    this.preview = preview;
    this.onSelectLine = onSelectLine;
    this.onStartDragging = onStartDragging;
  }

  pointFromEvent(event) {
    const bounds = this.svg.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)),
    };
  }

  eventHitsLine(event) {
    return event.target.closest?.("[data-line-id]");
  }

  render(lines, selectedId, draft, selectedName, selectedDirection) {
    const visibleLines = lines.map((line) => line.id === selectedId && draft.length === 2
      ? {
          ...line,
          name: selectedName.trim() || line.name,
          start: draft[0],
          end: draft[1],
          direction: selectedDirection,
        }
      : line);
    this.savedLines.replaceChildren(...visibleLines.map((line) => this.drawLine(
      line,
      line.id === selectedId,
      selectedDirection,
    )));
    this.renderPreview(draft, selectedId);
  }

  drawLine(line, selected, selectedDirection) {
    const start = svgPoint(line.start);
    const end = svgPoint(line.end);
    const direction = selected ? selectedDirection : line.direction;
    const group = makeSvgElement("g", {
      class: `saved-line${selected ? " is-selected" : ""}`,
      "data-line-id": line.id,
      tabindex: "0",
      role: "button",
      "aria-label": `${line.name}, ${directionLabel(direction)}`,
    });
    const hitArea = makeSvgElement("line", {
      class: "hit-area",
      x1: start.x,
      y1: start.y,
      x2: end.x,
      y2: end.y,
    });
    const stroke = makeSvgElement("line", {
      class: "line-stroke",
      x1: start.x,
      y1: start.y,
      x2: end.x,
      y2: end.y,
    });
    if (direction === "forward" || direction === "both") stroke.setAttribute("marker-end", "url(#arrow)");
    if (direction === "backward" || direction === "both") stroke.setAttribute("marker-start", "url(#arrow-start)");
    group.append(hitArea, stroke);

    for (const [point, key, number] of [[start, "start", "1"], [end, "end", "2"]]) {
      group.append(makeSvgElement("circle", {
        class: "endpoint",
        cx: point.x,
        cy: point.y,
        r: selected ? 7 : 5,
      }));
      if (selected) {
        const handle = makeSvgElement("circle", {
          class: "endpoint-handle",
          "data-endpoint": key,
          cx: point.x,
          cy: point.y,
          r: 13,
          fill: "transparent",
          "aria-label": `Drag endpoint ${number}`,
        });
        handle.addEventListener("pointerdown", (event) => {
          this.onStartDragging(line.id, key, event);
        });
        group.append(handle);
      }
    }

    group.addEventListener("click", (event) => {
      event.stopPropagation();
      this.onSelectLine(line.id);
    });
    group.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        this.onSelectLine(line.id);
      }
    });
    return group;
  }

  renderPreview(draft, selectedId) {
    this.preview.replaceChildren();
    if (selectedId || !draft.length) return;
    const first = svgPoint(draft[0]);
    this.preview.append(makeSvgElement("circle", {
      class: "draft-point-start",
      cx: first.x,
      cy: first.y,
      r: 8,
    }));
    if (draft.length === 2) {
      const second = svgPoint(draft[1]);
      this.preview.prepend(makeSvgElement("line", {
        x1: first.x,
        y1: first.y,
        x2: second.x,
        y2: second.y,
      }));
      this.preview.append(makeSvgElement("circle", {
        class: "draft-point-end",
        cx: second.x,
        cy: second.y,
        r: 8,
      }));
    }
  }
}
