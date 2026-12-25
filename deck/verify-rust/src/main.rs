//! Standalone CLI binary (`fate-verify-min`) for Checker B.
//! Reads canonical `.tproof-min` bytes from a file, `--stdin`, or `--stdin-hex`,
//! verifies them with zero Fate compiler codegen, and emits a deterministic trust manifest.

use fate_verify_min::{from_hex, sha256, to_hex, verify_tproof_min, VerifyPolicy};
use std::env;
use std::fs;
use std::io::{self, Read};
use std::process;

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    let mut policy = VerifyPolicy::default();
    let mut format = String::from("json");
    let mut use_stdin = false;
    let mut use_stdin_hex = false;
    let mut input_path: Option<String> = None;

    let mut i = 0usize;
    while i < args.len() {
        match args[i].as_str() {
            "--stdin" => use_stdin = true,
            "--stdin-hex" => use_stdin_hex = true,
            "--allow-all-axioms" => policy.enforce_pure_constructive = false,
            "--expected-lock-hash" => {
                i += 1;
                if let Some(v) = args.get(i) {
                    policy.expected_lock_digest = v.to_lowercase();
                } else {
                    eprintln!("missing value for --expected-lock-hash");
                    process::exit(2);
                }
            }
            "--lock-file" => {
                i += 1;
                let path = match args.get(i) {
                    Some(p) => p,
                    None => {
                        eprintln!("missing value for --lock-file");
                        process::exit(2);
                    }
                };
                match fs::read(path) {
                    Ok(bytes) => policy.expected_lock_digest = to_hex(&sha256(&bytes)),
                    Err(error) => {
                        eprintln!("failed to read lock file: {error}");
                        process::exit(2);
                    }
                }
            }
            "--expected-import-seal" => {
                i += 1;
                let entry = match args.get(i) {
                    Some(v) => v,
                    None => {
                        eprintln!("missing value for --expected-import-seal");
                        process::exit(2);
                    }
                };
                match entry.split_once('=') {
                    Some((module_path, digest)) if !module_path.is_empty() && !digest.is_empty() => {
                        policy.expected_import_seals.insert(module_path.to_string(), digest.to_lowercase());
                    }
                    _ => {
                        eprintln!("invalid value for --expected-import-seal (expected <module>=<hex>)");
                        process::exit(2);
                    }
                }
            }
            "--allow-axiom" => {
                i += 1;
                if let Some(v) = args.get(i) {
                    policy.allowed_axioms.insert(v.clone());
                } else {
                    eprintln!("missing value for --allow-axiom");
                    process::exit(2);
                }
            }
            "--step-limit" => {
                i += 1;
                let parsed = args.get(i).and_then(|v| v.parse::<usize>().ok());
                match parsed {
                    Some(limit) => policy.step_limit = limit,
                    None => {
                        eprintln!("invalid value for --step-limit");
                        process::exit(2);
                    }
                }
            }
            "--format" => {
                i += 1;
                if let Some(v) = args.get(i) {
                    format = v.clone();
                }
            }
            other if !other.starts_with("--") && input_path.is_none() => {
                input_path = Some(other.to_string());
            }
            other => {
                eprintln!("unknown argument: {other}");
                process::exit(2);
            }
        }
        i += 1;
    }

    let raw_bytes: Vec<u8> = if use_stdin_hex {
        let mut hex = String::new();
        if let Err(error) = io::stdin().read_to_string(&mut hex) {
            eprintln!("failed to read stdin: {error}");
            process::exit(2);
        }
        match from_hex(&hex) {
            Ok(bytes) => bytes,
            Err(code) => {
                println!("{{\"ok\":false,\"axioms\":[],\"open_claims\":[],\"oracles\":[],\"import_seals\":[],\"verified_count\":0,\"error_code\":\"{code}\",\"error_message\":\"Invalid hex input\"}}");
                process::exit(1);
            }
        }
    } else if use_stdin {
        let mut buf = Vec::new();
        if let Err(error) = io::stdin().read_to_end(&mut buf) {
            eprintln!("failed to read stdin: {error}");
            process::exit(2);
        }
        buf
    } else if let Some(path) = input_path {
        match fs::read(&path) {
            Ok(bytes) => bytes,
            Err(error) => {
                eprintln!("failed to read input file {path}: {error}");
                process::exit(2);
            }
        }
    } else {
        eprintln!("usage: fate-verify-min [--stdin | --stdin-hex | <file>] [--expected-lock-hash <hex>] [--lock-file <path>] [--expected-import-seal <module=hex>] [--allow-axiom <name>] [--allow-all-axioms] [--step-limit <n>] [--format json|text]");
        process::exit(2);
    };

    let manifest = verify_tproof_min(&raw_bytes, &policy);
    if format == "text" {
        print!("{}", manifest.to_text());
    } else {
        println!("{}", manifest.to_json());
    }
    process::exit(if manifest.ok { 0 } else { 1 });
}
