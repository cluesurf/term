from dataclasses import dataclass

@dataclass(frozen=True)
class Request:
    method: str
    path: str
    body: str

@dataclass(frozen=True)
class Response:
    status: int
    body: str

def handle_request(request: Request) -> Response:
    if request.method == "GET" and request.path == "/health":
        return Response(status=200, body="ok")
    if request.method == "GET" and request.path.startswith("/users/"):
        identifier = request.path[len("/users/"):] or "none"
        return Response(status=200, body=f"user:{identifier}")
    return Response(status=404, body="not found")
