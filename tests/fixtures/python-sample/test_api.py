import json
import os
import unittest
import urllib.error
import urllib.request

BASE_URL = os.getenv("API_BASE_URL", "http://127.0.0.1:8000")


def api_call(method, path, token=None, body=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(f"{BASE_URL}{path}", data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=5) as res:
            raw = res.read().decode("utf-8")
            return res.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as err:
        raw = err.read().decode("utf-8")
        return err.code, json.loads(raw) if raw else None


def login(email, password):
    status, body = api_call("POST", "/api/token", body={"email": email, "password": password})
    assert status == 200
    return body["token"]


class PythonSampleApiTests(unittest.TestCase):
    def test_T_001_token_invalid_returns_401(self):
        status, body = api_call("POST", "/api/token", body={"email": "alice@example.com", "password": "wrong"})
        self.assertEqual(status, 401)
        self.assertIn("error", body)

    def test_T_002_get_items_unauth_returns_401(self):
        status, _ = api_call("GET", "/api/items")
        self.assertEqual(status, 401)

    def test_T_003_post_items_validation_returns_422(self):
        tok = login("alice@example.com", "AlicePassword123!")
        status, body = api_call("POST", "/api/items", token=tok, body={"name": ""})
        self.assertEqual(status, 422)
        self.assertIn("detail", body)

    def test_T_004_post_and_get_items_happy_path_and_isolation(self):
        tok_a = login("alice@example.com", "AlicePassword123!")
        tok_b = login("bob@example.com", "BobPassword123!")
        created_id = None
        try:
            st, item = api_call("POST", "/api/items", token=tok_a, body={"name": "Py Item"})
            self.assertEqual(st, 201)
            created_id = item["id"]

            st_b, list_b = api_call("GET", "/api/items", token=tok_b)
            self.assertEqual(st_b, 200)
            self.assertFalse(any(i["id"] == created_id for i in list_b["items"]))
        finally:
            if created_id:
                del_st, del_body = api_call("DELETE", f"/api/items/{created_id}", token=tok_a)
                self.assertEqual(del_st, 204)
                self.assertIsNone(del_body)

    def test_T_005_delete_item_idor_returns_403_and_cleanup_404(self):
        tok_a = login("alice@example.com", "AlicePassword123!")
        tok_b = login("bob@example.com", "BobPassword123!")
        st, item = api_call("POST", "/api/items", token=tok_a, body={"name": "Owned"})
        self.assertEqual(st, 201)
        item_id = item["id"]
        try:
            idor_st, _ = api_call("DELETE", f"/api/items/{item_id}", token=tok_b)
            self.assertEqual(idor_st, 403)
        finally:
            del_st, _ = api_call("DELETE", f"/api/items/{item_id}", token=tok_a)
            self.assertEqual(del_st, 204)
            re_del, _ = api_call("DELETE", f"/api/items/{item_id}", token=tok_a)
            self.assertEqual(re_del, 404)


if __name__ == "__main__":
    unittest.main()
