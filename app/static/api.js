export const api = {
  async request(path, options = {}) {
    let response;
    try {
      response = await fetch(path, {
        ...options,
        headers: { "Content-Type": "application/json", ...options.headers },
      });
    } catch {
      throw new Error("Unable to connect to the server. Check that it is running and try again.");
    }

    if (!response.ok) {
      let message;
      if (response.status === 404) {
        message = "The line was not found. Refresh the list and try again.";
      } else {
        message = "The request failed. Please try again.";
        try {
          const body = await response.json();
          if (typeof body.detail === "string") message = body.detail;
          else if (Array.isArray(body.detail)) message = "The submitted details are invalid. Check the name, direction, and point locations.";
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
