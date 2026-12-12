pub enum AllowedVerb {
    GitStatus,
    GitDiffStat,
    GitLogShort,
}

pub struct CommandPlan {
    pub binary: &'static str,
    pub arguments: Vec<&'static str>,
}

pub fn build_command_plan(verb: AllowedVerb) -> CommandPlan {
    match verb {
        AllowedVerb::GitStatus => CommandPlan { binary: "git", arguments: vec!["status", "--short"] },
        AllowedVerb::GitDiffStat => CommandPlan { binary: "git", arguments: vec!["diff", "--stat"] },
        AllowedVerb::GitLogShort => {
            CommandPlan { binary: "git", arguments: vec!["log", "-n", "5", "--oneline"] }
        }
    }
}
