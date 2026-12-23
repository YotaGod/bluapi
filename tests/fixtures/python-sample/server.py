import json
import os
import uuid
from http.server import BaseHTTPRequestHandler, HTTPServer

USERS = {
    "alice@example.com": {"id": "u-alice", "password": "AlicePassword123!"},
    "bob@example.com": {"id": "u-bob", "password": "BobPassword123!"},
}
TOKENS = {}
ITEMS = {}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        return

    def _send(self, status, data=None):
        self.send_response(status)
        if data is not None:
            body = json.dumps(data).encode("utf-8")
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        else:
            self.send_header("Content-Length", "0")
            self.end_headers()

    def _read_json(self):
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length == 0:
            return {}
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def _auth_user(self):
        auth = self.headers.get("Authorization", "")
        if not auth.startswith("Bearer "):
            return None
        return TOKENS.get(auth[7:].strip())

    def do_GET(self):
        if self.path == "/health":
            return self._send(200, {"ok": True})
        if self.path == "/api/items":
            user = self._auth_user()
            if not user:
                return self._send(401, {"error": "Unauthorized"})
            owned = [v for v in ITEMS.values() if v["owner_id"] == user]
            return self._send(200, {"items": owned})
        return self._send(404, {"error": "Not found"})

    def do_POST(self):
        if self.path == "/api/token":
            body = self._read_json()
            u = USERS.get(body.get("email"))
            if not u or u["password"] != body.get("password"):
                return self._send(401, {"error": "Invalid credentials"})
            tok = f"pytok_{uuid.uuid4().hex}"
            TOKENS[tok] = u["id"]
            return self._send(200, {"token": tok})

        if self.path == "/api/items":
            user = self._auth_user()
            if not user:
                return self._send(401, {"error": "Unauthorized"})
            body = self._read_json()
            name = body.get("name")
            if not isinstance(name, str) or not name.strip():
                return self._send(422, {"detail": "name is required"})
            item_id = uuid.uuid4().hex[:12]
            item = {"id": item_id, "name": name.strip(), "owner_id": user}
            ITEMS[item_id] = item
            return self._send(201, item)

        return self._send(404, {"error": "Not found"})

    def do_DELETE(self):
        if self.path.startswith("/api/items/"):
            user = self._auth_user()
            if not user:
                return self._send(401, {"error": "Unauthorized"})
            item_id = self.path.rsplit("/", 1)[-1]
            item = ITEMS.get(item_id)
            if not item:
                return self._send(404, {"error": "Not found"})
            if item["owner_id"] != user:
                return self._send(403, {"error": "Forbidden"})
            del ITEMS[item_id]
            return self._send(204, None)
        return self._send(404, {"error": "Not found"})


if __name__ == "__main__":
    port = int(os.getenv("PORT", "8000"))
    HTTPServer(("127.0.0.1", port), Handler).serve_forever()
