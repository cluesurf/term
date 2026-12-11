#[derive(Clone, Copy, PartialEq, Eq)]
pub enum WorkerState {
    Idle,
    Running,
    Paused,
    Stopped,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum WorkerEvent {
    Start,
    Pause,
    Resume,
    Stop,
}

pub fn next_state(current: WorkerState, event: WorkerEvent) -> WorkerState {
    match (current, event) {
        (WorkerState::Stopped, _) | (_, WorkerEvent::Stop) => WorkerState::Stopped,
        (WorkerState::Idle, WorkerEvent::Start) => WorkerState::Running,
        (WorkerState::Running, WorkerEvent::Pause) => WorkerState::Paused,
        (WorkerState::Paused, WorkerEvent::Resume) => WorkerState::Running,
        (state, _) => state,
    }
}
