from enum import Enum, auto

class WorkerState(Enum):
    IDLE = auto()
    RUNNING = auto()
    PAUSED = auto()
    STOPPED = auto()

class WorkerEvent(Enum):
    START = auto()
    PAUSE = auto()
    RESUME = auto()
    STOP = auto()

def next_state(current: WorkerState, event: WorkerEvent) -> WorkerState:
    match (current, event):
        case (WorkerState.STOPPED, _) | (_, WorkerEvent.STOP):
            return WorkerState.STOPPED
        case (WorkerState.IDLE, WorkerEvent.START):
            return WorkerState.RUNNING
        case (WorkerState.RUNNING, WorkerEvent.PAUSE):
            return WorkerState.PAUSED
        case (WorkerState.PAUSED, WorkerEvent.RESUME):
            return WorkerState.RUNNING
        case _:
            return current
