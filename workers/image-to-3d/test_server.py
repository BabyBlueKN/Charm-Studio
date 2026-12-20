"""Gateway contract with a stand-in generator: no GPU, no model, no network beyond localhost.
Run: python -I -m unittest discover -s workers/image-to-3d -p "test_*.py"
"""
import base64
import json
import os
import sys
import threading
import time
import importlib.util
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pipeline  # noqa: E402
import server  # noqa: E402

TOKEN = "t" * 40
GLB = b"glTF" + bytes(16)


class StandIn:
    def __init__(self):
        self.calls = []

    def info(self):
        return {"model": "stand-in", "revision": "test", "loaded": True}

    def generate(self, data, options):
        self.calls.append((data, options))
        settings = pipeline.check_options(options)
        if data == b"bad":
            raise pipeline.PictureError("The picture could not be read")
        if data == b"crash":
            raise RuntimeError("secret detail")
        return GLB, {**self.info(), "heightMm": settings["heightMm"]}


class Gateway(unittest.TestCase):
    def setUp(self):
        self.removed = []
        self.generator = StandIn()
        self.state = server.State(self.generator, TOKEN, 0, remove_pod=lambda: self.removed.append(1))
        self.http = ThreadingHTTPServer(("127.0.0.1", 0), server.make_handler(self.state))
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        self.base = f"http://127.0.0.1:{self.http.server_address[1]}"

    def tearDown(self):
        self.http.shutdown()

    def call(self, path, body=None, token=TOKEN):
        data = json.dumps(body).encode() if body is not None else None
        request = urllib.request.Request(self.base + path, data=data, method="POST" if data else "GET")
        if token:
            request.add_header("Authorization", "Bearer " + token)
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                return response.status, response.read()
        except urllib.error.HTTPError as error:
            return error.code, error.read()

    def wait(self, job_id):
        for _ in range(500):  # up to 10 s on a busy machine
            code, body = self.call(f"/jobs/{job_id}")
            view = json.loads(body)
            if view["status"] in ("done", "failed"):
                return view
            time.sleep(0.02)
        self.fail("job did not finish")

    def test_picture_to_model_once(self):
        code, body = self.call("/jobs", {"image": base64.b64encode(b"png").decode(), "options": {"heightMm": 80}})
        self.assertEqual(code, 202)
        job_id = json.loads(body)["id"]
        view = self.wait(job_id)
        self.assertEqual(view["status"], "done")
        self.assertEqual(view["info"]["heightMm"], 80)
        self.assertNotIn("glb", view)
        self.assertEqual(self.call(f"/jobs/{job_id}/model.glb"), (200, GLB))
        # Sent once, then gone.
        self.assertEqual(self.call(f"/jobs/{job_id}/model.glb")[0], 404)
        self.assertEqual(self.generator.calls, [(b"png", {"heightMm": 80})])

    def test_every_route_needs_the_token(self):
        for path in ("/health", "/jobs/x"):
            self.assertEqual(self.call(path, token=None)[0], 401)
            self.assertEqual(self.call(path, token="u" * 40)[0], 401)
        self.assertEqual(self.call("/jobs", {"image": "cG5n"}, token="u" * 40)[0], 401)
        self.assertEqual(self.generator.calls, [])

    def test_bad_requests_and_bad_pictures_say_why_without_internals(self):
        self.assertEqual(self.call("/jobs", {"image": "not base64!"})[0], 400)
        self.assertEqual(self.call("/jobs", {"picture": "cG5n"})[0], 400)
        code, body = self.call("/jobs", {"image": base64.b64encode(b"bad").decode()})
        self.assertEqual(self.wait(json.loads(body)["id"])["error"], "The picture could not be read")
        code, body = self.call("/jobs", {"image": "cG5n", "options": {"heightMm": 1}})
        self.assertIn("heightMm", self.wait(json.loads(body)["id"])["error"])
        code, body = self.call("/jobs", {"image": base64.b64encode(b"crash").decode()})
        error = self.wait(json.loads(body)["id"])["error"]
        self.assertIn("RuntimeError", error)
        self.assertNotIn("secret", error)

    def test_box_is_off_unless_set_and_takes_only_plain_names(self):
        import os
        import tempfile

        def put(name, data, token=TOKEN):
            request = urllib.request.Request(self.base + "/box/" + name, data=data, method="PUT")
            request.add_header("Authorization", "Bearer " + token)
            try:
                with urllib.request.urlopen(request, timeout=30) as response:
                    return response.status
            except urllib.error.HTTPError as error:
                return error.code

        os.environ.pop("CHARM_BOX", None)
        self.assertEqual(put("a.jpg", b"x"), 404)
        with tempfile.TemporaryDirectory() as box:
            os.environ["CHARM_BOX"] = box
            try:
                self.assertEqual(put("a.jpg", b"x", token="u" * 40), 401)
                self.assertEqual(put("a.jpg", b"picture"), 201)
                self.assertEqual(self.call("/box/a.jpg"), (200, b"picture"))
                self.assertEqual(self.call("/box/a.jpg", token=None)[0], 401)
                for name in ("..%2Fa.jpg", ".hidden.glb", "a.sh", "A.glb"):
                    self.assertEqual(put(name, b"x"), 404, name)
                self.assertEqual(os.listdir(box), ["a.jpg"])
            finally:
                os.environ.pop("CHARM_BOX", None)

    def test_options_are_bounded_and_unknown_ones_refused(self):
        self.assertEqual(pipeline.check_options({})["heightMm"], 60)
        best, fast = pipeline.check_options({"quality": "best"}), pipeline.check_options({"quality": "fast"})
        self.assertEqual((best["steps"], best["detail"], best["faces"]), (50, 384, 150000))
        self.assertEqual(pipeline.QUALITY["best"]["shape"], "triposg")
        self.assertEqual(pipeline.check_options({"quality": "full"})["steps"], 50)
        # Every quality uses the turbo painter (the full one leaves specks).
        self.assertEqual({p["paint"] for p in pipeline.QUALITY.values()}, {"hunyuan3d-paint-v2-0-turbo"})
        self.assertEqual((fast["steps"], fast["detail"], fast["faces"]), (5, 256, 60000))
        self.assertEqual(pipeline.check_options({"quality": "fast", "faces": 90000})["faces"], 90000)
        self.assertEqual(pipeline.check_options({"tries": 3})["tries"], 3)
        for bad in ({"heightMm": 600}, {"faces": 10}, {"detail": 100}, {"seed": -1}, {"colour": True}, {"quality": "ultra"}, {"tries": 0}, {"tries": 9}):
            with self.assertRaises(pipeline.PictureError):
                pipeline.check_options(bad)

    def test_idle_pod_removes_itself_but_not_while_busy(self):
        self.state.idle_seconds = 0.01
        self.state.last_seen = time.monotonic() - 1
        self.state.jobs["busy"] = {"status": "working", "made": time.monotonic()}
        self.assertTrue(self.state.busy())
        del self.state.jobs["busy"]
        self.assertFalse(self.state.busy())



@unittest.skipUnless(importlib.util.find_spec("numpy") and importlib.util.find_spec("PIL"), "needs numpy and Pillow")
class LikenessTest(unittest.TestCase):
    def test_same_picture_scores_highest(self):
        import numpy as np

        picture = np.zeros((100, 80, 4), np.float32)
        picture[20:80, 10:70] = (0.2, 0.8, 0.4, 1)
        same = np.zeros((300, 300, 4), np.float32)  # other size and margin: fit() crops and scales
        same[30:210, 50:230] = (0.2, 0.8, 0.4, 1)
        other = np.zeros((100, 100, 4), np.float32)
        other[10:90, 45:55] = (0.9, 0.1, 0.1, 1)
        good, bad = pipeline.likeness(picture, same), pipeline.likeness(picture, other)
        self.assertGreater(good["outline"], 0.95)
        self.assertLess(good["colourError"], 0.02)
        self.assertGreater(good["score"], bad["score"])

    def test_triposg_input_is_square_white_and_padded(self):
        from PIL import Image

        picture = Image.new("RGBA", (200, 100), (0, 0, 0, 0))
        picture.paste((10, 200, 30, 255), (50, 20, 150, 60))  # 100 x 40 opaque
        out = pipeline.triposg_input(picture)
        self.assertEqual(out.mode, "RGB")
        self.assertEqual(out.size, (120, 120))  # 100 wide + 10 % each side
        self.assertEqual(out.getpixel((0, 0)), (255, 255, 255))
        self.assertEqual(out.getpixel((60, 60)), (10, 200, 30))
        with self.assertRaises(pipeline.PictureError):
            pipeline.triposg_input(Image.new("RGBA", (10, 10), (0, 0, 0, 0)))


if __name__ == "__main__":
    unittest.main()
