// The rust HTTP server's event streams (network/server `open-stream`, item term-self-host-001-1048), a shim of its own
// so both server shims reach one table: server.rs (`mod runtime`) and server-serve.rs (`mod serving`) each include
// server-thread.rs as a copy, and a table in it would be two tables. Nothing here names the program's executor, so a
// program whose entry only serves builds with it.
//
// A stream is an unbounded channel of chunks. Its sender stays here, on the program's thread, where every write is
// made; its receiver is taken by the answer that names the stream (server-thread.rs `answer`) and goes to the server
// thread as the response's body, which hyper reads as the chunks come. The stream is over when its receiver is gone
// (hyper drops the body once a write to the peer fails) or when `shut` drops the sender, which ends the body.
mod server_stream {
    use bytes::Bytes;
    use std::cell::RefCell;
    use std::collections::HashMap;
    use tokio::sync::mpsc::{unbounded_channel, UnboundedReceiver, UnboundedSender};

    thread_local! {
        static SENDERS: RefCell<HashMap<i64, UnboundedSender<Bytes>>> = RefCell::new(HashMap::new());
        static WAITING: RefCell<HashMap<i64, UnboundedReceiver<Bytes>>> = RefCell::new(HashMap::new());
        static NEXT: RefCell<i64> = RefCell::new(1);
    }

    // a new stream's number
    pub fn flow() -> i64 {
        let id = NEXT.with(|next| {
            let mut next = next.borrow_mut();
            let id = *next;
            *next += 1;
            id
        });
        let (sender, receiver) = unbounded_channel::<Bytes>();
        SENDERS.with(|senders| senders.borrow_mut().insert(id, sender));
        WAITING.with(|waiting| waiting.borrow_mut().insert(id, receiver));

        id
    }

    // write a chunk: false once the stream is over
    pub fn feed(id: i64, chunk: String) -> bool {
        SENDERS.with(|senders| {
            let mut senders = senders.borrow_mut();
            let sent = match senders.get(&id) {
                Some(sender) => sender.send(Bytes::from(chunk)).is_ok(),
                None => false,
            };
            if !sent {
                senders.remove(&id);
            }
            sent
        })
    }

    // close the stream: the body ends once hyper has written what came before
    pub fn shut(id: i64) {
        SENDERS.with(|senders| senders.borrow_mut().remove(&id));
        WAITING.with(|waiting| waiting.borrow_mut().remove(&id));
    }

    // whether the stream is over: shut, or its body let go by the server thread
    pub fn gone(id: i64) -> bool {
        SENDERS.with(|senders| match senders.borrow().get(&id) {
            Some(sender) => sender.is_closed(),
            None => true,
        })
    }

    // the body of the stream `id`, taken once by the answer that names it
    pub fn take(id: i64) -> Option<UnboundedReceiver<Bytes>> {
        WAITING.with(|waiting| waiting.borrow_mut().remove(&id))
    }
}
