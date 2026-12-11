pub struct GreetOptions {
    pub target: String,
    pub times: usize,
    pub loud: bool,
}

pub fn parse_greet_arguments(arguments: &[String]) -> GreetOptions {
    let mut target = String::new();
    let mut times: usize = 1;
    let mut loud = false;
    let mut index = 0;
    while index < arguments.len() {
        match arguments[index].as_str() {
            "--loud" => loud = true,
            "--times" if index + 1 < arguments.len() => {
                index += 1;
                times = arguments[index].parse().unwrap_or(1);
            }
            value if target.is_empty() => target = value.to_string(),
            _ => {}
        }
        index += 1;
    }
    GreetOptions { target, times, loud }
}

pub fn run_greet(options: &GreetOptions) -> String {
    let base_line = format!("hello, {}", options.target);
    let line = if options.loud { base_line.to_uppercase() } else { base_line };
    vec![line; options.times].join("\n")
}
