// Minimal one-shot async gate shim for Rust single-loop channel and mutex suspension.
// FIFO queues, lock flags, and close state run in pure Term (`native/shared/{channel,mutex}.term`).
mod mutex {
    use std::cell::RefCell;
    use std::future::Future;
    use std::pin::Pin;
    use std::rc::Rc;
    use std::task::{Context, Poll, Waker};

    struct GateState {
        ready: bool,
        dropped: bool,
        waker: Option<Waker>,
    }

    #[derive(Clone)]
    pub struct AsyncGate(Rc<RefCell<GateState>>);

    pub fn make_gate() -> AsyncGate {
        AsyncGate(Rc::new(RefCell::new(GateState {
            ready: false,
            dropped: false,
            waker: None,
        })))
    }

    pub fn wake_gate(gate: AsyncGate) -> bool {
        let waker = {
            let mut state = gate.0.borrow_mut();
            if state.dropped || state.ready {
                return false;
            }
            state.ready = true;
            state.waker.take()
        };
        crate::__term_progressed();
        if let Some(waker) = waker {
            waker.wake();
        }
        true
    }

    struct WaitGate {
        gate: AsyncGate,
        completed: bool,
    }

    impl Future for WaitGate {
        type Output = ();

        fn poll(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<()> {
            let ready = {
                let mut state = self.gate.0.borrow_mut();
                if state.ready {
                    true
                } else {
                    state.waker = Some(cx.waker().clone());
                    false
                }
            };
            if ready {
                self.completed = true;
                crate::__term_progressed();
                return Poll::Ready(());
            }
            Poll::Pending
        }
    }

    impl Drop for WaitGate {
        fn drop(&mut self) {
            if !self.completed {
                let mut state = self.gate.0.borrow_mut();
                state.dropped = true;
                state.waker = None;
            }
        }
    }

    pub async fn wait_gate(gate: AsyncGate) {
        WaitGate {
            gate,
            completed: false,
        }
        .await
    }
}
