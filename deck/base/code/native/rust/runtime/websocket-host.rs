// Runtime WebSocket client bridge for Rust over tokio-tungstenite.
// Reached only through `@term/base/websocket`.
mod websocket_host {
    use std::any::Any;
    use std::cell::{Cell, RefCell};
    use std::rc::Rc;

    type StreamSlot = (
        tokio::runtime::Runtime,
        RefCell<
            Option<
                tokio_tungstenite::WebSocketStream<
                    tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>,
                >,
            >,
        >,
        Cell<bool>,
    );

    pub fn connect(
        url: String,
        headers: Rc<RefCell<crate::TermMap<String, String>>>,
        protocols: Rc<RefCell<Vec<String>>>,
    ) -> Rc<dyn Any> {
        let _ = (&headers, &protocols);
        match tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
        {
            Ok(rt) => match rt.block_on(tokio_tungstenite::connect_async(url.as_str())) {
                Ok((stream, _)) => Rc::new((rt, RefCell::new(Some(stream)), Cell::new(true))),
                Err(_) => Rc::new((
                    rt,
                    RefCell::new(
                        None::<
                            tokio_tungstenite::WebSocketStream<
                                tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>,
                            >,
                        >,
                    ),
                    Cell::new(false),
                )),
            },
            Err(_) => Rc::new(()),
        }
    }

    pub fn send_text(dock: Rc<dyn Any>, payload: String) {
        if let Some((rt, slot, open)) = dock.downcast_ref::<StreamSlot>() {
            if let Some(ws) = slot.borrow_mut().as_mut() {
                let sent = rt.block_on(futures_util::SinkExt::send(
                    ws,
                    tokio_tungstenite::tungstenite::Message::Text(payload.into()),
                ));
                if sent.is_err() {
                    open.set(false);
                }
            }
        }
    }

    pub fn send_bytes(dock: Rc<dyn Any>, payload: Vec<u8>) {
        if let Some((rt, slot, open)) = dock.downcast_ref::<StreamSlot>() {
            if let Some(ws) = slot.borrow_mut().as_mut() {
                let sent = rt.block_on(futures_util::SinkExt::send(
                    ws,
                    tokio_tungstenite::tungstenite::Message::Binary(payload.into()),
                ));
                if sent.is_err() {
                    open.set(false);
                }
            }
        }
    }

    pub fn on_message(
        dock: Rc<dyn Any>,
        on_text: Rc<dyn Fn(String)>,
        on_binary: Rc<dyn Fn(Vec<u8>)>,
    ) {
        let _ = (&dock, &on_text, &on_binary);
        panic!(
            "@term/base/websocket on-message is not supported on Rust; use pull-based @term/base/network/websocket"
        );
    }

    pub fn on_close(dock: Rc<dyn Any>, handler: Rc<dyn Fn(i64, String)>) {
        let _ = (&dock, &handler);
        panic!(
            "@term/base/websocket on-close is not supported on Rust; use pull-based @term/base/network/websocket"
        );
    }

    pub fn on_error(dock: Rc<dyn Any>, handler: Rc<dyn Fn(String)>) {
        let _ = (&dock, &handler);
        panic!(
            "@term/base/websocket on-error is not supported on Rust; use pull-based @term/base/network/websocket"
        );
    }

    pub fn close(dock: Rc<dyn Any>, code: i64, reason: String) {
        if let Some((rt, slot, open)) = dock.downcast_ref::<StreamSlot>() {
            if let Some(mut ws) = slot.borrow_mut().take() {
                let frame = tokio_tungstenite::tungstenite::protocol::CloseFrame {
                    code: (code as u16).into(),
                    reason: reason.into(),
                };
                let _ = rt.block_on(futures_util::SinkExt::send(
                    &mut ws,
                    tokio_tungstenite::tungstenite::Message::Close(Some(frame)),
                ));
            }
            open.set(false);
        }
    }

    pub fn is_open(dock: Rc<dyn Any>) -> bool {
        dock.downcast_ref::<StreamSlot>()
            .is_some_and(|(_, _, open)| open.get())
    }

    pub async fn listen(
        port: i64,
        on_raw_connection: Rc<dyn Fn(Rc<dyn Any>, String)>,
    ) -> Rc<dyn Any> {
        let _ = (port, &on_raw_connection);
        panic!("@term/base/websocket server listen is not yet supported on Rust")
    }

    pub fn server_port(dock: Rc<dyn Any>, fallback: i64) -> i64 {
        let _ = &dock;
        fallback
    }

    pub fn broadcast(dock: Rc<dyn Any>, payload: String) {
        let _ = (&dock, &payload);
        panic!("@term/base/websocket server broadcast is not yet supported on Rust")
    }

    pub async fn close_server(dock: Rc<dyn Any>) {
        let _ = &dock;
        panic!("@term/base/websocket server close is not yet supported on Rust")
    }
}
