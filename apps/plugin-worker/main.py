import ast
import json
import resource
import subprocess
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_SOURCE = 32768
MAX_BODY = 65536
RUNNER = r'''
import ctypes
import json
import sys

lib = ctypes.CDLL("libseccomp.so.2")
lib.seccomp_init.argtypes = [ctypes.c_uint32]
lib.seccomp_init.restype = ctypes.c_void_p
lib.seccomp_syscall_resolve_name.argtypes = [ctypes.c_char_p]
lib.seccomp_syscall_resolve_name.restype = ctypes.c_int
lib.seccomp_rule_add.argtypes = [ctypes.c_void_p, ctypes.c_uint32, ctypes.c_int, ctypes.c_uint]
lib.seccomp_load.argtypes = [ctypes.c_void_p]
lib.seccomp_release.argtypes = [ctypes.c_void_p]
filter_context = lib.seccomp_init(0x7FFF0000)
if not filter_context:
    raise RuntimeError("unable to initialize plugin restrictions")
for name in ("socket", "socketpair", "connect", "bind", "listen", "accept", "accept4", "sendto", "recvfrom", "sendmsg", "recvmsg"):
    number = lib.seccomp_syscall_resolve_name(name.encode())
    if number >= 0 and lib.seccomp_rule_add(filter_context, 0x00050001, number, 0) != 0:
        raise RuntimeError("unable to restrict plugin networking")
if lib.seccomp_load(filter_context) != 0:
    raise RuntimeError("unable to activate plugin restrictions")
lib.seccomp_release(filter_context)

payload = json.load(sys.stdin)
namespace = {"__name__": "planner_plugin"}
exec(compile(payload["source"], "<plugin>", "exec"), namespace)
result = namespace["on_complete"](payload["context"])
if result is None:
    result = {}
if not isinstance(result, dict):
    raise ValueError("on_complete must return a dict")
stars = result.get("stars", 0)
coins = result.get("coins", 0)
if type(stars) is not int or not 0 <= stars <= 1000:
    raise ValueError("stars must be an integer from 0 to 1000")
if type(coins) is not int or not 0 <= coins <= 100000:
    raise ValueError("coins must be an integer from 0 to 100000")
print(json.dumps({"stars": stars, "coins": coins}))
'''


def limit_child():
    resource.setrlimit(resource.RLIMIT_CPU, (2, 2))
    resource.setrlimit(resource.RLIMIT_AS, (128 * 1024 * 1024, 128 * 1024 * 1024))
    resource.setrlimit(resource.RLIMIT_FSIZE, (65536, 65536))
    resource.setrlimit(resource.RLIMIT_NOFILE, (16, 16))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    if hasattr(resource, "RLIMIT_NPROC"):
        resource.setrlimit(resource.RLIMIT_NPROC, (8, 8))


def validate(source):
    if not isinstance(source, str) or not source.strip() or len(source.encode("utf-8")) > MAX_SOURCE:
        raise ValueError("source must be 1 to 32768 bytes")
    tree = ast.parse(source)
    handler = next(
        (node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == "on_complete"),
        None,
    )
    if (
        handler is None
        or len(handler.args.args) != 1
        or handler.args.args[0].arg != "context"
        or handler.args.posonlyargs
        or handler.args.kwonlyargs
        or handler.args.vararg
        or handler.args.kwarg
        or handler.args.defaults
    ):
        raise ValueError("define on_complete(context) with one required argument")
    compile(tree, "<plugin>", "exec")


class Handler(BaseHTTPRequestHandler):
    def send_json(self, status, value):
        data = json.dumps(value).encode("utf-8")
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/health":
            self.send_json(200, {"ok": True})
        else:
            self.send_json(404, {"error": "not_found"})

    def do_POST(self):
        if self.path not in ("/validate", "/run"):
            self.send_json(404, {"error": "not_found"})
            return
        length = int(self.headers.get("content-length", "0"))
        if length < 1 or length > MAX_BODY:
            self.send_json(413, {"error": "request_too_large"})
            return
        try:
            payload = json.loads(self.rfile.read(length))
            source = payload.get("source")
            validate(source)
            if self.path == "/validate":
                self.send_json(200, {"valid": True})
                return
            if not isinstance(payload.get("context"), dict):
                raise ValueError("context must be an object")
            child = subprocess.run(
                [sys.executable, "-I", "-c", RUNNER],
                input=json.dumps({"source": source, "context": payload["context"]}),
                capture_output=True,
                text=True,
                timeout=2.5,
                cwd="/tmp",
                env={"PYTHONIOENCODING": "utf-8"},
                preexec_fn=limit_child,
                check=False,
            )
            if child.returncode != 0 or len(child.stdout) > 4096:
                raise ValueError("plugin execution failed")
            result = json.loads(child.stdout.strip().splitlines()[-1])
            self.send_json(200, result)
        except subprocess.TimeoutExpired:
            self.send_json(400, {"error": "plugin_timeout"})
        except Exception as error:
            self.send_json(400, {"error": str(error)[:200]})

    def log_message(self, _format, *_args):
        return


ThreadingHTTPServer(("0.0.0.0", 8000), Handler).serve_forever()