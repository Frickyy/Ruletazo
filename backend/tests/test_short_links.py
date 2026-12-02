from fastapi.testclient import TestClient

from app.main import app


def test_short_links_redirect_with_the_source():
    client = TestClient(app)
    for path, source in {"/yt": "youtube", "/tt": "tiktok", "/x": "x"}.items():
        response = client.get(path, follow_redirects=False)
        assert response.status_code == 302
        assert response.headers["location"] == f"/?ref={source}"
        assert response.headers["cache-control"] == "no-store"
