import os
import socket
import subprocess
import sys
import time
import urllib.request
from collections.abc import Iterator
from pathlib import Path

import pytest
from playwright.sync_api import Browser, Page, expect, sync_playwright


PROJECT_ROOT = Path(__file__).resolve().parents[1]


class LocalAppServer:
    def __init__(self, database_path: Path):
        self.database_path = database_path
        self.port = self._available_port()
        self.base_url = f"http://127.0.0.1:{self.port}"
        self.process: subprocess.Popen[bytes] | None = None

    @staticmethod
    def _available_port() -> int:
        with socket.socket() as server_socket:
            server_socket.bind(("127.0.0.1", 0))
            return server_socket.getsockname()[1]

    def start(self) -> None:
        environment = os.environ.copy()
        environment["TRAFFIC_DATABASE_PATH"] = str(self.database_path)
        environment["TRAFFIC_API_DELAY_SECONDS"] = "0"
        process = subprocess.Popen(
            [
                sys.executable,
                "-m",
                "uvicorn",
                "app.main:app",
                "--host",
                "127.0.0.1",
                "--port",
                str(self.port),
                "--log-level",
                "warning",
                "--no-access-log",
            ],
            cwd=PROJECT_ROOT,
            env=environment,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
        )
        self.process = process

        deadline = time.monotonic() + 15
        while time.monotonic() < deadline:
            if process.poll() is not None:
                raise RuntimeError(f"Test server exited unexpectedly:\n{self._read_log()}")
            try:
                with urllib.request.urlopen(self.base_url, timeout=0.25):
                    return
            except OSError:
                time.sleep(0.1)
        self.stop()
        raise RuntimeError(f"Test server did not start:\n{self._read_log()}")

    def stop(self) -> None:
        process = self.process
        if process is None or process.poll() is not None:
            return
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=5)
        self._read_log()

    def _read_log(self) -> str:
        if self.process is None:
            return ""
        output, _ = self.process.communicate(timeout=1)
        return output.decode("utf-8", errors="replace")


@pytest.fixture(scope="session")
def browser() -> Iterator[Browser]:
    with sync_playwright() as playwright:
        browser_instance = playwright.chromium.launch()
        yield browser_instance
        browser_instance.close()


@pytest.fixture
def page(browser: Browser) -> Iterator[Page]:
    context = browser.new_context(viewport={"width": 1280, "height": 900})
    page_instance = context.new_page()
    yield page_instance
    context.close()


@pytest.fixture
def app_server(tmp_path: Path) -> Iterator[LocalAppServer]:
    server = LocalAppServer(tmp_path / "lines.sqlite3")
    server.start()
    try:
        yield server
    finally:
        server.stop()
        server.database_path.unlink(missing_ok=True)


def wait_for_lines(page: Page) -> None:
    expect(page.locator("#lines-loading")).to_be_hidden(timeout=10_000)


def mark_points(page: Page, start=(0.2, 0.2), end=(0.7, 0.7)) -> None:
    bounds = page.locator("#line-layer").bounding_box()
    assert bounds is not None
    for x, y in (start, end):
        page.mouse.click(bounds["x"] + bounds["width"] * x, bounds["y"] + bounds["height"] * y)


def test_load_failure_shows_message_and_retry_recovers(page: Page, app_server: LocalAppServer):
    requests = 0

    def fail_first_load(route):
        nonlocal requests
        requests += 1
        if requests == 1:
            route.abort()
        else:
            route.continue_()

    page.route("**/api/lines", fail_first_load)
    page.goto(app_server.base_url)

    expect(page.locator("#empty-title")).to_have_text("Could not load lines")
    expect(page.locator("#retry-load")).to_be_visible()
    expect(page.locator("#toast")).to_contain_text("Unable to connect to the server")

    page.locator("#retry-load").click()

    expect(page.locator("#empty-title")).to_have_text("No lines yet")
    expect(page.locator("#map-status")).to_have_text("Lines are up to date")
    assert requests == 2


def test_line_workflow_validates_persists_edits_and_deletes(
    page: Page,
    app_server: LocalAppServer,
):
    page.goto(app_server.base_url)
    wait_for_lines(page)
    page.wait_for_function(
        "() => document.querySelector('#intersection-image').complete"
    )
    image_size = page.locator("#intersection-image").evaluate(
        "(image) => ({ width: image.naturalWidth, height: image.naturalHeight })"
    )
    assert image_size["width"] > 0
    assert image_size["height"] > 0
    assert abs(image_size["width"] / image_size["height"] - 4 / 3) < 0.002

    bounds = page.locator("#line-layer").bounding_box()
    assert bounds is not None
    same_point = (bounds["x"] + bounds["width"] * 0.2, bounds["y"] + bounds["height"] * 0.2)
    page.mouse.click(*same_point)
    page.mouse.click(*same_point)

    expect(page.locator("#form-error")).to_contain_text("too close together")
    expect(page.locator("#save-button")).to_be_disabled()

    page.mouse.click(bounds["x"] + bounds["width"] * 0.7, same_point[1])
    expect(page.locator("#form-error")).to_be_empty()
    page.locator("#line-name").fill("Northbound")
    page.locator("#save-button").click()

    expect(page.locator("#line-list")).to_contain_text("Northbound")
    expect(page.locator("#line-name")).to_have_value("")
    page.reload()
    wait_for_lines(page)
    expect(page.locator("#line-list")).to_contain_text("Northbound")

    page.locator(".line-card").click()
    page.locator("#line-name").fill("Updated northbound")
    page.locator("#line-direction").select_option("both")
    page.locator("#save-button").click()
    expect(page.locator("#line-list")).to_contain_text("Updated northbound")
    expect(page.locator("#line-list")).to_contain_text("Both directions")

    page.once("dialog", lambda dialog: dialog.accept())
    page.get_by_role("button", name="Delete Updated northbound").click()
    expect(page.locator("#line-count")).to_have_text("0")
    expect(page.locator("#empty-title")).to_have_text("No lines yet")


def test_failed_save_keeps_editor_usable_and_can_be_retried(
    page: Page,
    app_server: LocalAppServer,
):
    page.goto(app_server.base_url)
    wait_for_lines(page)
    mark_points(page)
    page.locator("#line-name").fill("Retry after failure")

    app_server.stop()
    page.locator("#save-button").click()

    expect(page.locator("#toast")).to_contain_text("Unable to connect to the server")
    expect(page.locator("#form-error")).to_contain_text("Unable to connect to the server")
    expect(page.locator("#line-name")).to_have_value("Retry after failure")
    expect(page.locator("#save-button")).to_be_enabled()
    expect(page.locator("#map-status")).to_have_text("Could not save line")

    app_server.start()
    page.locator("#save-button").click()

    expect(page.locator("#line-list")).to_contain_text("Retry after failure")
    expect(page.locator("#line-name")).to_have_value("")
    expect(page.locator("#save-button")).to_be_disabled()
    expect(page.locator("#map-status")).to_have_text("Changes saved")


def test_layout_has_no_horizontal_overflow_on_mobile(page: Page, app_server: LocalAppServer):
    page.goto(app_server.base_url)
    wait_for_lines(page)

    for width in (320, 390, 550, 768):
        page.set_viewport_size({"width": width, "height": 900})
        dimensions = page.evaluate(
            "() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth })"
        )
        assert dimensions["document"] <= dimensions["viewport"]
