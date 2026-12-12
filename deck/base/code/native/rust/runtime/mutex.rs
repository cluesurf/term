// Mutex runtime: an async FIFO lock backed by a local waiter queue and Waker notifications,
// integrated with Term's single-loop executor (`crate::__term_progressed()`) with zero busy spinning
// and zero tokio dependency. Reached only through the public mutex API.
mod mutex {
    use std::cell::RefCell;
    use std::collections::VecDeque;
    use std::future::Future;
    use std::pin::Pin;
    use std::rc::Rc;
    use std::task::{Context, Poll, Waker};

    struct Waiter {
        granted: bool,
        waker: Option<Waker>,
    }

    struct MutexState {
        locked: bool,
        waiters: VecDeque<Rc<RefCell<Waiter>>>,
    }

    #[derive(Clone)]
    pub struct SeedMutex {
        state: Rc<RefCell<MutexState>>,
    }

    pub fn make() -> SeedMutex {
        SeedMutex {
            state: Rc::new(RefCell::new(MutexState {
                locked: false,
                waiters: VecDeque::new(),
            })),
        }
    }

    struct Acquire {
        handle: SeedMutex,
        ticket: Option<Rc<RefCell<Waiter>>>,
    }

    impl Future for Acquire {
        type Output = ();

        fn poll(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<()> {
            if let Some(ticket) = &self.ticket {
                let mut waiter = ticket.borrow_mut();
                if waiter.granted {
                    drop(waiter);
                    self.ticket = None;
                    crate::__term_progressed();
                    return Poll::Ready(());
                }
                waiter.waker = Some(cx.waker().clone());
                return Poll::Pending;
            }

            let mut state = self.handle.state.borrow_mut();
            if !state.locked {
                state.locked = true;
                drop(state);
                crate::__term_progressed();
                return Poll::Ready(());
            }

            let ticket = Rc::new(RefCell::new(Waiter {
                granted: false,
                waker: Some(cx.waker().clone()),
            }));
            state.waiters.push_back(ticket.clone());
            drop(state);
            self.ticket = Some(ticket);
            Poll::Pending
        }
    }

    impl Drop for Acquire {
        fn drop(&mut self) {
            if let Some(ticket) = self.ticket.take() {
                if ticket.borrow().granted {
                    unlock_sync(&self.handle);
                } else {
                    let mut state = self.handle.state.borrow_mut();
                    state.waiters.retain(|entry| !Rc::ptr_eq(entry, &ticket));
                }
            }
        }
    }

    fn unlock_sync(handle: &SeedMutex) {
        let next = {
            let mut state = handle.state.borrow_mut();
            match state.waiters.pop_front() {
                Some(waiter) => Some(waiter),
                None => {
                    state.locked = false;
                    None
                }
            }
        };
        if let Some(waiter) = next {
            let waker = {
                let mut slot = waiter.borrow_mut();
                slot.granted = true;
                slot.waker.take()
            };
            crate::__term_progressed();
            if let Some(waker) = waker {
                waker.wake();
            }
        }
    }

    pub async fn lock(handle: SeedMutex) {
        Acquire {
            handle,
            ticket: None,
        }
        .await
    }

    pub async fn unlock(handle: SeedMutex) {
        unlock_sync(&handle);
    }
}
