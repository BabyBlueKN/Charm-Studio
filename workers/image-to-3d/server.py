"""Private HTTPS gateway for a RunPod GPU Pod: picture in, GLB out.

Why a Pod gateway: the owner reaches RunPod only through the RunPod MCP tools (OAuth, no API key),
and those tools cannot carry megabytes of picture or model. The Pod's own HTTPS proxy can, with a
bearer token made for this one Pod (not a RunPod key). See docs/research/IMAGE_TO_3D.md.

    POST /jobs                {"image": "<base64>", "options": {...}, "views": {"back"|"left"|"right": "<base64>"}, "key": "<32 hex>"}
                              -> 202 {"id": "..."}; views are optional extra pictures for the colours; the same key again
                              gives the same job, for a client whose answer was lost
    GET  /jobs/<id>           -> {"status": "queued|working|done|failed", ...}
    GET  /jobs/<id>/model.glb -> the model (kept until DELETE, so a broken download can be retried)
    DELETE /jobs/<id>         -> drops the job and its model once the client has saved it
    POST /remove              -> {"removed": true} once RunPod said yes, also while a job runs; false when it
                              refused: the gateway then goes on answering and trying, REMOVE_TRIES times in all, and exits
    POST /until               {"seconds": 1200} -> the Pod removes itself then, whatever it is doing: the
                              money limit of a run, kept here so that it holds without the client. Told
                              again it only moves earlier; later only with "more": true, which the client
                              sends when the owner has named a new amount. Answers with what holds now
    GET  /health              -> {"model", "revision", "loaded", "busy"}
    PUT  /box/<name>          -> stores a file in CHARM_BOX (model comparisons only; off when unset)
    GET  /box/<name>          -> sends it back

Every request needs "Authorization: Bearer <key>". The Pod knows only the key's fingerprint
(CHARM_GATEWAY_KEY_SHA256), so whoever creates the Pod or reads its settings never sees the key.
Pictures and models live only in memory, are never logged, and are dropped when the client deletes
the job or after RESULT_TTL seconds. One job runs at a time, for at most CHARM_JOB_MINUTES. After
CHARM_IDLE_MINUTES without work, or when a job hangs, the Pod removes itself, so it stops billing.
Those minutes begin when the models are loaded, not before: on a slow line they would be over before the
first picture. Loading has a limit of its own, CHARM_READY_BY (a time, from tools/image-to-3d.mjs rent):
later no model fits into the rented amount any more. Without it that is CHARM_LOAD_MINUTES from the start.
Work is sending a picture, and asking for, fetching or dropping a job that is there. A question about
the Pod itself (/health, /until, a job that is not there) is not: a page that is left open would
otherwise keep it on. If RunPod will not remove it, whatever it goes for, the gateway exits: a Pod created with restarts
NEVER and terminateOnExit is removed by that, and its stopAt is the last stop.
"""
from __future__ import annotations

import base64
import binascii
import hashlib
import hmac
import json
import os
import queue
import re
import shutil
import subprocess
import sys
import threading
import time
import uuid
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_BODY = 4 * 21_000_000  # up to four 15 MB pictures as base64 plus room for options
VIEW_NAMES = ("back", "left", "right")
BOX_NAME = re.compile(r"^[a-z0-9][a-z0-9.-]{0,80}\.(glb|png|jpg|json|txt)$")
RESULT_TTL = 1800
MAX_JOBS = 8
MAX_BOX_FILES = 64
MAX_BOX_BYTES = 4 * 1024**3
HOLD = 45  # seconds past its limit a finished model stays that nobody has fetched and dropped; the limit is told 90 s early
REMOVE_TRIES = 10  # one try every `tick` seconds (30 on a Pod), then the gateway exits
REMOVE_ANSWER = 70  # seconds /remove waits for what RunPod says (runpodctl gets 60)
KEY = re.compile(r"[a-f0-9]{32}")


FINGERPRINT = re.compile(r"[a-f0-9]{64}")


def fingerprint(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


class State:
    """`key`: the fingerprint of the key that every request has to bring. `load_seconds`: the models are
    being loaded, and may take so long; `loaded` says that this is over. None: nothing is loaded ahead."""

    def __init__(self, generator, key: str, idle_minutes: float, remove_pod=None, job_minutes: float = 30,
                 exit=None, tick: float = 30, load_seconds: float | None = None):
        self.generator = generator
        self.key = key
        self.jobs: dict[str, dict] = {}
        self.waiting: queue.Queue[str] = queue.Queue()
        self.lock = threading.Lock()
        self.last_seen = time.monotonic()
        self.idle_seconds = idle_minutes * 60
        self.ready_by = None if load_seconds is None else self.last_seen + load_seconds
        self.job_seconds = job_minutes * 60
        self.remove_pod = remove_pod or remove_this_pod
        self.exit = exit or os._exit
        self.tick = tick
        self.until: float | None = None
        self.leaving = threading.Event()
        self.answered = threading.Event()  # RunPod answered a removal: `removed` says what
        self.removed = False
        threading.Thread(target=self.work, daemon=True).start()
        threading.Thread(target=self.watch, daemon=True).start()

    def touch(self):
        self.last_seen = time.monotonic()

    def loaded(self):
        """The models are there, or cannot be loaded ahead: from now on it is idle without work."""
        with self.lock:
            self.last_seen, self.ready_by = time.monotonic(), None

    def late(self) -> bool:
        """Whether the models took longer to load than they may."""
        with self.lock:
            return self.ready_by is not None and time.monotonic() > self.ready_by

    def allowed(self, header: str | None) -> bool:
        given = fingerprint((header or "").removeprefix("Bearer "))
        return bool(header and header.startswith("Bearer ")) and hmac.compare_digest(given, self.key)

    def limit(self, seconds: float, more: bool) -> float:
        """Sets when the money is used up, and gives back how long that is from now."""
        now = time.monotonic()
        with self.lock:
            if self.until is None or more or now + seconds < self.until:
                self.until = now + seconds
            return max(0.0, self.until - now)

    def busy(self) -> bool:
        with self.lock:
            return any(j["status"] in ("queued", "working") for j in self.jobs.values())

    def submit(self, picture: bytes, options: dict, views: dict | None = None, key: str | None = None) -> str:
        with self.lock:
            self.expire()
            # Sent again because the answer was lost: the same model, not a second one.
            for job_id, job in self.jobs.items():
                if key and job.get("key") == key:
                    return job_id
            if len(self.jobs) >= MAX_JOBS:
                raise OverflowError
            job_id = uuid.uuid4().hex
            self.jobs[job_id] = {"status": "queued", "picture": picture, "options": options, "views": views or {},
                                 "made": time.monotonic(), "key": key}
        self.waiting.put(job_id)
        return job_id

    def expire(self):
        now = time.monotonic()
        for job_id in [k for k, j in self.jobs.items() if j["status"] in ("done", "failed") and now - j["made"] > RESULT_TTL]:
            del self.jobs[job_id]

    def work(self):
        while True:
            job_id = self.waiting.get()
            with self.lock:
                job = self.jobs.get(job_id)
                if not job:
                    continue
                job["status"], job["began"] = "working", time.monotonic()
                picture, options, views = job.pop("picture"), job.pop("options"), job.pop("views")
            try:
                glb, info = self.generator.generate(picture, options, views)
                result = {"status": "done", "glb": glb, "info": info}
            except ValueError as error:  # PictureError: a message for the user
                result = {"status": "failed", "error": str(error)}
            except Exception as error:  # noqa: BLE001 - reported without the picture or a trace
                print("job failed:", type(error).__name__, str(error)[:300], file=sys.stderr, flush=True)
                result = {"status": "failed", "error": "The model could not be made (" + type(error).__name__ + ")"}
            with self.lock:
                job.update(result, seconds=round(time.monotonic() - job["began"], 2), made=time.monotonic())
                self.last_seen = time.monotonic()

    def hung(self) -> bool:
        """Marks a job that has worked longer than the limit as failed. The generator cannot be
        stopped from outside, so the caller then removes the Pod."""
        if self.job_seconds <= 0:
            return False
        now = time.monotonic()
        with self.lock:
            for job in self.jobs.values():
                if job["status"] == "working" and now - job["began"] > self.job_seconds:
                    job.update(status="failed", error="The model took too long; the Pod is being removed",
                               seconds=round(now - job["began"], 2), made=now)
                    return True
        return False

    def out_of_money(self) -> bool:
        """Whether the limit is reached. A finished model is paid for: the line to the client may be broken just now,
        so it is held a little longer. What the client told leaves room for that (`finishedReserveSeconds`)."""
        with self.lock:
            waits = any(j["status"] == "done" for j in self.jobs.values())
            return self.until is not None and time.monotonic() > self.until + (HOLD if waits else 0)

    def next_look(self) -> float:
        """Seconds until the next look: not later than the limit, so that a late look costs nothing."""
        with self.lock:
            left = [self.until + more - time.monotonic() for more in (0, HOLD)] if self.until is not None else []
        return min([self.tick, *(s + 0.05 for s in left if s > 0)])

    def watch(self):
        while True:
            if self.leaving.wait(self.next_look()):
                print("asked to go: removing this Pod", flush=True)
                return self.remove_or_exit(6)
            if self.out_of_money():
                print("limit reached: removing this Pod", flush=True)
                return self.remove_or_exit(7)
            if self.hung():
                print("job: over the time limit, removing this Pod", flush=True)
                return self.remove_or_exit(3)
            if self.late():
                print("models: not loaded in time, removing this Pod", flush=True)
                return self.remove_or_exit(5)
            if self.idle_seconds > 0 and self.ready_by is None and not self.busy() and time.monotonic() - self.last_seen > self.idle_seconds:
                print("idle: removing this Pod", flush=True)
                return self.remove_or_exit(4)

    def remove_once(self) -> bool:
        self.removed = bool(self.remove_pod())
        self.answered.set()
        return self.removed

    def ask_removal(self) -> bool:
        """Has the Pod removed. True only when RunPod said yes."""
        if not self.removed:
            self.answered.clear()
            self.leaving.set()
            self.answered.wait(REMOVE_ANSWER)
        return self.removed

    def remove_or_exit(self, code: int):
        """Removes the Pod, with retries, and goes on answering meanwhile, so that the client hears when
        RunPod refused. Exits if all of them fail: that ends a Pod created with terminateOnExit, and going
        on for ever would bill until stopAt. Not at once: RunPod can restart a container of another Pod
        whose main process ended. The client never takes a silent Pod for a removed one."""
        for attempt in range(REMOVE_TRIES):
            self.leaving.clear()
            if self.remove_once():
                return
            if attempt + 1 < REMOVE_TRIES:
                self.leaving.wait(self.tick)
        print("RunPod did not remove the Pod; stopping the gateway (RunPod may restart it)", flush=True)
        self.exit(code)


def remove_this_pod() -> bool:
    """Asks RunPod to remove this Pod. True when runpodctl said yes."""
    pod = os.environ.get("RUNPOD_POD_ID")
    tool = shutil.which("runpodctl")
    if not (pod and tool):
        print("cannot remove the Pod by itself (no runpodctl or RUNPOD_POD_ID)", flush=True)
        return False
    try:
        done = subprocess.run([tool, "remove", "pod", pod], check=False, timeout=60, capture_output=True)
    except (OSError, subprocess.TimeoutExpired) as error:
        print("runpodctl failed:", type(error).__name__, flush=True)
        return False
    if done.returncode != 0:
        print("runpodctl exited", done.returncode, done.stderr.decode(errors="replace")[:300], flush=True)
    return done.returncode == 0


def box_room(path: str, length: int) -> bool:
    """Whether the box can take one more file of `length` bytes at `path` (a file that is
    replaced does not count twice)."""
    box = os.path.dirname(path)
    others = [os.path.join(box, f) for f in os.listdir(box)
              if os.path.isfile(os.path.join(box, f)) and os.path.join(box, f) != path]
    return len(others) < MAX_BOX_FILES and sum(os.path.getsize(f) for f in others) + length <= MAX_BOX_BYTES


def box_path(name: str) -> str | None:
    """A file in the comparison box, or None when the box is off or the name is not allowed."""
    box = os.environ.get("CHARM_BOX")
    if not box or not BOX_NAME.match(name):
        return None
    os.makedirs(box, exist_ok=True)
    return os.path.join(box, name)


def make_handler(state: State):
    class Handler(BaseHTTPRequestHandler):
        server_version = "charm-image-to-3d"
        sys_version = ""

        def log_message(self, *_):  # no paths, tokens or contents in the logs
            pass

        def reply(self, code: int, body: dict | bytes, kind="application/json"):
            data = body if isinstance(body, bytes) else json.dumps(body).encode()
            self.send_response(code)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        def refuse(self, code: int, body: dict):
            """Replies without reading a refused upload, then closes the connection. A small body
            is read and dropped first, so the client sees the reply rather than a reset."""
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                length = 0
            if 0 < length <= 65536:
                self.rfile.read(length)
            self.close_connection = True
            self.reply(code, body)

        def gate(self) -> bool:
            if not state.allowed(self.headers.get("Authorization")):
                self.refuse(401, {"error": "unauthorised"})
                return False
            return True

        def parts(self) -> list[str]:
            return [p for p in self.path.split("?")[0].split("/") if p]

        def do_GET(self):
            if not self.gate():
                return
            parts = self.parts()
            if parts == ["health"]:
                return self.reply(200, {**state.generator.info(), "busy": state.busy()})
            if len(parts) == 2 and parts[0] == "box":
                path = box_path(parts[1])
                if not path or not os.path.isfile(path):
                    return self.reply(404, {"error": "no such file"})
                state.touch()
                with open(path, "rb") as file:
                    return self.reply(200, file.read(), "application/octet-stream")
            if len(parts) in (2, 3) and parts[0] == "jobs":
                with state.lock:
                    job = state.jobs.get(parts[1])
                    if not job:  # an unknown id does not keep the Pod awake
                        return self.reply(404, {"error": "no such job"})
                    state.touch()
                    if len(parts) == 2:
                        view = {k: job[k] for k in ("status", "seconds", "error", "info") if k in job}
                        return self.reply(200, view)
                    if parts[2] != "model.glb" or job["status"] != "done":
                        return self.reply(404, {"error": "no model"})
                    glb = job["glb"]
                return self.reply(200, glb, "model/gltf-binary")
            self.reply(404, {"error": "not found"})

        def do_DELETE(self):
            if not self.gate():
                return
            parts = self.parts()
            if len(parts) != 2 or parts[0] != "jobs":
                return self.reply(404, {"error": "not found"})
            with state.lock:
                job = state.jobs.get(parts[1])
                if not job:
                    return self.reply(404, {"error": "no such job"})
                if job["status"] in ("queued", "working"):
                    return self.reply(409, {"error": "the job is still running"})
                del state.jobs[parts[1]]
            state.touch()
            self.reply(200, {"deleted": parts[1]})

        def do_PUT(self):
            if not self.gate():
                return
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                length = -1
            if not 0 < length <= MAX_BODY:
                return self.refuse(413, {"error": "too large"})
            parts = self.parts()
            path = box_path(parts[1]) if len(parts) == 2 and parts[0] == "box" else None
            if not path:
                return self.refuse(404, {"error": "not found"})
            if not box_room(path, length):
                return self.refuse(507, {"error": f"the box holds at most {MAX_BOX_FILES} files and {MAX_BOX_BYTES // 1024**3} GB"})
            data = self.rfile.read(length)
            state.touch()
            with open(path, "wb") as file:
                file.write(data)
            self.reply(201, {"stored": parts[1]})

        def until(self):
            try:
                length = int(self.headers.get("Content-Length", "0"))
                sent = json.loads(self.rfile.read(length)) if 0 < length <= 1000 else {}
                seconds, more = sent["seconds"], sent.get("more") is True
            except (ValueError, KeyError, TypeError, AttributeError):
                seconds, more = None, False
            if isinstance(seconds, bool) or not isinstance(seconds, (int, float)) or not 0 <= seconds <= 86400:
                self.close_connection = True
                return self.reply(400, {"error": "send seconds, 0 to 86400"})
            self.reply(200, {"seconds": round(state.limit(seconds, more), 1)})

        def do_POST(self):
            if not self.gate():
                return
            route = self.path.split("?")[0].rstrip("/")
            if route == "/remove":
                try:
                    self.rfile.read(min(1000, max(0, int(self.headers.get("Content-Length", "0")))))
                except ValueError:
                    pass
                self.close_connection = True
                return self.reply(200, {"removed": state.ask_removal()})
            if route == "/until":
                return self.until()
            if route != "/jobs":
                return self.refuse(404, {"error": "not found"})
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                length = -1
            if not 0 < length <= MAX_BODY:
                return self.refuse(413, {"error": "the pictures must be at most 15 MB each"})
            try:
                body = json.loads(self.rfile.read(length))
                picture = base64.b64decode(body["image"], validate=True)
                options = body.get("options", {})
                views = body.get("views", {})
                key = body.get("key")
                if key is not None and not (isinstance(key, str) and KEY.fullmatch(key)):
                    raise TypeError
                if not isinstance(options, dict) or not isinstance(views, dict):
                    raise TypeError
                if set(views) - set(VIEW_NAMES):
                    return self.reply(400, {"error": "extra views are back, left and right"})
                views = {name: base64.b64decode(data, validate=True) for name, data in views.items()}
            except (ValueError, KeyError, TypeError, binascii.Error):
                return self.reply(400, {"error": "send JSON with image as base64"})
            try:
                job_id = state.submit(picture, options, views, key)
            except OverflowError:
                return self.reply(429, {"error": "too many jobs"})
            state.touch()
            self.reply(202, {"id": job_id})

    return Handler


def load_seconds() -> float:
    """How long the models may take from now. A time that is over already gives 0: the Pod goes at once."""
    by = os.environ.get("CHARM_READY_BY")
    if by:
        return max(0.0, datetime.fromisoformat(by.replace("Z", "+00:00")).timestamp() - time.time())
    return 60 * float(os.environ.get("CHARM_LOAD_MINUTES", "45"))


def load_ahead(generator, state: State):
    try:
        generator.load()
    except Exception as error:  # noqa: BLE001 - the first job tries again and reports it
        print("models could not be loaded ahead:", type(error).__name__, str(error)[:300], file=sys.stderr, flush=True)
    finally:
        state.loaded()


def main():
    key = os.environ.get("CHARM_GATEWAY_KEY_SHA256", "")
    if not FINGERPRINT.fullmatch(key):
        sys.exit("Set CHARM_GATEWAY_KEY_SHA256 to the fingerprint that tools/image-to-3d.mjs rent gives")
    from pipeline import Generator

    generator = Generator()
    # Load the models now, so the first picture does not wait for them. CHARM_PRELOAD=0 keeps the
    # GPU free for the model comparison scripts in compare/.
    ahead = os.environ.get("CHARM_PRELOAD", "1") != "0"
    state = State(generator, key, float(os.environ.get("CHARM_IDLE_MINUTES", "20")),
                  job_minutes=float(os.environ.get("CHARM_JOB_MINUTES", "30")), load_seconds=load_seconds() if ahead else None)
    if ahead:
        threading.Thread(target=load_ahead, args=(generator, state), daemon=True).start()
    port = int(os.environ.get("CHARM_PORT", "8000"))
    print(f"charm image-to-3d gateway on port {port}", flush=True)
    ThreadingHTTPServer(("0.0.0.0", port), make_handler(state)).serve_forever()


if __name__ == "__main__":
    main()
