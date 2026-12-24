import unittest
import json
from urllib.request import urlopen
from app.core.config import settings
import sklearn, pandas, numpy, joblib


class Health(unittest.TestCase):
    def test_routes(self):
        base = f"http://{settings.host}:{settings.port}"
        for path in ["/", "/docs", "/health", "/api/v1/models/status"]:
            with urlopen(base + path, timeout=5) as response:
                self.assertEqual(response.status, 200)
                if path.endswith("status"):
                    self.assertEqual(json.load(response), dict(trained=False, loaded=False, models=[]))