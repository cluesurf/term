pub struct Request {
    pub method: String,
    pub path: String,
    pub body: String,
}

pub struct Response {
    pub status: i64,
    pub body: String,
}

pub fn handle_request(request: &Request) -> Response {
    if request.method == "GET" && request.path == "/health" {
        return Response { status: 200, body: String::from("ok") };
    }
    if request.method == "GET" {
        if let Some(identifier) = request.path.strip_prefix("/users/") {
            let value = if identifier.is_empty() { "none" } else { identifier };
            return Response { status: 200, body: format!("user:{}", value) };
        }
    }
    Response { status: 404, body: String::from("not found") }
}
