import pytest
import requests

import main


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(main, "API_KEY", "test-key")
    return main.app.test_client()


class FakeResponse:
    def __init__(self, status=200, payload=None):
        self.status_code = status
        self._payload = payload or {}

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.exceptions.HTTPError()

    def json(self):
        return self._payload


def test_health(client):
    r = client.get("/")
    assert r.status_code == 200
    assert r.get_json()["status"] == "healthy"


def test_weather_ok(client, monkeypatch):
    seen = {}

    def fake_get(url, params, timeout):
        seen.update(params=params)
        return FakeResponse(payload={"location": {"name": "Cairo"}})

    monkeypatch.setattr(main.requests, "get", fake_get)
    r = client.get("/weather/Cairo")
    assert r.status_code == 200
    assert r.get_json()["location"]["name"] == "Cairo"
    assert seen["params"] == {"key": "test-key", "q": "Cairo"}


def test_missing_api_key(client, monkeypatch):
    monkeypatch.setattr(main, "API_KEY", "")
    assert client.get("/weather/Cairo").status_code == 500


@pytest.mark.parametrize(
    "error, expected",
    [
        (requests.exceptions.Timeout(), 504),
        (requests.exceptions.ConnectionError(), 502),
    ],
)
def test_upstream_failures(client, monkeypatch, error, expected):
    def boom(*a, **k):
        raise error

    monkeypatch.setattr(main.requests, "get", boom)
    assert client.get("/weather/Cairo").status_code == expected


def test_upstream_http_error(client, monkeypatch):
    monkeypatch.setattr(main.requests, "get", lambda *a, **k: FakeResponse(status=400))
    r = client.get("/weather/Nowhere")
    assert r.status_code == 502
    assert r.get_json()["status_code"] == 400
