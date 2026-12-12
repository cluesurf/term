#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LightPhase {
    Red,
    Green,
    Yellow,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LightEvent {
    Advance,
    Emergency,
}

pub fn next_phase(current: LightPhase, signal: LightEvent) -> LightPhase {
    match signal {
        LightEvent::Emergency => LightPhase::Red,
        LightEvent::Advance => match current {
            LightPhase::Red => LightPhase::Green,
            LightPhase::Green => LightPhase::Yellow,
            LightPhase::Yellow => LightPhase::Red,
        },
    }
}
