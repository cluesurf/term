import argparse

def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="greet")
    parser.add_argument("target", type=str)
    parser.add_argument("--times", type=int, default=1)
    parser.add_argument("--loud", action="store_true")
    return parser

def run_greet(target: str, times: int = 1, loud: bool = False) -> str:
    line = f"hello, {target}"
    if loud:
        line = line.upper()
    return "\n".join([line] * times)
