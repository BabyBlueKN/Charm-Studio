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

    def generate(self, data, options, views=None):
        self.calls.append((data, options, views))
        settings = pipeline.check_options(options)
        if data == b"bad":
            raise pipeline.PictureError("The picture could not be read")
        if data == b"crash":
            raise RuntimeError("secret detail")
        return GLB, {**self.info(), "heightMm": settings["heightMm"]}


class Gateway(unittest.TestCase):
    def setUp(self):
        self.removed, self.exits = [], []
        self.generator = StandIn()
        self.state = server.State(self.generator, server.fingerprint(TOKEN), 0, remove_pod=lambda: self.removed.append(1),
                                  exit=self.exits.append)
        self.http = ThreadingHTTPServer(("127.0.0.1", 0), server.make_handler(self.state))
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        self.base = f"http://127.0.0.1:{self.http.server_address[1]}"

    def tearDown(self):
        self.http.shutdown()

    def call(self, path, body=None, token=TOKEN, method=None):
        data = json.dumps(body).encode() if body is not None else None
        request = urllib.request.Request(self.base + path, data=data, method=method or ("POST" if data else "GET"))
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

    def test_picture_to_model_kept_until_the_client_deletes_it(self):
        code, body = self.call("/jobs", {"image": base64.b64encode(b"png").decode(), "options": {"heightMm": 80}})
        self.assertEqual(code, 202)
        job_id = json.loads(body)["id"]
        view = self.wait(job_id)
        self.assertEqual(view["status"], "done")
        self.assertEqual(view["info"]["heightMm"], 80)
        self.assertNotIn("glb", view)
        self.assertEqual(self.call(f"/jobs/{job_id}/model.glb"), (200, GLB))
        # A download that broke can be tried again; the job goes only when the client says so.
        self.assertEqual(self.call(f"/jobs/{job_id}/model.glb"), (200, GLB))
        self.assertEqual(self.call(f"/jobs/{job_id}", method="DELETE")[0], 200)
        self.assertEqual(self.call(f"/jobs/{job_id}/model.glb")[0], 404)
        self.assertEqual(self.call(f"/jobs/{job_id}", method="DELETE")[0], 404)
        self.assertEqual(self.generator.calls, [(b"png", {"heightMm": 80}, {})])

    def test_extra_views_reach_the_generator_and_only_known_ones(self):
        back = base64.b64encode(b"back").decode()
        code, body = self.call("/jobs", {"image": "cG5n", "views": {"back": back, "left": back}})
        self.assertEqual(code, 202)
        self.assertEqual(self.wait(json.loads(body)["id"])["status"], "done")
        self.assertEqual(self.generator.calls[-1][2], {"back": b"back", "left": b"back"})
        self.assertEqual(self.call("/jobs", {"image": "cG5n", "views": {"top": back}})[0], 400)
        self.assertEqual(self.call("/jobs", {"image": "cG5n", "views": {"back": "not base64!"}})[0], 400)
        self.assertEqual(self.call("/jobs", {"image": "cG5n", "views": ["back"]})[0], 400)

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
        self.assertTrue(pipeline.check_options({})["project"])
        self.assertFalse(pipeline.check_options({"project": False})["project"])
        for bad in ({"heightMm": 600}, {"faces": 10}, {"detail": 100}, {"seed": -1}, {"colour": True}, {"quality": "ultra"}, {"tries": 0}, {"tries": 9}):
            with self.assertRaises(pipeline.PictureError):
                pipeline.check_options(bad)

    def test_a_running_job_cannot_be_deleted(self):
        self.state.jobs["a" * 32] = {"status": "working", "made": time.monotonic(), "began": time.monotonic()}
        self.assertEqual(self.call("/jobs/" + "a" * 32, method="DELETE")[0], 409)

    def test_no_question_about_the_pod_keeps_it_awake_only_work_does(self):
        self.state.last_seen = 0
        self.assertEqual(self.call("/jobs/" + "b" * 32)[0], 404)
        self.assertEqual(self.call("/jobs/" + "0" * 32)[0], 404)
        self.assertEqual(self.call("/nothing")[0], 404)
        self.assertEqual(self.call("/health")[0], 200)
        self.assertEqual(self.call("/until", {"seconds": 600})[0], 200)
        self.assertEqual(self.call("/until", {"seconds": 700, "more": True})[0], 200)
        self.assertEqual(self.state.last_seen, 0)
        job = json.loads(self.call("/jobs", {"image": base64.b64encode(b"png").decode()})[1])["id"]
        self.assertGreater(self.state.last_seen, 0)
        self.wait(job)
        self.state.last_seen = 0
        self.assertEqual(self.call(f"/jobs/{job}")[0], 200)
        self.assertGreater(self.state.last_seen, 0)

    def test_a_limit_only_moves_earlier_unless_the_owner_named_more(self):
        left = lambda: self.state.until - time.monotonic()
        self.call("/until", {"seconds": 600})
        code, body = self.call("/until", {"seconds": 3000})  # a second window with a larger allowance
        self.assertLess(left(), 601)
        self.assertLess(json.loads(body)["seconds"], 601)  # and it is told what holds
        self.call("/until", {"seconds": 3000, "more": "yes"})
        self.assertLess(left(), 601)
        self.call("/until", {"seconds": 60})
        self.assertLess(left(), 61)
        self.call("/until", {"seconds": 3000, "more": True})
        self.assertGreater(left(), 2900)

    def test_the_pod_knows_only_the_fingerprint_of_its_key(self):
        self.assertNotIn(TOKEN, repr(vars(self.state)))
        self.assertEqual(self.call("/health", token=server.fingerprint(TOKEN))[0], 401)

    def test_too_large_a_picture_gets_413(self):
        old = server.MAX_BODY
        server.MAX_BODY = 50
        try:
            code, body = self.call("/jobs", {"image": "x" * 100})
        finally:
            server.MAX_BODY = old
        self.assertEqual(code, 413)
        self.assertIn("15 MB", json.loads(body)["error"])

    def test_the_box_holds_a_bounded_number_of_files_and_bytes(self):
        import tempfile

        old = server.MAX_BOX_FILES, server.MAX_BOX_BYTES
        server.MAX_BOX_FILES, server.MAX_BOX_BYTES = 2, 10

        def put(name, data):
            request = urllib.request.Request(self.base + "/box/" + name, data=data, method="PUT")
            request.add_header("Authorization", "Bearer " + TOKEN)
            try:
                with urllib.request.urlopen(request, timeout=30) as response:
                    return response.status
            except urllib.error.HTTPError as error:
                return error.code

        with tempfile.TemporaryDirectory() as box:
            os.environ["CHARM_BOX"] = box
            try:
                self.assertEqual(put("a.txt", b"1234"), 201)
                self.assertEqual(put("b.txt", b"1234"), 201)
                self.assertEqual(put("c.txt", b"1"), 507)  # a third file
                self.assertEqual(put("b.txt", b"123456"), 201)  # replacing counts once
                self.assertEqual(put("b.txt", b"1234567"), 507)  # 4 + 7 bytes
                self.assertEqual(sorted(os.listdir(box)), ["a.txt", "b.txt"])
            finally:
                os.environ.pop("CHARM_BOX", None)
                server.MAX_BOX_FILES, server.MAX_BOX_BYTES = old

    def watcher(self, remove, **settings):
        exits = []
        state = server.State(self.generator, server.fingerprint(TOKEN), 0, remove_pod=remove, exit=exits.append, tick=0.01, **settings)
        return state, exits

    def test_an_idle_pod_retries_removal_then_exits(self):
        tries = []
        state, exits = self.watcher(lambda: tries.append(1) or False)
        state.idle_seconds, state.last_seen = 0.01, time.monotonic() - 1
        for _ in range(500):
            if exits:
                break
            time.sleep(0.01)
        self.assertEqual(exits, [4])
        self.assertEqual(len(tries), server.REMOVE_TRIES)

    def test_an_idle_pod_stops_trying_once_removed(self):
        tries = []
        state, exits = self.watcher(lambda: tries.append(1) or len(tries) == 2)
        state.idle_seconds, state.last_seen = 0.01, time.monotonic() - 1
        time.sleep(0.5)
        self.assertEqual((len(tries), exits), (2, []))

    def test_a_job_over_the_time_limit_fails_and_removes_the_pod_without_exiting(self):
        tries = []
        state, exits = self.watcher(lambda: tries.append(1) or len(tries) == 2, job_minutes=0.001)  # 60 ms
        state.jobs["c" * 32] = {"status": "working", "made": time.monotonic(), "began": time.monotonic()}
        for _ in range(500):
            if len(tries) >= 2:
                break
            time.sleep(0.01)
        time.sleep(0.2)  # long enough for a wrong exit or a third try
        self.assertEqual((len(tries), exits), (2, []))
        self.assertEqual(state.jobs["c" * 32]["status"], "failed")
        self.assertIn("too long", state.jobs["c" * 32]["error"])
        self.assertFalse(state.busy())

    def test_a_hung_job_exits_only_when_the_pod_cannot_be_removed(self):
        tries = []
        state, exits = self.watcher(lambda: tries.append(1) or False, job_minutes=0.001)
        state.jobs["d" * 32] = {"status": "working", "made": time.monotonic(), "began": time.monotonic()}
        for _ in range(500):
            if exits:
                break
            time.sleep(0.01)
        self.assertEqual((len(tries), exits), (server.REMOVE_TRIES, [3]))

    def test_the_client_can_have_the_pod_removed_while_it_works(self):
        self.state.tick = 0.01
        self.assertEqual(self.call("/remove", {}, token=None)[0], 401)
        state, exits = self.watcher(lambda: self.removed.append(1) or True)
        state.jobs["e" * 32] = {"status": "working", "made": time.monotonic(), "began": time.monotonic()}
        http = ThreadingHTTPServer(("127.0.0.1", 0), server.make_handler(state))
        threading.Thread(target=http.serve_forever, daemon=True).start()
        self.addCleanup(http.shutdown)
        self.base = f"http://127.0.0.1:{http.server_address[1]}"
        self.assertEqual(self.call("/remove", {}), (200, b'{"removed": true}'))
        # Asked again it says the same, and asks RunPod no second time.
        self.assertEqual(self.call("/remove", {}), (200, b'{"removed": true}'))
        self.assertEqual((self.removed, exits), ([1], []))

    def test_a_refused_removal_is_said_and_the_gateway_goes_on_answering_and_trying(self):
        tries, allowed = [], []
        state, exits = self.watcher(lambda: tries.append(1) or bool(allowed))
        state.tick = 0.05
        http = ThreadingHTTPServer(("127.0.0.1", 0), server.make_handler(state))
        threading.Thread(target=http.serve_forever, daemon=True).start()
        self.addCleanup(http.shutdown)
        self.base = f"http://127.0.0.1:{http.server_address[1]}"
        self.assertEqual(self.call("/remove", {}), (200, b'{"removed": false}'))
        for _ in range(500):
            if len(tries) >= 3:
                break
            time.sleep(0.01)
        self.assertEqual((self.call("/health")[0], exits), (200, []))
        allowed.append(1)
        for _ in range(500):
            if state.removed:
                break
            time.sleep(0.01)
        self.assertEqual(self.call("/remove", {}), (200, b'{"removed": true}'))
        self.assertEqual(exits, [])

    def test_a_pod_that_cannot_be_removed_ends_itself_whatever_it_goes_for(self):
        for why, code in (("asked", 6), ("limit", 7)):
            tries = []
            state, exits = self.watcher(lambda: tries.append(1) and False)
            if why == "asked":
                self.assertFalse(state.ask_removal())
            else:
                state.until = time.monotonic() - 1
            for _ in range(500):
                if exits:
                    break
                time.sleep(0.01)
            time.sleep(0.1)  # long enough for one try too many
            self.assertEqual((exits, len(tries)), ([code], server.REMOVE_TRIES), why)

    def test_the_same_key_gives_the_same_job(self):
        picture = {"image": base64.b64encode(b"picture").decode()}
        first, again, other = (json.loads(self.call("/jobs", {**picture, "key": k * 32})[1])["id"] for k in "aab")
        self.assertEqual(first, again)
        self.assertNotEqual(first, other)
        self.assertEqual(self.call("/jobs", {**picture, "key": "short"})[0], 400)

    def test_the_limit_removes_the_pod_whatever_it_does(self):
        for bad in ({}, {"seconds": -1}, {"seconds": "9"}, {"seconds": True}, {"seconds": 90000}):
            self.assertEqual(self.call("/until", bad)[0], 400)
        self.assertEqual(self.call("/until", {"seconds": 60})[0], 200)
        self.assertGreater(self.state.until, time.monotonic() + 50)
        tries = []
        state, exits = self.watcher(lambda: tries.append(1) or True)
        state.jobs["e" * 32] = {"status": "working", "made": time.monotonic(), "began": time.monotonic()}
        time.sleep(0.1)
        self.assertEqual(tries, [])
        state.until = time.monotonic() - 1
        time.sleep(0.3)
        self.assertEqual((tries, exits), ([1], []))

    def test_a_finished_model_is_held_a_moment_past_the_limit(self):
        for done, held, gone in ((True, 1, server.HOLD + 1), (False, None, 1)):
            tries = []
            state, exits = self.watcher(lambda: tries.append(1) or True)
            state.jobs["e" * 32] = {"status": "done" if done else "failed", "made": time.monotonic()}
            if held:
                state.until = time.monotonic() - held
                time.sleep(0.2)
                self.assertEqual(tries, [], "held")
            state.until = time.monotonic() - gone
            time.sleep(0.3)
            self.assertEqual((tries, exits), ([1], []))

    def test_it_looks_no_later_than_at_the_limit(self):
        tries = []
        state = server.State(self.state.generator, self.state.key, 20, lambda: tries.append(1) or True, exit=lambda _: None, tick=30)
        self.assertEqual(state.next_look(), 30)
        for past, most in ((-10, 10.1), (30, server.HOLD - 29.9)):
            state.until = time.monotonic() - past
            self.assertLessEqual(state.next_look(), most)
            self.assertGreater(state.next_look(), most - 1)

    def test_the_idle_minutes_begin_when_the_models_are_loaded(self):
        tries = []
        state, exits = self.watcher(lambda: tries.append(1) or True, load_seconds=60)
        # Far more than the idle time goes by while the weights are loading.
        state.idle_seconds, state.last_seen = 0.2, time.monotonic() - 10
        time.sleep(0.1)
        self.assertEqual(tries, [])
        state.loaded()
        time.sleep(0.05)
        self.assertEqual(tries, [])
        for _ in range(500):
            if tries:
                break
            time.sleep(0.01)
        self.assertEqual((tries, exits), ([1], []))

    def test_models_that_do_not_load_in_time_remove_the_pod(self):
        tries = []
        self.watcher(lambda: tries.append(1) or True, load_seconds=0.05)
        for _ in range(500):
            if tries:
                break
            time.sleep(0.01)
        self.assertEqual(tries, [1])

    def test_the_loading_ends_also_when_it_fails_and_its_limit_comes_from_the_rental(self):
        class Broken(StandIn):
            def load(self):
                raise RuntimeError("no room")

        state, _ = self.watcher(lambda: True, load_seconds=60)
        server.load_ahead(Broken(), state)
        self.assertIsNone(state.ready_by)
        for by, least, most in (("2020-01-01T00:00:00.000Z", 0, 0), (None, 45 * 60, 45 * 60),
                                (time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(time.time() + 600)), 590, 601)):
            os.environ.pop("CHARM_READY_BY", None)
            if by:
                os.environ["CHARM_READY_BY"] = by
            try:
                self.assertTrue(least <= server.load_seconds() <= most)
            finally:
                os.environ.pop("CHARM_READY_BY", None)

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


def textured_box(size=64):
    """A 2 x 2 x 0.5 box centred at 0 with its own corner of a size x size texture per side
    (3 x 2 tiles), painted dark grey, as a generated model would come."""
    import numpy as np
    import trimesh
    from PIL import Image
    from trimesh.visual.material import PBRMaterial
    from trimesh.visual.texture import TextureVisuals

    half = np.array([1.0, 1.0, 0.25])
    vertices, faces, uvs = [], [], []
    sides = [(2, 1), (2, -1), (0, 1), (0, -1), (1, 1), (1, -1)]  # +Z (front), -Z, +X, -X, +Y, -Y
    for tile, (axis, sign) in enumerate(sides):
        u_axis, v_axis = [a for a in range(3) if a != axis]
        corners = []
        for du, dv in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            p = np.zeros(3)
            p[axis], p[u_axis], p[v_axis] = sign * half[axis], du * half[u_axis], dv * half[v_axis]
            corners.append(p)
        n = len(vertices)
        vertices += corners
        a, b = (n, n + 1, n + 2), (n, n + 2, n + 3)
        # Outward winding.
        normal = np.cross(corners[1] - corners[0], corners[2] - corners[0])
        if normal[axis] * sign < 0:
            a, b = a[::-1], b[::-1]
        faces += [a, b]
        col, row = tile % 3, tile // 3
        for du, dv in ((0, 0), (1, 0), (1, 1), (0, 1)):
            uvs.append(((col + 0.1 + 0.8 * du) / 3, 1 - (row + 0.1 + 0.8 * (1 - dv)) / 2))
    mesh = trimesh.Trimesh(np.array(vertices), np.array(faces), process=False)
    # Subdivide so the texel lookup has small triangles, keeping the UVs.
    for _ in range(4):
        v, f = mesh.vertices, mesh.faces
        uv = np.array(uvs)
        new_v, new_f, new_uv = list(v), [], list(uv)
        mids = {}
        def mid(i, j):
            key = (min(i, j), max(i, j))
            if key not in mids:
                mids[key] = len(new_v)
                new_v.append((v[i] + v[j]) / 2)
                new_uv.append((uv[i] + uv[j]) / 2)
            return mids[key]
        for i, j, k in f:
            a, b, c = mid(i, j), mid(j, k), mid(k, i)
            new_f += [(i, a, c), (a, j, b), (c, b, k), (a, b, c)]
        mesh = trimesh.Trimesh(np.array(new_v), np.array(new_f), process=False)
        uvs = new_uv
    texture = Image.new("RGB", (size, size), (40, 40, 40))
    mesh.visual = TextureVisuals(uv=np.array(uvs), material=PBRMaterial(baseColorTexture=texture))
    return mesh


@unittest.skipUnless(all(importlib.util.find_spec(m) for m in ("numpy", "PIL", "scipy", "trimesh")), "needs numpy, Pillow, scipy, trimesh")
class ProjectTest(unittest.TestCase):
    def setUp(self):
        import project

        self.project = project

    def front_picture(self, left=(1, 0, 0), right=(0, 0, 1)):
        import numpy as np

        picture = np.zeros((120, 120, 4))
        picture[10:110, 10:60] = (*left, 1)  # the character's right side is on the viewer's left
        picture[10:110, 60:110] = (*right, 1)
        return picture

    def colour_at(self, mesh, point, normal):
        """Texture colour of the texel nearest to `point` on the side facing `normal`."""
        import numpy as np

        covered, position, normals = self.project.texels(mesh, 256)
        texture = self.project.base_texture(mesh)
        rows, cols = np.nonzero(covered)
        facing = normals @ np.asarray(normal, float) > 0.9
        index = np.argmin(np.linalg.norm(position - point, axis=1) + (~facing) * 100)
        return texture[rows[index], cols[index]]

    def test_front_picture_lands_on_the_front_and_its_colours_fill_the_back(self):
        import numpy as np

        mesh = textured_box()
        report = self.project.project_views(mesh, {"front": self.front_picture()}, size=256)
        self.assertTrue(report["projected"])
        self.assertEqual(report["facing"], "-Z")  # camera looks along -Z: the model faces +Z
        self.assertGreater(report["views"]["front"]["outline"], 0.95)
        np.testing.assert_allclose(self.colour_at(mesh, [-0.5, 0, 0.25], [0, 0, 1]), [1, 0, 0], atol=0.05)
        np.testing.assert_allclose(self.colour_at(mesh, [0.5, 0, 0.25], [0, 0, 1]), [0, 0, 1], atol=0.05)
        # The back is not in the picture: its one grey paint colour stood for red and blue on the
        # front, so it takes their mix, no longer the generated dark grey.
        back = self.colour_at(mesh, [-0.8, 0, -0.25], [0, 0, -1])
        self.assertGreater(min(back[0], back[2]), 0.3)
        self.assertLess(back[1], 0.2)
        material = mesh.visual.material
        self.assertEqual(material.metallicFactor, 0.0)

    def test_back_picture_wins_on_the_back(self):
        import numpy as np

        mesh = textured_box()
        green = np.zeros((120, 120, 4))
        green[10:110, 10:110] = (0, 1, 0, 1)
        report = self.project.project_views(mesh, {"front": self.front_picture(), "back": green}, size=256)
        self.assertTrue(report["views"]["back"]["used"])
        np.testing.assert_allclose(self.colour_at(mesh, [0, 0, -0.25], [0, 0, -1]), [0, 1, 0], atol=0.05)

    def test_a_picture_that_does_not_fit_is_not_used(self):
        import numpy as np

        mesh = textured_box()
        before = np.array(self.project.base_texture(mesh))
        thin = np.zeros((120, 120, 4))
        thin[0:120, 55:65] = (1, 0, 0, 1)
        report = self.project.project_views(mesh, {"front": thin}, size=64)
        self.assertFalse(report["projected"])
        self.assertFalse(report["views"]["front"]["used"])
        np.testing.assert_array_equal(self.project.base_texture(mesh), before)
        with self.assertRaises(ValueError):
            self.project.project_views(mesh, {"back": thin})

    def test_a_picture_taken_from_round_the_side_is_found_by_turning(self):
        import numpy as np
        import trimesh

        mesh = trimesh.creation.box(extents=(2.0, 1.0, 0.4))  # wide and thin: turning changes its outline
        vertices, faces = np.asarray(mesh.vertices), np.asarray(mesh.faces)
        camera = self.project.turned([0.0, 0.0, 1.0], 40)
        xy, _ = self.project.to_image(vertices, camera)
        picture = np.zeros((400, 400, 4))
        _, _, depth = self.project.rasterize(xy[faces] * 150 + [200, 200], 400, 400, depth=np.zeros((len(faces), 3)))
        picture[np.isfinite(depth)] = (0.8, 0.3, 0.2, 1)
        direction, fitted = self.project.fit_turned(vertices, faces, [0.0, 0.0, 1.0], picture)
        self.assertGreater(fitted[3], 0.9)
        self.assertGreater(abs(np.degrees(np.arctan2(direction[0], direction[2]))), 25)

    def test_a_shape_with_no_colours_takes_the_nearest_paint(self):
        import numpy as np
        import trimesh

        painted = textured_box()
        shape = trimesh.creation.box(extents=(2.0, 2.0, 2.0)).subdivide()  # another size, no colours
        out = self.project.paint_from(shape, painted, size=256)
        self.assertEqual(len(out.faces), len(shape.faces))
        np.testing.assert_allclose(out.bounds, shape.bounds)
        covered, position, _ = self.project.texels(out, 256)
        colours = self.project.base_texture(out).reshape(-1, 3)[covered.reshape(-1)]
        source = self.project.base_texture(painted)
        # Every colour on the new shape is one of the painted model's colours.
        palette = np.unique((source.reshape(-1, 3) * 255).round(), axis=0)
        found = np.unique((colours * 255).round(), axis=0)
        self.assertTrue(all((np.abs(palette - c).sum(1) < 2).any() for c in found))

    def test_thin_lines_go_and_wide_dark_areas_stay(self):
        import numpy as np

        picture = np.zeros((1000, 1000, 4))
        picture[..., :] = (0.9, 0.8, 0.2, 1)  # yellow
        picture[500:502, 100:900, :3] = 0.05  # a 2-pixel black line
        picture[200:204, 100:900, :3] = (0.55, 0.45, 0.1)  # a darker yellow fold line, 4 px
        picture[750:900, 400:550, :3] = 0.05  # a wide dark area (a pupil)
        out = self.project.without_lines(picture)
        np.testing.assert_allclose(out[500, 500, :3], (0.9, 0.8, 0.2), atol=0.01)
        np.testing.assert_allclose(out[202, 500, :3], (0.9, 0.8, 0.2), atol=0.01)
        np.testing.assert_allclose(out[820, 470, :3], 0.05, atol=0.01)

    def test_triangles_split_only_where_colours_change(self):
        import numpy as np
        from PIL import Image

        mesh = textured_box()
        texture = np.zeros((512, 512, 3), np.uint8)
        texture[:] = (200, 180, 40)
        texture[:, 80:84] = (20, 20, 20)  # one dark line inside the front's tile
        mesh.visual.material.baseColorTexture = Image.fromarray(texture)
        before = len(mesh.faces)
        split = self.project.split_where_colours_change(mesh, rounds=1)
        self.assertGreater(len(split.faces), before)
        self.assertLess(len(split.faces), before * 1.5)  # only the triangles on the edge
        self.assertEqual(len(split.visual.uv), len(split.vertices))
        np.testing.assert_allclose(split.bounds, mesh.bounds)
        capped = self.project.split_where_colours_change(mesh, limit=before + 30)
        self.assertLessEqual(len(capped.faces), before + 30)

    def test_rasterize_covers_each_pixel_once_with_the_nearest_triangle(self):
        import numpy as np

        near = [[0, 0], [10, 0], [0, 10]]
        tri = np.array([near, [[0, 0], [10, 0], [10, 10]]], float)
        face, bary, zbuf = self.project.rasterize(tri, 10, 10, depth=np.array([[1.0, 1, 1], [0.5, 0.5, 0.5]]))
        self.assertEqual(face[1, 8], 1)  # only the second covers it
        self.assertEqual(face[8, 1], 0)  # only the first
        self.assertEqual(face[2, 3], 1)  # both: the nearer wins
        np.testing.assert_allclose(bary[face >= 0].sum(-1), 1, atol=1e-5)


if __name__ == "__main__":
    unittest.main()
