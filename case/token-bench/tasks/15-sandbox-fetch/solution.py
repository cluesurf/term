from dataclasses import dataclass
from urllib.parse import urlparse
from urllib.request import urlopen

@dataclass(frozen=True)
class Ok:
    body: str

@dataclass(frozen=True)
class Failed:
    reason: str

FetchOutcome = Ok | Failed

def fetch_allowed(allowed_origin: str, target_url: str) -> FetchOutcome:
    parsed = urlparse(target_url)
    origin = f"{parsed.scheme}://{parsed.netloc}"
    if origin != allowed_origin:
        return Failed("origin not allowed")
    with urlopen(target_url, timeout=10) as response:
        if response.status >= 400:
            return Failed(f"status {response.status}")
        return Ok(response.read().decode("utf-8"))
