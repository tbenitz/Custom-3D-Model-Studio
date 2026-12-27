"""Optional end-to-end browser check. Run from the repository root."""
import argparse
import contextlib
import json
import os
import struct
import tempfile
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class Static(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextlib.contextmanager
def server():
    handler = partial(Static, directory=str(ROOT))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as http:
        threading.Thread(target=http.serve_forever, daemon=True).start()
        try:
            yield f"http://127.0.0.1:{http.server_port}/"
        finally:
            http.shutdown()


def test(options, url, tmp):
    with sync_playwright() as pw:
        flags = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
        if options.webgpu:
            flags += ["--enable-unsafe-webgpu", "--enable-features=Vulkan", "--use-vulkan=swiftshader"]
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"), args=flags)
        page = browser.new_page(viewport={"width": 1280, "height": 800}, accept_downloads=True)
        page.set_default_timeout(180_000)
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)[:180]))
        if not options.webgpu:
            page.add_init_script("localStorage.animaBackend='gl'")
        if options.portable:
            page.context.set_offline(True)
        page.goto(url)
        page.wait_for_function('document.querySelector("#loading").hidden')
        footer = page.locator("footer").inner_text()
        assert ("WebGPU" if options.webgpu else "WebGL 2") in footer, footer
        print("Loaded", footer, flush=True)

        def click(name):
            page.get_by_role("button", name=name, exact=True).first.click()

        def save(button, name):
            with page.expect_download() as event:
                click(button)
            dest = tmp / name
            event.value.save_as(dest)
            return dest

        click("Pause · Space")
        if options.screenshot:
            page.screenshot(path=options.screenshot, quality=95, type="jpeg")
        click("Animate")
        click("Pose")
        click("Key control")
        click("Next frame")
        page.locator("#inspector input[type=range]").first.evaluate(
            "el=>{el.value=40; el.dispatchEvent(new Event('input'))}"
        )
        click("Key control")
        assert page.locator(".lane .key").count() == 2
        click("Export")
        data = json.loads(save("Save editable project", "key.anima").read_text())
        track = data["actors"][0]["keys"]["RightArm"]
        assert abs(track[0]["v"][0] - track[1]["v"][0]) > 0.3
        click("Animate")
        click("Clear key tracks")
        click("Sequence")
        click("Try example sequence")
        page.wait_for_function("document.querySelectorAll('.block').length===7")
        print("Passed keyframe and playlist checks", flush=True)
        click("Export")
        model = save("Download rigged GLB", "actor.glb")
        with model.open("rb") as f:
            magic, version, size, n, kind = struct.unpack("<4sIII4s", f.read(20))
            assert magic == b"glTF" and version == 2 and size == model.stat().st_size
            assert kind == b"JSON"
            gltf = json.loads(f.read(n))
            assert len(gltf["skins"][0]["joints"]) == 55
            paths = {c["target"]["path"] for c in gltf["animations"][0]["channels"]}
            assert {"rotation", "translation", "weights"} <= paths
        if options.glb:
            options.glb.write_bytes(model.read_bytes())
        print("Passed rigged GLB check", flush=True)
        if options.full:
            viewer = save("Standalone HTML viewer", "viewer.html")
            click("Create")
            click("Guided set")
            with page.expect_file_chooser() as event:
                page.locator(".guide").first.click()
            event.value.set_files(ROOT / "assets" / "muse0.webp")
            click("Fit selected views (1)")
            page.wait_for_function("document.querySelector('#heading h1').innerText==='Customize'")
            click("Export")
            result = json.loads(save("Save editable project", "photo.anima").read_text())
            assert result["actors"][0]["photos"][0]["fit"]["span"] > 12
            print("Passed local portrait fitting check", flush=True)
            click("Autopilot")
            click("Start autopilot")
            click("Record take")
            page.wait_for_timeout(3200)
            click("End take")
            click("Edit source keys")
            assert page.locator(".lane").count() >= 55
            click("Apply to sequence")
            page.wait_for_function("document.querySelectorAll('.block').length===8")
            print("Passed Autopilot capture and round trip", flush=True)
            page.context.set_offline(True)
            page.goto(viewer.as_uri())
            click("Pause")
            click("Play")
            print("Passed offline character viewer check", flush=True)
        browser.close()
        assert not errors, errors


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--portable", type=Path, help="Use the single HTML file with networking disabled")
    parser.add_argument("--webgpu", action="store_true", help="Require WebGPU on a software Vulkan backend")
    parser.add_argument("--full", action="store_true", help="Include photo fitting, take editing and offline viewer")
    parser.add_argument("--screenshot", help="Write a JPEG of the editor")
    parser.add_argument("--glb", type=Path, help="Keep the exported model for external validation")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as td:
        if args.portable:
            test(args, args.portable.resolve().as_uri(), Path(td))
        else:
            with server() as app:
                test(args, app, Path(td))
