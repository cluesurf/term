#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SwitchState {
    Enabled,
    Disabled,
}

pub fn flip_switch(current: SwitchState) -> SwitchState {
    match current {
        SwitchState::Enabled => SwitchState::Disabled,
        SwitchState::Disabled => SwitchState::Enabled,
    }
}

pub fn flip_times(mut current: SwitchState, flips: usize) -> SwitchState {
    for _ in 0..flips {
        current = flip_switch(current);
    }
    current
}
