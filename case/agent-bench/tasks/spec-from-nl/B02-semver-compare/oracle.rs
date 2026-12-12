mod reference;
use reference::{compare_version, SemanticVersion};

fn main() {
    let base = SemanticVersion { major: 3, minor: 5, patch: 0 };
    let patch_up = SemanticVersion { major: 3, minor: 5, patch: 2 };
    let minor_up = SemanticVersion { major: 3, minor: 6, patch: 0 };
    let major_up = SemanticVersion { major: 4, minor: 0, patch: 0 };
    assert_eq!(compare_version(&base, &base), 0);
    assert_eq!(compare_version(&base, &patch_up), -1);
    assert_eq!(compare_version(&minor_up, &patch_up), 1);
    assert_eq!(compare_version(&major_up, &minor_up), 1);
    println!("PASS");
}
