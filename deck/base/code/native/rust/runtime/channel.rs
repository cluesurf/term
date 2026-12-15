// Channel runtime over a queue the program's one loop owns. The opaque handle a seed channel holds is a SeedChannel,
// an Rc'd buffer of messages with close state and waiter wakers. A message is any Term value, boxed as `Rc<dyn Any>`:
// the public `channel` form types it by a downcast on the way out only when `delivery_ok` is true.
mod channel {
    use std::any::Any;
    use std::cell::RefCell;
    use std::collections::VecDeque;
    use std::future::Future;
    use std::pin::Pin;
    use std::rc::Rc;
    use std::task::{Context, Poll, Waker};

    struct ChannelState {
        queue: VecDeque<Rc<dyn Any>>,
        waiters: VecDeque<Rc<RefCell<Option<Waker>>>>,
        closed: bool,
    }

    #[derive(Clone)]
    pub struct SeedChannel {
        state: Rc<RefCell<ChannelState>>,
    }

    #[derive(Clone)]
    pub struct SeedDelivery {
        item: Option<Rc<dyn Any>>,
    }

    pub fn make() -> SeedChannel {
        SeedChannel {
            state: Rc::new(RefCell::new(ChannelState {
                queue: VecDeque::new(),
                waiters: VecDeque::new(),
                closed: false,
            })),
        }
    }

    pub fn send_now(target: SeedChannel, item: Rc<dyn Any>) -> bool {
        let waiter = {
            let mut state = target.state.borrow_mut();
            if state.closed {
                return false;
            }
            state.queue.push_back(item);
            let mut found = None;
            while let Some(slot) = state.waiters.pop_front() {
                if let Some(waker) = slot.borrow_mut().take() {
                    found = Some(waker);
                    break;
                }
            }
            found
        };
        crate::__term_progressed();
        if let Some(waker) = waiter {
            waker.wake();
        }
        true
    }

    pub async fn send(target: SeedChannel, item: Rc<dyn Any>) -> bool {
        send_now(target, item)
    }

    struct Next {
        source: SeedChannel,
        ticket: Option<Rc<RefCell<Option<Waker>>>>,
    }

    impl Future for Next {
        type Output = SeedDelivery;

        fn poll(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<SeedDelivery> {
            let mut state = self.source.state.borrow_mut();
            if let Some(item) = state.queue.pop_front() {
                drop(state);
                if let Some(ticket) = self.ticket.take() {
                    ticket.borrow_mut().take();
                }
                crate::__term_progressed();
                return Poll::Ready(SeedDelivery { item: Some(item) });
            }
            if state.closed {
                drop(state);
                if let Some(ticket) = self.ticket.take() {
                    ticket.borrow_mut().take();
                }
                crate::__term_progressed();
                return Poll::Ready(SeedDelivery { item: None });
            }
            let should_enqueue = match &self.ticket {
                Some(ticket) => {
                    let mut slot = ticket.borrow_mut();
                    let was_popped = slot.is_none();
                    *slot = Some(cx.waker().clone());
                    was_popped
                }
                None => false,
            };
            if should_enqueue {
                if let Some(ticket) = &self.ticket {
                    state.waiters.push_back(ticket.clone());
                }
                drop(state);
            } else if self.ticket.is_none() {
                let ticket = Rc::new(RefCell::new(Some(cx.waker().clone())));
                state.waiters.push_back(ticket.clone());
                drop(state);
                self.ticket = Some(ticket);
            } else {
                drop(state);
            }
            Poll::Pending
        }
    }

    impl Drop for Next {
        fn drop(&mut self) {
            if let Some(ticket) = self.ticket.take() {
                ticket.borrow_mut().take();
            }
        }
    }

    pub async fn receive(source: SeedChannel) -> SeedDelivery {
        Next {
            source,
            ticket: None,
        }
        .await
    }

    pub fn try_receive(source: SeedChannel) -> SeedDelivery {
        let item = source.state.borrow_mut().queue.pop_front();
        SeedDelivery { item }
    }

    pub async fn close(target: SeedChannel) {
        let wakers: Vec<Waker> = {
            let mut state = target.state.borrow_mut();
            if state.closed {
                return;
            }
            state.closed = true;
            let mut list = Vec::with_capacity(state.waiters.len());
            while let Some(slot) = state.waiters.pop_front() {
                if let Some(waker) = slot.borrow_mut().take() {
                    list.push(waker);
                }
            }
            list
        };
        crate::__term_progressed();
        for waker in wakers {
            waker.wake();
        }
    }

    pub fn is_closed(target: SeedChannel) -> bool {
        target.state.borrow().closed
    }

    pub fn delivery_ok(delivery: SeedDelivery) -> bool {
        delivery.item.is_some()
    }

    pub fn delivery_item(delivery: SeedDelivery) -> Rc<dyn Any> {
        delivery.item.expect("channel delivery item read after close")
    }
}
