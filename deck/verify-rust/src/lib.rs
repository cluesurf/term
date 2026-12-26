//! Standalone zero-dependency Rust verifier (Checker B) for `.tproof-min` proof certificates.
//!
//! Independently verifies the exact canonical `.tproof-min` wire format checked by Checker A
//! (`deck/proof/code/kernel/`): SHA-256 trailer, magic/version/`KERNEL.lock` digest, acyclic
//! universe and expression DAGs (`child < id`), Bellman-Ford universe acyclicity (`__zero__ = 0`),
//! fuel-bounded WHNF, bidirectional dependent typechecking over the 8 frozen primitives,
//! Quantitative Type Theory (`0`/`1`/`many` including `J` linearity), `Prop -> Type` large
//! elimination refusal, and transitive axiom/open-claim/oracle manifest verification.

use std::collections::{BTreeMap, BTreeSet};

/// Pure-Rust FIPS 180-4 SHA-256 digest (zero external crates).
pub fn sha256(data: &[u8]) -> [u8; 32] {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
        0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];
    let bit_len = (data.len() as u64).wrapping_mul(8);
    let mut padded = Vec::with_capacity(((data.len() + 9 + 63) / 64) * 64);
    padded.extend_from_slice(data);
    padded.push(0x80);
    while (padded.len() % 64) != 56 {
        padded.push(0);
    }
    padded.extend_from_slice(&bit_len.to_be_bytes());
    for chunk in padded.chunks_exact(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([chunk[4 * i], chunk[4 * i + 1], chunk[4 * i + 2], chunk[4 * i + 3]]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }
        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let t1 = hh.wrapping_add(s1).wrapping_add(ch).wrapping_add(K[i]).wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let t2 = s0.wrapping_add(maj);
            hh = g; g = f; f = e; e = d.wrapping_add(t1);
            d = c; c = b; b = a; a = t1.wrapping_add(t2);
        }
        for (slot, delta) in h.iter_mut().zip([a, b, c, d, e, f, g, hh]) {
            *slot = slot.wrapping_add(delta);
        }
    }
    let mut out = [0u8; 32];
    for (i, word) in h.iter().enumerate() {
        out[4 * i..4 * i + 4].copy_from_slice(&word.to_be_bytes());
    }
    out
}

pub fn to_hex(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

pub fn from_hex(text: &str) -> Result<Vec<u8>, &'static str> {
    let trimmed = text.trim();
    if trimmed.len() % 2 != 0 {
        return Err("invalid-hex-length");
    }
    let mut out = Vec::with_capacity(trimmed.len() / 2);
    let raw = trimmed.as_bytes();
    let nibble = |b: u8| -> Option<u8> {
        match b {
            b'0'..=b'9' => Some(b - b'0'),
            b'a'..=b'f' => Some(b - b'a' + 10),
            b'A'..=b'F' => Some(b - b'A' + 10),
            _ => None,
        }
    };
    for pair in raw.chunks_exact(2) {
        let hi = nibble(pair[0]).ok_or("invalid-hex-character")?;
        let lo = nibble(pair[1]).ok_or("invalid-hex-character")?;
        out.push((hi << 4) | lo);
    }
    Ok(out)
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Level {
    Zero,
    Succ(Box<Level>),
    Max(Box<Level>, Box<Level>),
    IMax(Box<Level>, Box<Level>),
    Param(String),
}

#[derive(Clone, Debug)]
pub enum LevelConstraint {
    Offset { from_level: String, to_level: String, weight: i32 },
    IMax { left: Level, right: Level, target: Level },
}

#[derive(Clone, Debug)]
pub struct Expr {
    pub tag: u8,
    pub data: u32,
    pub name: String,
    pub universe: Option<Level>,
    pub children: Vec<Expr>,
}

impl Expr {
    fn atom(tag: u8) -> Self {
        Self { tag, data: 2, name: String::new(), universe: None, children: Vec::new() }
    }
    fn node(tag: u8, children: Vec<Expr>) -> Self {
        Self { tag, data: 2, name: String::new(), universe: None, children }
    }
    fn var(index: u32) -> Self {
        Self { tag: 0, data: index, name: String::new(), universe: None, children: Vec::new() }
    }
    fn sort(universe: Level) -> Self {
        Self { tag: 2, data: 0, name: String::new(), universe: Some(universe), children: Vec::new() }
    }
    fn apply(self, argument: Expr) -> Self {
        Self::node(5, vec![self, argument])
    }
    fn arrow(self, codomain: Expr) -> Self {
        Self::node(3, vec![self, codomain])
    }
}

#[derive(Clone, Debug)]
pub struct Declaration {
    pub kind: u8,
    pub name: String,
    pub universe_parameter_count: u32,
    pub expected_type: Expr,
    pub value: Option<Expr>,
    pub axiom_flags: u32,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ImportSeal {
    pub module_path: String,
    pub digest: String,
}

#[derive(Clone, Debug)]
pub struct KernelModule {
    pub lock_digest: String,
    pub constraints: Vec<LevelConstraint>,
    pub declarations: Vec<Declaration>,
    pub declared_axioms: Vec<String>,
    pub declared_open_claims: Vec<String>,
    pub declared_oracles: Vec<String>,
    pub import_seals: Vec<ImportSeal>,
}

/// Canonical compiled-in SHA-256 digest of `deck/proof/code/kernel/KERNEL.lock`.
pub const FROZEN_KERNEL_LOCK_DIGEST: &str =
    "fcd185ca4e37a3ceacff43a0f880d32cf990cc5cedb2a1afb72ad55eaf57ac58";

#[derive(Clone, Debug)]
pub struct VerifyPolicy {
    pub expected_lock_digest: String,
    pub expected_import_seals: BTreeMap<String, String>,
    pub enforce_pure_constructive: bool,
    pub allowed_axioms: BTreeSet<String>,
    pub step_limit: usize,
}

impl Default for VerifyPolicy {
    fn default() -> Self {
        Self {
            expected_lock_digest: FROZEN_KERNEL_LOCK_DIGEST.to_string(),
            expected_import_seals: BTreeMap::new(),
            enforce_pure_constructive: true,
            allowed_axioms: BTreeSet::new(),
            step_limit: 50_000,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct TrustManifest {
    pub ok: bool,
    pub axioms: Vec<String>,
    pub open_claims: Vec<String>,
    pub oracles: Vec<String>,
    pub import_seals: Vec<ImportSeal>,
    pub verified_count: usize,
    pub error_code: String,
    pub error_message: String,
}

impl TrustManifest {
    fn fail(code: &str) -> Self {
        Self {
            ok: false,
            axioms: Vec::new(),
            open_claims: Vec::new(),
            oracles: Vec::new(),
            import_seals: Vec::new(),
            verified_count: 0,
            error_code: code.to_string(),
            error_message: format!("Kernel rejected proof: {code}"),
        }
    }

    pub fn to_json(&self) -> String {
        fn esc(s: &str) -> String {
            let mut out = String::with_capacity(s.len() + 2);
            out.push('"');
            for ch in s.chars() {
                match ch {
                    '"' => out.push_str("\\\""),
                    '\\' => out.push_str("\\\\"),
                    '\n' => out.push_str("\\n"),
                    '\r' => out.push_str("\\r"),
                    '\t' => out.push_str("\\t"),
                    c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
                    c => out.push(c),
                }
            }
            out.push('"');
            out
        }
        let arr = |items: &[String]| -> String {
            format!("[{}]", items.iter().map(|x| esc(x)).collect::<Vec<_>>().join(","))
        };
        let seals = self.import_seals.iter()
            .map(|s| format!("{{\"module_path\":{},\"digest\":{}}}", esc(&s.module_path), esc(&s.digest)))
            .collect::<Vec<_>>()
            .join(",");
        format!(
            "{{\"ok\":{},\"axioms\":{},\"open_claims\":{},\"oracles\":{},\"import_seals\":[{}],\"verified_count\":{},\"error_code\":{},\"error_message\":{}}}",
            self.ok,
            arr(&self.axioms),
            arr(&self.open_claims),
            arr(&self.oracles),
            seals,
            self.verified_count,
            esc(&self.error_code),
            esc(&self.error_message),
        )
    }

    pub fn to_text(&self) -> String {
        format!(
            "ok={}\nverified_count={}\naxioms={}\nopen_claims={}\noracles={}\nerror_code={}\n",
            self.ok,
            self.verified_count,
            self.axioms.join(","),
            self.open_claims.join(","),
            self.oracles.join(","),
            self.error_code
        )
    }
}

fn expected_arity(tag: u8) -> Option<usize> {
    match tag {
        18 | 28 => Some(4),
        7 | 14 | 20 | 21 | 22 | 24 | 27 => Some(3),
        3 | 4 | 5 | 6 | 11 | 19 | 23 | 25 | 26 => Some(2),
        8 | 9 => Some(1),
        0 | 1 | 2 | 10 | 12 | 13 | 15 | 16 | 17 => Some(0),
        _ => None,
    }
}

fn is_binder_tag(tag: u8) -> bool {
    matches!(tag, 3 | 4 | 6 | 19)
}

fn is_type_former(tag: u8) -> bool {
    matches!(tag, 2 | 3 | 6 | 10 | 12 | 15 | 19 | 22 | 25)
}

struct WireReader<'a> {
    buf: &'a [u8],
    pos: usize,
}

impl<'a> WireReader<'a> {
    fn slice(&mut self, n: usize) -> Result<&'a [u8], &'static str> {
        let end = self.pos.checked_add(n).ok_or("unexpected-eof")?;
        if end > self.buf.len() {
            return Err("unexpected-eof");
        }
        let s = &self.buf[self.pos..end];
        self.pos = end;
        Ok(s)
    }
    fn u8(&mut self) -> Result<u8, &'static str> { Ok(self.slice(1)?[0]) }
    fn u32(&mut self) -> Result<u32, &'static str> {
        let b = self.slice(4)?;
        Ok(u32::from_le_bytes([b[0], b[1], b[2], b[3]]))
    }
    fn utf8(&mut self) -> Result<String, &'static str> {
        let len = self.u32()? as usize;
        let raw = self.slice(len)?;
        std::str::from_utf8(raw).map(|s| s.to_string()).map_err(|_| "invalid-utf8")
    }
    fn pick_str(&mut self, pool: &[String]) -> Result<String, &'static str> {
        let id = self.u32()? as usize;
        pool.get(id).cloned().ok_or("invalid-string-id")
    }
    fn pick_dag<T: Clone>(&mut self, pool: &[T], upper: usize, code: &'static str) -> Result<T, &'static str> {
        let id = self.u32()? as usize;
        if id >= upper { return Err(code); }
        pool.get(id).cloned().ok_or(code)
    }
    fn str_list(&mut self, pool: &[String]) -> Result<Vec<String>, &'static str> {
        let count = self.u32()? as usize;
        let mut out = Vec::with_capacity(count.min(4096));
        for _ in 0..count {
            out.push(self.pick_str(pool)?);
        }
        Ok(out)
    }
}

pub fn decode_tproof_min(raw: &[u8]) -> Result<KernelModule, &'static str> {
    if raw.len() < 72 { return Err("truncated-artifact"); }
    let payload_len = raw.len() - 32;
    let computed = sha256(&raw[..payload_len]);
    if computed.as_slice() != &raw[payload_len..] {
        return Err("sha256-trailer-mismatch");
    }
    let mut r = WireReader { buf: &raw[..payload_len], pos: 0 };
    if r.slice(4)? != b"TPMN" || r.u32()? != 1 {
        return Err("invalid-header");
    }
    let lock_digest = to_hex(r.slice(32)?);
    let str_count = r.u32()? as usize;
    let mut strings = Vec::with_capacity(str_count.min(4096));
    for _ in 0..str_count { strings.push(r.utf8()?); }

    let lv_count = r.u32()? as usize;
    let mut levels = Vec::with_capacity(lv_count.min(4096));
    for id in 0..lv_count {
        let tag = r.u8()?;
        let lv = match tag {
            0 => Level::Zero,
            1 => Level::Succ(Box::new(r.pick_dag(&levels, id, "cyclic-dag-index")?)),
            2 => {
                let a = r.pick_dag(&levels, id, "cyclic-dag-index")?;
                let b = r.pick_dag(&levels, id, "cyclic-dag-index")?;
                Level::Max(Box::new(a), Box::new(b))
            }
            3 => {
                let a = r.pick_dag(&levels, id, "cyclic-dag-index")?;
                let b = r.pick_dag(&levels, id, "cyclic-dag-index")?;
                Level::IMax(Box::new(a), Box::new(b))
            }
            4 => Level::Param(r.pick_str(&strings)?),
            _ => return Err("invalid-level-tag"),
        };
        levels.push(lv);
    }

    let c_count = r.u32()? as usize;
    let mut constraints = Vec::with_capacity(c_count.min(4096));
    for _ in 0..c_count {
        match r.u8()? {
            0 => {
                let from_level = r.pick_str(&strings)?;
                let to_level = r.pick_str(&strings)?;
                let weight = r.u32()? as i32;
                constraints.push(LevelConstraint::Offset { from_level, to_level, weight });
            }
            1 => {
                let left = r.pick_dag(&levels, levels.len(), "cyclic-dag-index")?;
                let right = r.pick_dag(&levels, levels.len(), "cyclic-dag-index")?;
                let target = r.pick_dag(&levels, levels.len(), "cyclic-dag-index")?;
                constraints.push(LevelConstraint::IMax { left, right, target });
            }
            _ => return Err("unsupported-universe-constraint"),
        }
    }

    let t_count = r.u32()? as usize;
    let mut terms = Vec::with_capacity(t_count.min(4096));
    for id in 0..t_count {
        let tag = r.u8()?;
        let arity = expected_arity(tag).ok_or("invalid-expression-tag")?;
        let expr = match tag {
            0 => Expr::var(r.u32()?),
            1 => Expr { tag: 1, data: 0, name: r.pick_str(&strings)?, universe: None, children: Vec::new() },
            2 => Expr::sort(r.pick_dag(&levels, levels.len(), "cyclic-dag-index")?),
            3 | 4 => {
                let qty = r.u8()?;
                if qty > 2 { return Err("invalid-quantity-tag"); }
                let a = r.pick_dag(&terms, id, "cyclic-dag-index")?;
                let b = r.pick_dag(&terms, id, "cyclic-dag-index")?;
                Expr { tag, data: qty as u32, name: String::new(), universe: None, children: vec![a, b] }
            }
            _ => {
                let mut children = Vec::with_capacity(arity);
                for _ in 0..arity {
                    children.push(r.pick_dag(&terms, id, "cyclic-dag-index")?);
                }
                Expr::node(tag, children)
            }
        };
        terms.push(expr);
    }

    let d_count = r.u32()? as usize;
    let mut declarations = Vec::with_capacity(d_count.min(4096));
    for _ in 0..d_count {
        let kind = r.u8()?;
        let name = r.pick_str(&strings)?;
        let universe_parameter_count = r.u32()?;
        let expected_type = r.pick_dag(&terms, terms.len(), "cyclic-dag-index")?;
        let has_value = r.u8()?;
        if kind > 2 || has_value > 1 { return Err("invalid-declaration"); }
        let value = if has_value == 1 {
            Some(r.pick_dag(&terms, terms.len(), "cyclic-dag-index")?)
        } else {
            None
        };
        let axiom_flags = r.u32()?;
        declarations.push(Declaration { kind, name, universe_parameter_count, expected_type, value, axiom_flags });
    }

    let declared_axioms = r.str_list(&strings)?;
    let declared_open_claims = r.str_list(&strings)?;
    let declared_oracles = r.str_list(&strings)?;
    let seal_count = r.u32()? as usize;
    let mut import_seals = Vec::with_capacity(seal_count.min(1024));
    for _ in 0..seal_count {
        let module_path = r.pick_str(&strings)?;
        let digest = to_hex(r.slice(32)?);
        import_seals.push(ImportSeal { module_path, digest });
    }
    if r.pos != r.buf.len() { return Err("trailing-bytes"); }
    Ok(KernelModule {
        lock_digest, constraints, declarations, declared_axioms, declared_open_claims, declared_oracles, import_seals,
    })
}

// ---- Universe normalization, comparison, and Bellman-Ford acyclicity ----

fn split_offset(lv: &Level) -> Option<(String, i64)> {
    let mut cur = lv;
    let mut steps = 0i64;
    while let Level::Succ(inner) = cur {
        if steps >= 64 { return None; }
        cur = inner;
        steps += 1;
    }
    match cur {
        Level::Zero => Some(("__zero__".to_string(), steps)),
        Level::Param(name) => Some((name.clone(), steps)),
        _ => None,
    }
}

fn is_nonzero_level(lv: &Level, fuel: usize) -> bool {
    if fuel == 0 { return false; }
    match lv {
        Level::Succ(_) => true,
        Level::Max(a, b) => is_nonzero_level(a, fuel - 1) || is_nonzero_level(b, fuel - 1),
        Level::IMax(_, b) => is_nonzero_level(b, fuel - 1),
        Level::Zero | Level::Param(_) => false,
    }
}

fn normalize_level(lv: &Level, fuel: usize) -> Level {
    if fuel == 0 { return lv.clone(); }
    match lv {
        Level::Zero | Level::Param(_) => lv.clone(),
        Level::Succ(a) => Level::Succ(Box::new(normalize_level(a, fuel - 1))),
        Level::Max(a, b) => {
            let l = normalize_level(a, fuel - 1);
            let r = normalize_level(b, fuel - 1);
            match (&l, &r) {
                (Level::Zero, _) => r,
                (_, Level::Zero) => l,
                (Level::Succ(x), Level::Succ(y)) => {
                    Level::Succ(Box::new(normalize_level(&Level::Max(x.clone(), y.clone()), fuel - 1)))
                }
                _ => Level::Max(Box::new(l), Box::new(r)),
            }
        }
        Level::IMax(a, b) => {
            let l = normalize_level(a, fuel - 1);
            let r = normalize_level(b, fuel - 1);
            match &r {
                Level::Zero => Level::Zero,
                Level::Succ(_) => normalize_level(&Level::Max(Box::new(l), Box::new(r)), fuel - 1),
                _ => Level::IMax(Box::new(l), Box::new(r)),
            }
        }
    }
}

fn is_prop_level(lv: &Level) -> bool {
    matches!(normalize_level(lv, 64), Level::Zero)
}

fn level_leq(left: &Level, right: &Level, fuel: usize) -> bool {
    if fuel == 0 { return false; }
    match left {
        Level::Zero => return true,
        Level::Max(a, b) | Level::IMax(a, b) => {
            return level_leq(a, right, fuel - 1) && level_leq(b, right, fuel - 1);
        }
        _ => {}
    }
    match right {
        Level::Max(a, b) => return level_leq(left, a, fuel - 1) || level_leq(left, b, fuel - 1),
        Level::IMax(a, b) => {
            return is_nonzero_level(b, fuel - 1)
                && level_leq(left, &Level::Max(a.clone(), b.clone()), fuel - 1);
        }
        _ => {}
    }
    match (split_offset(left), split_offset(right)) {
        (Some((lb, lc)), Some((rb, rc))) if lb == "__zero__" || lb == rb => lc <= rc,
        _ => false,
    }
}

fn levels_equal(a: &Level, b: &Level) -> bool {
    let l = normalize_level(a, 64);
    let r = normalize_level(b, 64);
    level_leq(&l, &r, 64) && level_leq(&r, &l, 64)
}

fn push_level_edge(edges: &mut Vec<(String, String, i64)>, lhs: &Level, rhs: &Level) -> bool {
    let ln = normalize_level(lhs, 64);
    let rn = normalize_level(rhs, 64);
    match (split_offset(&ln), split_offset(&rn)) {
        (Some((lb, lc)), Some((rb, rc))) => {
            edges.push((lb, rb, lc - rc));
            true
        }
        _ => false,
    }
}

fn check_universe_acyclicity(constraints: &[LevelConstraint]) -> Result<(), &'static str> {
    let mut edges: Vec<(String, String, i64)> = Vec::new();
    for c in constraints {
        match c {
            LevelConstraint::Offset { from_level, to_level, weight } => {
                edges.push((from_level.clone(), to_level.clone(), *weight as i64));
            }
            LevelConstraint::IMax { left, right, target } => {
                if !is_prop_level(right)
                    && !(push_level_edge(&mut edges, left, target)
                        && push_level_edge(&mut edges, right, target))
                {
                    return Err("unsupported-imax-constraint");
                }
            }
        }
    }
    if edges.is_empty() { return Ok(()); }
    let mut dist: BTreeMap<String, i64> = BTreeMap::new();
    dist.insert("__zero__".to_string(), 0);
    for _ in 0..=edges.len() {
        let mut changed = false;
        for (u, v, w) in &edges {
            let cand = dist.get(u).copied().unwrap_or(0).saturating_add(*w);
            if cand > dist.get(v).copied().unwrap_or(0) {
                dist.insert(v.clone(), cand);
                changed = true;
            }
        }
        if dist.get("__zero__").copied().unwrap_or(0) > 0 {
            return Err("universe-below-zero");
        }
        if !changed { return Ok(()); }
    }
    Err("universe-cycle")
}

// ---- De Bruijn shift/subst, WHNF, defeq, QTT, and bidirectional checker ----

fn shift_from(expr: &Expr, cutoff: u32, amount: u32) -> Expr {
    if amount == 0 { return expr.clone(); }
    if expr.tag == 0 {
        return if expr.data >= cutoff { Expr::var(expr.data + amount) } else { expr.clone() };
    }
    if expr.children.is_empty() { return expr.clone(); }
    let binder = is_binder_tag(expr.tag);
    let children = expr.children.iter().enumerate()
        .map(|(i, c)| shift_from(c, if binder && i == 1 { cutoff + 1 } else { cutoff }, amount))
        .collect();
    Expr { tag: expr.tag, data: expr.data, name: expr.name.clone(), universe: expr.universe.clone(), children }
}

fn shift_up(expr: &Expr, amount: u32) -> Expr { shift_from(expr, 0, amount) }

fn subst_at(expr: &Expr, target: u32, repl: &Expr) -> Expr {
    if expr.tag == 0 {
        return if expr.data == target { repl.clone() }
        else if expr.data > target { Expr::var(expr.data - 1) }
        else { expr.clone() };
    }
    if expr.children.is_empty() { return expr.clone(); }
    let binder = is_binder_tag(expr.tag);
    let children = expr.children.iter().enumerate().map(|(i, c)| {
        if binder && i == 1 {
            subst_at(c, target + 1, &shift_up(repl, 1))
        } else {
            subst_at(c, target, repl)
        }
    }).collect();
    Expr { tag: expr.tag, data: expr.data, name: expr.name.clone(), universe: expr.universe.clone(), children }
}

fn instantiate(body: &Expr, repl: &Expr) -> Expr { subst_at(body, 0, repl) }

fn mentions_var(expr: &Expr, target: u32) -> bool {
    if expr.tag == 0 { return expr.data == target; }
    let binder = is_binder_tag(expr.tag);
    expr.children.iter().enumerate().any(|(i, c)| mentions_var(c, if binder && i == 1 { target + 1 } else { target }))
}

struct Checker {
    symbol_types: BTreeMap<String, Expr>,
    def_values: BTreeMap<String, Expr>,
    def_axioms: BTreeMap<String, Vec<String>>,
    axiom_names: BTreeSet<String>,
    axiom_ledger: BTreeSet<String>,
    allowed_axioms: BTreeSet<String>,
    enforce_pure: bool,
    context: Vec<Expr>,
    allow_prop_irrelevance: bool,
    remaining: usize,
}

impl Checker {
    fn step(&mut self) -> Result<(), &'static str> {
        if self.remaining == 0 { return Err("step-budget-exhausted"); }
        self.remaining -= 1;
        Ok(())
    }

    fn whnf(&mut self, expr: &Expr) -> Result<Expr, &'static str> {
        self.step()?;
        let c = &expr.children;
        match expr.tag {
            1 => if let Some(val) = self.def_values.get(&expr.name).cloned() { self.whnf(&val) } else { Ok(expr.clone()) },
            5 => {
                let head = self.whnf(&c[0])?;
                if head.tag == 4 { self.whnf(&instantiate(&head.children[1], &c[1])) }
                else { Ok(head.apply(c[1].clone())) }
            }
            8 | 9 => {
                let head = self.whnf(&c[0])?;
                if head.tag == 7 { self.whnf(&head.children[(expr.tag - 8) as usize]) }
                else { Ok(Expr::node(expr.tag, vec![head])) }
            }
            14 => if self.whnf(&c[2])?.tag == 13 { self.whnf(&c[1]) } else { Ok(expr.clone()) },
            18 => match self.whnf(&c[3])?.tag {
                16 => self.whnf(&c[1]),
                17 => self.whnf(&c[2]),
                _ => Ok(expr.clone()),
            },
            21 => {
                let head = self.whnf(&c[2])?;
                if head.tag == 20 {
                    let wt = self.whnf(&head.children[2])?;
                    if wt.tag == 19 {
                        let a = head.children[0].clone();
                        let f = head.children[1].clone();
                        let rec = Expr::node(21, vec![shift_up(&c[0], 1), shift_up(&c[1], 1), shift_up(&f, 1).apply(Expr::var(0))]);
                        let ih = Expr::node(4, vec![instantiate(&wt.children[1], &a), rec]);
                        return self.whnf(&c[1].clone().apply(a).apply(f).apply(ih));
                    }
                }
                Ok(expr.clone())
            }
            24 => if self.whnf(&c[2])?.tag == 23 { self.whnf(&c[1]) } else { Ok(expr.clone()) },
            27 => {
                let head = self.whnf(&c[2])?;
                if head.tag == 26 { self.whnf(&c[0].clone().apply(head.children[1].clone())) }
                else { Ok(expr.clone()) }
            }
            _ => Ok(expr.clone()),
        }
    }

    fn scale_many((_lo, hi): (usize, usize)) -> (usize, usize) {
        if hi == 0 { (0, 0) } else { (0, hi.saturating_mul(2).max(2)) }
    }

    fn count_usage(&mut self, expr: &Expr, target: u32, linear: bool) -> Result<(usize, usize), &'static str> {
        self.step()?;
        let c = &expr.children;
        let add = |(a, b): (usize, usize), (x, y): (usize, usize)| (a.saturating_add(x), b.saturating_add(y));
        match expr.tag {
            0 => Ok(if expr.data == target { (1, 1) } else { (0, 0) }),
            4 => {
                self.context.push(c[0].clone());
                let res = self.count_usage(&c[1], target + 1, linear);
                self.context.pop();
                let inner = res?;
                Ok(if inner.1 == 0 { inner } else { Self::scale_many(inner) })
            }
            5 => {
                let fu = self.count_usage(&c[0], target, linear)?;
                let au = self.count_usage(&c[1], target, linear)?;
                let ft = { let t = self.infer_type(&c[0])?; self.whnf(&t)? };
                if ft.tag == 3 && ft.data == 0 { Ok(fu) }
                else if ft.tag == 3 && ft.data == 1 { Ok(add(fu, au)) }
                else { Ok(add(fu, Self::scale_many(au))) }
            }
            7 | 20 => Ok(add(self.count_usage(&c[0], target, linear)?, self.count_usage(&c[1], target, linear)?)),
            8 | 9 => self.count_usage(&c[0], target, linear),
            11 | 26 => self.count_usage(&c[1], target, linear),
            14 => Ok(add(self.count_usage(&c[1], target, linear)?, self.count_usage(&c[2], target, linear)?)),
            18 => {
                let z = self.count_usage(&c[1], target, linear)?;
                let o = self.count_usage(&c[2], target, linear)?;
                let t = self.count_usage(&c[3], target, linear)?;
                Ok(add((z.0.min(o.0), z.1.max(o.1)), t))
            }
            21 => Ok(add(self.count_usage(&c[2], target, linear)?, Self::scale_many(self.count_usage(&c[1], target, linear)?))),
            24 => {
                let base = self.count_usage(&c[1], target, linear)?;
                if linear { Ok(add(base, self.count_usage(&c[2], target, linear)?)) } else { Ok(base) }
            }
            27 => Ok(add(self.count_usage(&c[0], target, linear)?, self.count_usage(&c[2], target, linear)?)),
            _ => Ok((0, 0)),
        }
    }

    fn equal_under(&mut self, domain: &Expr, left: &Expr, right: &Expr) -> Result<bool, &'static str> {
        self.context.push(domain.clone());
        let res = self.defeq(left, right);
        self.context.pop();
        res
    }

    fn defeq(&mut self, left: &Expr, right: &Expr) -> Result<bool, &'static str> {
        self.step()?;
        if left.tag == 1 && right.tag == 1 && left.name == right.name { return Ok(true); }
        let lh = self.whnf(left)?;
        let rh = self.whnf(right)?;
        if self.defeq_head(&lh, &rh)? { return Ok(true); }
        if self.allow_prop_irrelevance && !is_type_former(lh.tag) && !is_type_former(rh.tag) {
            if let Ok(lt) = self.infer_type(&lh) {
                if let Ok(ls) = self.infer_sort(&lt) {
                    if is_prop_level(&ls) {
                        if let Ok(rt) = self.infer_type(&rh) {
                            self.allow_prop_irrelevance = false;
                            let res = self.defeq(&lt, &rt);
                            self.allow_prop_irrelevance = true;
                            return res;
                        }
                    }
                }
            }
        }
        Ok(false)
    }

    fn eta_matches_lambda(&mut self, lam: &Expr, other: &Expr, lam_on_left: bool) -> Result<bool, &'static str> {
        let other_ty = match self.infer_type(other) {
            Ok(ty) => match self.whnf(&ty) {
                Ok(pi) => pi,
                Err("step-budget-exhausted") => return Err("step-budget-exhausted"),
                Err(_) => return Ok(false),
            },
            Err("step-budget-exhausted") => return Err("step-budget-exhausted"),
            Err(_) => return Ok(false),
        };
        if other_ty.tag != 3 || lam.data != other_ty.data {
            return Ok(false);
        }
        if !self.defeq(&lam.children[0], &other_ty.children[0])? {
            return Ok(false);
        }
        let applied = shift_up(other, 1).apply(Expr::var(0));
        if lam_on_left {
            self.equal_under(&lam.children[0], &lam.children[1], &applied)
        } else {
            self.equal_under(&lam.children[0], &applied, &lam.children[1])
        }
    }

    fn defeq_head(&mut self, left: &Expr, right: &Expr) -> Result<bool, &'static str> {
        if left.tag == 4 {
            return if right.tag == 4 {
                Ok(left.data == right.data
                    && self.defeq(&left.children[0], &right.children[0])?
                    && self.equal_under(&left.children[0], &left.children[1], &right.children[1])?)
            } else {
                self.eta_matches_lambda(left, right, true)
            };
        }
        if right.tag == 4 {
            return self.eta_matches_lambda(right, left, false);
        }
        if left.tag == 7 {
            return if right.tag == 7 {
                Ok(self.defeq(&left.children[0], &right.children[0])? && self.defeq(&left.children[1], &right.children[1])?)
            } else {
                Ok(self.defeq(&left.children[0], &Expr::node(8, vec![right.clone()]))?
                    && self.defeq(&left.children[1], &Expr::node(9, vec![right.clone()]))?)
            };
        }
        if right.tag == 7 {
            return Ok(self.defeq(&Expr::node(8, vec![left.clone()]), &right.children[0])?
                && self.defeq(&Expr::node(9, vec![left.clone()]), &right.children[1])?);
        }
        if left.tag != right.tag { return Ok(false); }
        match left.tag {
            0 => Ok(left.data == right.data),
            1 => Ok(left.name == right.name),
            2 => Ok(match (&left.universe, &right.universe) {
                (Some(a), Some(b)) => levels_equal(a, b),
                _ => false,
            }),
            3 | 6 | 19 => Ok((left.tag != 3 || left.data == right.data)
                && self.defeq(&left.children[0], &right.children[0])?
                && self.equal_under(&left.children[0], &left.children[1], &right.children[1])?),
            _ => {
                if left.children.len() != right.children.len() { return Ok(false); }
                let count = if left.tag == 20 { 2 } else { left.children.len() };
                for i in 0..count {
                    if !self.defeq(&left.children[i], &right.children[i])? { return Ok(false); }
                }
                Ok(true)
            }
        }
    }

    fn infer_sort(&mut self, expr: &Expr) -> Result<Level, &'static str> {
        let ty = self.infer_type(expr)?;
        let h = self.whnf(&ty)?;
        if h.tag == 2 { h.universe.ok_or("unexpected-form") } else { Err("unexpected-form") }
    }

    fn check_type(&mut self, expr: &Expr, expected: &Expr) -> Result<(), &'static str> {
        let actual = self.infer_type(expr)?;
        if self.defeq(&actual, expected)? { Ok(()) } else { Err("type-mismatch") }
    }

    fn check_motive(&mut self, motive: &Expr, domain: &Expr) -> Result<(), &'static str> {
        let mt = { let t = self.infer_type(motive)?; self.whnf(&t)? };
        if mt.tag != 3 || !self.defeq(&mt.children[0], domain)? { return Err("invalid-motive"); }
        self.context.push(domain.clone());
        let body = self.whnf(&mt.children[1]);
        self.context.pop();
        if body?.tag == 2 { Ok(()) } else { Err("invalid-motive") }
    }

    fn infer_type(&mut self, expr: &Expr) -> Result<Expr, &'static str> {
        self.step()?;
        if expected_arity(expr.tag) != Some(expr.children.len()) { return Err("invalid-expression-arity"); }
        let c = &expr.children;
        let lv1 = Level::Succ(Box::new(Level::Zero));
        match expr.tag {
            0 => {
                let idx = expr.data as usize;
                if idx >= self.context.len() { return Err("unbound-variable"); }
                Ok(shift_up(&self.context[self.context.len() - 1 - idx], expr.data + 1))
            }
            1 => self.symbol_types.get(&expr.name).cloned().ok_or("unknown-constant"),
            2 => Ok(Expr::sort(Level::Succ(Box::new(expr.universe.clone().ok_or("unexpected-form")?)))),
            3 | 6 | 19 => {
                if expr.tag == 3 && expr.data > 2 { return Err("invalid-quantity"); }
                let l1 = self.infer_sort(&c[0])?;
                self.context.push(c[0].clone());
                let l2 = self.infer_sort(&c[1]);
                self.context.pop();
                let l2 = l2?;
                let lv = match expr.tag {
                    3 => Level::IMax(Box::new(l1), Box::new(l2)),
                    6 => Level::Max(Box::new(l1), Box::new(l2)),
                    _ => Level::Max(Box::new(lv1), Box::new(Level::Max(Box::new(l1), Box::new(l2)))),
                };
                Ok(Expr::sort(lv))
            }
            4 => {
                if expr.data > 2 { return Err("invalid-quantity"); }
                let _ = self.infer_sort(&c[0])?;
                self.context.push(c[0].clone());
                let res = (|| {
                    let body_ty = self.infer_type(&c[1])?;
                    let body_lv = self.infer_sort(&body_ty)?;
                    if expr.data < 2 {
                        let used = self.count_usage(&c[1], 0, expr.data == 1)?;
                        if expr.data == 0 && !is_prop_level(&body_lv) && used.1 > 0 {
                            return Err("qtt-erased-variable-used");
                        }
                        if expr.data == 1 && !(used.0 == 1 && used.1 == 1) {
                            return Err("qtt-linear-violation");
                        }
                    }
                    Ok(Expr { tag: 3, data: expr.data, name: String::new(), universe: None, children: vec![c[0].clone(), body_ty] })
                })();
                self.context.pop();
                res
            }
            5 => {
                let ft = { let t = self.infer_type(&c[0])?; self.whnf(&t)? };
                if ft.tag != 3 { return Err("unexpected-form"); }
                self.check_type(&c[1], &ft.children[0])?;
                Ok(instantiate(&ft.children[1], &c[1]))
            }
            7 | 20 => {
                let _ = self.infer_sort(&c[2])?;
                let ann = self.whnf(&c[2])?;
                if ann.tag != if expr.tag == 7 { 6 } else { 19 } { return Err("unexpected-form"); }
                self.check_type(&c[0], &ann.children[0])?;
                let second_ty = instantiate(&ann.children[1], &c[0]);
                if expr.tag == 7 {
                    self.check_type(&c[1], &second_ty)?;
                } else {
                    self.check_type(&c[1], &second_ty.arrow(shift_up(&c[2], 1)))?;
                }
                Ok(c[2].clone())
            }
            8 | 9 => {
                let st = { let t = self.infer_type(&c[0])?; self.whnf(&t)? };
                if st.tag != 6 { return Err("unexpected-form"); }
                if expr.tag == 8 { Ok(st.children[0].clone()) }
                else { Ok(instantiate(&st.children[1], &Expr::node(8, vec![c[0].clone()]))) }
            }
            10 | 12 | 15 => Ok(Expr::sort(lv1)),
            11 => { let _ = self.infer_sort(&c[0])?; self.check_type(&c[1], &Expr::atom(10))?; Ok(c[0].clone()) }
            13 => Ok(Expr::atom(12)),
            14 => {
                self.check_type(&c[2], &Expr::atom(12))?;
                self.check_motive(&c[0], &Expr::atom(12))?;
                self.check_type(&c[1], &c[0].clone().apply(Expr::atom(13)))?;
                Ok(c[0].clone().apply(c[2].clone()))
            }
            16 | 17 => Ok(Expr::atom(15)),
            18 => {
                self.check_type(&c[3], &Expr::atom(15))?;
                self.check_motive(&c[0], &Expr::atom(15))?;
                self.check_type(&c[1], &c[0].clone().apply(Expr::atom(16)))?;
                self.check_type(&c[2], &c[0].clone().apply(Expr::atom(17)))?;
                Ok(c[0].clone().apply(c[3].clone()))
            }
            21 => {
                let wt = { let t = self.infer_type(&c[2])?; self.whnf(&t)? };
                if wt.tag != 19 { return Err("unexpected-form"); }
                self.check_motive(&c[0], &wt)?;
                let children_ty = wt.children[1].clone().arrow(shift_up(&wt, 2));
                let hyp_ty = shift_up(&wt.children[1], 1).arrow(shift_up(&c[0], 3).apply(Expr::var(1).apply(Expr::var(0))));
                let witness = Expr::node(20, vec![Expr::var(2), Expr::var(1), shift_up(&wt, 3)]);
                let step_ty = wt.children[0].clone().arrow(children_ty.arrow(hyp_ty.arrow(shift_up(&c[0], 3).apply(witness))));
                self.check_type(&c[1], &step_ty)?;
                Ok(c[0].clone().apply(c[2].clone()))
            }
            22 | 23 => {
                let _ = self.infer_sort(&c[0])?;
                self.check_type(&c[1], &c[0])?;
                if expr.tag == 22 {
                    self.check_type(&c[2], &c[0])?;
                    Ok(Expr::sort(Level::Zero))
                } else {
                    Ok(Expr::node(22, vec![c[0].clone(), c[1].clone(), c[1].clone()]))
                }
            }
            24 => {
                let pt = { let t = self.infer_type(&c[2])?; self.whnf(&t)? };
                if pt.tag != 22 { return Err("unexpected-form"); }
                let (el, lhs, rhs) = (&pt.children[0], &pt.children[1], &pt.children[2]);
                let mt = { let t = self.infer_type(&c[0])?; self.whnf(&t)? };
                if mt.tag != 3 || mt.data == 1 || !self.defeq(&mt.children[0], el)? {
                    return Err("invalid-identity-motive");
                }
                self.context.push(el.clone());
                let valid = (|| -> Result<bool, &'static str> {
                    let inner = self.whnf(&mt.children[1])?;
                    let exp_id = Expr::node(22, vec![shift_up(el, 1), shift_up(lhs, 1), Expr::var(0)]);
                    if inner.tag != 3 || inner.data == 1 || !self.defeq(&inner.children[0], &exp_id)? {
                        return Ok(false);
                    }
                    self.context.push(inner.children[0].clone());
                    let s = self.whnf(&inner.children[1]);
                    self.context.pop();
                    Ok(s?.tag == 2)
                })();
                self.context.pop();
                if !valid? { return Err("invalid-identity-motive"); }
                let base_ty = c[0].clone().apply(lhs.clone()).apply(Expr::node(23, vec![el.clone(), lhs.clone()]));
                self.check_type(&c[1], &base_ty)?;
                Ok(c[0].clone().apply(rhs.clone()).apply(c[2].clone()))
            }
            25 => {
                let cl = self.infer_sort(&c[0])?;
                let rel_ty = c[0].clone().arrow(shift_up(&c[0], 1).arrow(Expr::sort(Level::Zero)));
                self.check_type(&c[1], &rel_ty)?;
                Ok(Expr::sort(cl))
            }
            26 | 28 => {
                let _ = self.infer_sort(&c[0])?;
                let qt = self.whnf(&c[0])?;
                if qt.tag != 25 { return Err("unexpected-form"); }
                let carrier = &qt.children[0];
                self.check_type(&c[1], carrier)?;
                if expr.tag == 26 { return Ok(c[0].clone()); }
                self.check_type(&c[2], carrier)?;
                self.check_type(&c[3], &qt.children[1].clone().apply(c[1].clone()).apply(c[2].clone()))?;
                Ok(Expr::node(22, vec![
                    c[0].clone(),
                    Expr::node(26, vec![c[0].clone(), c[1].clone()]),
                    Expr::node(26, vec![c[0].clone(), c[2].clone()]),
                ]))
            }
            27 => {
                let qt = { let t = self.infer_type(&c[2])?; self.whnf(&t)? };
                if qt.tag != 25 { return Err("unexpected-form"); }
                let carrier = &qt.children[0];
                let ft = { let t = self.infer_type(&c[0])?; self.whnf(&t)? };
                if ft.tag != 3 || !self.defeq(&ft.children[0], carrier)? {
                    return Err("quotient-lift-domain-mismatch");
                }
                let mut cod = ft.children[1].clone();
                if mentions_var(&cod, 0) {
                    self.context.push(carrier.clone());
                    let r = self.whnf(&cod);
                    self.context.pop();
                    cod = r?;
                }
                if mentions_var(&cod, 0) { return Err("quotient-lift-dependent-codomain"); }
                let result_ty = instantiate(&cod, &Expr::atom(13));
                if is_prop_level(&self.infer_sort(carrier)?) && !is_prop_level(&self.infer_sort(&result_ty)?) {
                    return Err("prop-large-elimination-forbidden");
                }
                let rel_ty = shift_up(&qt.children[1], 2).apply(Expr::var(1)).apply(Expr::var(0));
                let eq_body = Expr::node(22, vec![
                    shift_up(&result_ty, 3),
                    shift_up(&c[0], 3).apply(Expr::var(2)),
                    shift_up(&c[0], 3).apply(Expr::var(1)),
                ]);
                let resp_ty = carrier.clone().arrow(shift_up(carrier, 1).arrow(rel_ty.arrow(eq_body)));
                self.check_type(&c[1], &resp_ty)?;
                Ok(result_ty)
            }
            _ => Err("invalid-expression-tag"),
        }
    }

    fn collect_axioms(&self, expr: &Expr, seen: &mut BTreeSet<String>) {
        match expr.tag {
            1 => {
                if self.axiom_names.contains(&expr.name) { seen.insert(expr.name.clone()); }
                if let Some(used) = self.def_axioms.get(&expr.name) {
                    for a in used { seen.insert(a.clone()); }
                }
            }
            28 => { seen.insert("quot-sound".to_string()); }
            _ => {}
        }
        for child in &expr.children { self.collect_axioms(child, seen); }
    }

    fn check_declaration(&mut self, decl: &Declaration) -> Result<(), &'static str> {
        if self.symbol_types.contains_key(&decl.name) { return Err("duplicate-declaration"); }
        if (decl.axiom_flags & 16) != 0 { return Err("open-claims-forbidden"); }
        self.context.clear();
        self.allow_prop_irrelevance = true;
        let _ = self.infer_sort(&decl.expected_type)?;
        let mut used = BTreeSet::new();
        self.collect_axioms(&decl.expected_type, &mut used);
        match &decl.value {
            None => {
                if decl.kind != 2 { return Err("missing-proof-body"); }
                used.insert(decl.name.clone());
            }
            Some(body) => {
                if decl.kind == 2 { return Err("axiom-with-body"); }
                self.check_type(body, &decl.expected_type)?;
                self.collect_axioms(body, &mut used);
            }
        }
        for ax in &used {
            if self.enforce_pure && !self.allowed_axioms.contains(ax) {
                return Err("axiom-not-allowed");
            }
            self.axiom_ledger.insert(ax.clone());
        }
        self.symbol_types.insert(decl.name.clone(), decl.expected_type.clone());
        if decl.kind == 2 {
            self.axiom_names.insert(decl.name.clone());
        } else if let Some(body) = &decl.value {
            self.def_values.insert(decl.name.clone(), body.clone());
            self.def_axioms.insert(decl.name.clone(), used.into_iter().collect());
        }
        Ok(())
    }
}

pub fn verify_module(module: &KernelModule, policy: &VerifyPolicy) -> TrustManifest {
    if policy.expected_lock_digest.is_empty() || module.lock_digest != policy.expected_lock_digest {
        return TrustManifest::fail("kernel-lock-digest-mismatch");
    }
    if !module.declared_open_claims.is_empty() {
        return TrustManifest::fail("open-claims-forbidden");
    }
    if !module.declared_oracles.is_empty() {
        return TrustManifest::fail("oracles-forbidden");
    }
    let mut actual_seals: BTreeMap<&str, &str> = BTreeMap::new();
    for seal in &module.import_seals {
        if let Some(previous) = actual_seals.insert(seal.module_path.as_str(), seal.digest.as_str()) {
            if previous != seal.digest.as_str() {
                return TrustManifest::fail("import-seal-mismatch");
            }
        }
    }
    for (module_path, expected) in &policy.expected_import_seals {
        match actual_seals.get(module_path.as_str()) {
            None => return TrustManifest::fail("missing-import-seal"),
            Some(actual) if *actual != expected.as_str() => {
                return TrustManifest::fail("import-seal-mismatch");
            }
            Some(_) => {}
        }
    }
    if let Err(code) = check_universe_acyclicity(&module.constraints) {
        return TrustManifest::fail(code);
    }
    let mut checker = Checker {
        symbol_types: BTreeMap::new(),
        def_values: BTreeMap::new(),
        def_axioms: BTreeMap::new(),
        axiom_names: BTreeSet::new(),
        axiom_ledger: BTreeSet::new(),
        allowed_axioms: policy.allowed_axioms.clone(),
        enforce_pure: policy.enforce_pure_constructive,
        context: Vec::new(),
        allow_prop_irrelevance: true,
        remaining: policy.step_limit,
    };
    let mut verified_count = 0usize;
    for decl in &module.declarations {
        if let Err(code) = checker.check_declaration(decl) {
            return TrustManifest::fail(code);
        }
        if decl.kind == 1 { verified_count += 1; }
    }
    for ax in &module.declared_axioms {
        if policy.enforce_pure_constructive && !policy.allowed_axioms.contains(ax) {
            return TrustManifest::fail("axiom-not-allowed");
        }
        checker.axiom_ledger.insert(ax.clone());
    }
    TrustManifest {
        ok: true,
        axioms: checker.axiom_ledger.into_iter().collect(),
        open_claims: Vec::new(),
        oracles: Vec::new(),
        import_seals: module.import_seals.clone(),
        verified_count,
        error_code: String::new(),
        error_message: String::new(),
    }
}

pub fn verify_tproof_min(raw: &[u8], policy: &VerifyPolicy) -> TrustManifest {
    match decode_tproof_min(raw) {
        Ok(module) => verify_module(&module, policy),
        Err(code) => TrustManifest::fail(code),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    struct EncoderInner {
        strings: Vec<String>,
        str_map: BTreeMap<String, u32>,
        levels: Vec<Vec<u8>>,
        constraints: Vec<Vec<u8>>,
        terms: Vec<Vec<u8>>,
        decls: Vec<Vec<u8>>,
        axioms: Vec<String>,
        open_claims: Vec<String>,
        oracles: Vec<String>,
        seals: Vec<(String, [u8; 32])>,
    }

    struct Encoder {
        lock_digest: [u8; 32],
        inner: RefCell<EncoderInner>,
    }

    impl Encoder {
        fn new(lock_digest: [u8; 32]) -> Self {
            Self {
                lock_digest,
                inner: RefCell::new(EncoderInner {
                    strings: Vec::new(),
                    str_map: BTreeMap::new(),
                    levels: Vec::new(),
                    constraints: Vec::new(),
                    terms: Vec::new(),
                    decls: Vec::new(),
                    axioms: Vec::new(),
                    open_claims: Vec::new(),
                    oracles: Vec::new(),
                    seals: Vec::new(),
                }),
            }
        }
        fn str_id(&self, s: &str) -> u32 {
            let mut m = self.inner.borrow_mut();
            if let Some(&id) = m.str_map.get(s) {
                return id;
            }
            let id = m.strings.len() as u32;
            m.strings.push(s.to_string());
            m.str_map.insert(s.to_string(), id);
            id
        }
        fn add_level(&self, raw: Vec<u8>) -> u32 {
            let mut m = self.inner.borrow_mut();
            let id = m.levels.len() as u32;
            m.levels.push(raw);
            id
        }
        fn lv_zero(&self) -> u32 { self.add_level(vec![0]) }
        fn lv_succ(&self, a: u32) -> u32 {
            let mut v = vec![1];
            v.extend_from_slice(&a.to_le_bytes());
            self.add_level(v)
        }
        fn lv_param(&self, s: &str) -> u32 {
            let id = self.str_id(s);
            let mut v = vec![4];
            v.extend_from_slice(&id.to_le_bytes());
            self.add_level(v)
        }
        fn add_offset(&self, from: &str, to: &str, w: i32) {
            let f = self.str_id(from);
            let t = self.str_id(to);
            let mut v = vec![0];
            v.extend_from_slice(&f.to_le_bytes());
            v.extend_from_slice(&t.to_le_bytes());
            v.extend_from_slice(&(w as u32).to_le_bytes());
            self.inner.borrow_mut().constraints.push(v);
        }
        fn add_imax(&self, l: u32, r: u32, t: u32) {
            let mut v = vec![1];
            v.extend_from_slice(&l.to_le_bytes());
            v.extend_from_slice(&r.to_le_bytes());
            v.extend_from_slice(&t.to_le_bytes());
            self.inner.borrow_mut().constraints.push(v);
        }
        fn add_term(&self, raw: Vec<u8>) -> u32 {
            let mut m = self.inner.borrow_mut();
            let id = m.terms.len() as u32;
            m.terms.push(raw);
            id
        }
        fn var(&self, idx: u32) -> u32 {
            let mut v = vec![0];
            v.extend_from_slice(&idx.to_le_bytes());
            self.add_term(v)
        }
        fn cnst(&self, s: &str) -> u32 {
            let id = self.str_id(s);
            let mut v = vec![1];
            v.extend_from_slice(&id.to_le_bytes());
            self.add_term(v)
        }
        fn sort(&self, lv: u32) -> u32 {
            let mut v = vec![2];
            v.extend_from_slice(&lv.to_le_bytes());
            self.add_term(v)
        }
        fn pi(&self, q: u8, d: u32, c: u32) -> u32 {
            let mut v = vec![3, q];
            v.extend_from_slice(&d.to_le_bytes());
            v.extend_from_slice(&c.to_le_bytes());
            self.add_term(v)
        }
        fn lam(&self, q: u8, d: u32, b: u32) -> u32 {
            let mut v = vec![4, q];
            v.extend_from_slice(&d.to_le_bytes());
            v.extend_from_slice(&b.to_le_bytes());
            self.add_term(v)
        }
        fn node(&self, tag: u8, kids: &[u32]) -> u32 {
            let mut v = vec![tag];
            for k in kids {
                v.extend_from_slice(&k.to_le_bytes());
            }
            self.add_term(v)
        }
        fn add_decl(&self, kind: u8, name: &str, ty: u32, val: Option<u32>, flags: u32) {
            let nid = self.str_id(name);
            let mut v = vec![kind];
            v.extend_from_slice(&nid.to_le_bytes());
            v.extend_from_slice(&0u32.to_le_bytes());
            v.extend_from_slice(&ty.to_le_bytes());
            match val {
                Some(b) => {
                    v.push(1);
                    v.extend_from_slice(&b.to_le_bytes());
                }
                None => v.push(0),
            }
            v.extend_from_slice(&flags.to_le_bytes());
            self.inner.borrow_mut().decls.push(v);
        }
        fn add_open_claim(&self, s: &str) {
            self.inner.borrow_mut().open_claims.push(s.to_string());
        }
        fn add_oracle(&self, s: &str) {
            self.inner.borrow_mut().oracles.push(s.to_string());
        }
        fn add_seal(&self, path: &str, digest: [u8; 32]) {
            self.inner.borrow_mut().seals.push((path.to_string(), digest));
        }
        fn finish(self) -> Vec<u8> {
            let (axioms, open_claims, oracles, seals) = {
                let m = self.inner.borrow();
                (m.axioms.clone(), m.open_claims.clone(), m.oracles.clone(), m.seals.clone())
            };
            let ax_ids: Vec<u32> = axioms.iter().map(|s| self.str_id(s)).collect();
            let oc_ids: Vec<u32> = open_claims.iter().map(|s| self.str_id(s)).collect();
            let or_ids: Vec<u32> = oracles.iter().map(|s| self.str_id(s)).collect();
            let seal_ids: Vec<(u32, [u8; 32])> = seals.iter().map(|(p, d)| (self.str_id(p), *d)).collect();
            let m = self.inner.borrow();
            let mut out = Vec::new();
            out.extend_from_slice(b"TPMN");
            out.extend_from_slice(&1u32.to_le_bytes());
            out.extend_from_slice(&self.lock_digest);
            out.extend_from_slice(&(m.strings.len() as u32).to_le_bytes());
            for s in &m.strings {
                out.extend_from_slice(&(s.len() as u32).to_le_bytes());
                out.extend_from_slice(s.as_bytes());
            }
            out.extend_from_slice(&(m.levels.len() as u32).to_le_bytes());
            for l in &m.levels {
                out.extend_from_slice(l);
            }
            out.extend_from_slice(&(m.constraints.len() as u32).to_le_bytes());
            for c in &m.constraints {
                out.extend_from_slice(c);
            }
            out.extend_from_slice(&(m.terms.len() as u32).to_le_bytes());
            for t in &m.terms {
                out.extend_from_slice(t);
            }
            out.extend_from_slice(&(m.decls.len() as u32).to_le_bytes());
            for d in &m.decls {
                out.extend_from_slice(d);
            }
            for list in [&ax_ids, &oc_ids, &or_ids] {
                out.extend_from_slice(&(list.len() as u32).to_le_bytes());
                for id in list {
                    out.extend_from_slice(&id.to_le_bytes());
                }
            }
            out.extend_from_slice(&(seal_ids.len() as u32).to_le_bytes());
            for (pid, dig) in seal_ids {
                out.extend_from_slice(&pid.to_le_bytes());
                out.extend_from_slice(&dig);
            }
            let digest = sha256(&out);
            out.extend_from_slice(&digest);
            out
        }
    }

    #[test]
    fn sha256_nist_vectors() {
        assert_eq!(to_hex(&sha256(b"")), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
        assert_eq!(to_hex(&sha256(b"abc")), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    }

    #[test]
    fn positive_linear_identity_and_w_nat() {
        let lock = [0x42u8; 32];
        let e = Encoder::new(lock);
        let l0 = e.lv_zero();
        let l1 = e.lv_succ(l0);
        let type0 = e.sort(l1);
        let v0 = e.var(0);
        // Linear identity: (A : Type 1) -> (1 x : A) -> A
        let lin_ty = e.pi(2, type0, e.pi(1, v0, e.var(1)));
        let lin_body = e.lam(2, type0, e.lam(1, v0, v0));
        e.add_decl(1, "linear-id", lin_ty, Some(lin_body), 0);

        // W-type Nat = W(Bit, bit-elim (\_ -> Type 1) Empty Unit b)
        let bit = e.node(15, &[]);
        let empty = e.node(10, &[]);
        let unit = e.node(12, &[]);
        let b0 = e.node(16, &[]);
        let b1 = e.node(17, &[]);
        let motive_ty = e.lam(2, bit, type0);
        let pos_body = e.node(18, &[motive_ty, empty, unit, v0]);
        let nat_def = e.node(19, &[bit, pos_body]);
        e.add_decl(0, "Nat", type0, Some(nat_def), 0);
        let nat_ref = e.cnst("Nat");
        let zero_children = e.lam(2, empty, e.node(11, &[nat_ref, v0]));
        let zero_def = e.node(20, &[b0, zero_children, nat_ref]);
        e.add_decl(0, "zero", nat_ref, Some(zero_def), 0);
        let succ_body = e.lam(2, nat_ref, e.node(20, &[b1, e.lam(2, unit, e.var(1)), nat_ref]));
        e.add_decl(0, "succ", e.pi(2, nat_ref, nat_ref), Some(succ_body), 0);
        let one = e.node(5, &[e.cnst("succ"), e.cnst("zero")]);
        let id_ty = e.node(22, &[nat_ref, one, one]);
        let id_pf = e.node(23, &[nat_ref, one]);
        e.add_decl(1, "one-eq-one", id_ty, Some(id_pf), 0);

        // Large elimination of Bit + J proving b0 != b1: (p : Id Bit b0 b1) -> Empty
        let disc_motive = e.lam(2, bit, e.node(18, &[motive_ty, unit, empty, e.var(0)]));
        let j_motive = e.lam(2, bit, e.lam(2, e.node(22, &[bit, b0, e.var(0)]), e.node(5, &[disc_motive, e.var(1)])));
        let neq_ty = e.pi(2, e.node(22, &[bit, b0, b1]), empty);
        let neq_pf = e.lam(2, e.node(22, &[bit, b0, b1]), e.node(24, &[j_motive, e.node(13, &[]), e.var(0)]));
        e.add_decl(1, "bit-zero-neq-one", neq_ty, Some(neq_pf), 0);

        let bytes = e.finish();
        let mut policy = VerifyPolicy::default();
        policy.expected_lock_digest = to_hex(&lock);
        let m = verify_tproof_min(&bytes, &policy);
        assert!(m.ok, "expected ok, got: {:?}", m);
        assert_eq!(m.verified_count, 3);
        assert!(m.axioms.is_empty());
    }

    fn default_lock_bytes() -> [u8; 32] {
        let raw = from_hex(FROZEN_KERNEL_LOCK_DIGEST).expect("valid compiled-in lock digest");
        let mut out = [0u8; 32];
        out.copy_from_slice(&raw);
        out
    }

    #[test]
    fn positive_quotient_sound_recorded_and_policy_enforced() {
        let e = Encoder::new(default_lock_bytes());
        let unit = e.node(12, &[]);
        let star = e.node(13, &[]);
        // Relation r x y = Id Unit x y
        let rel = e.lam(2, unit, e.lam(2, unit, e.node(22, &[unit, e.var(1), e.var(0)])));
        let q = e.node(25, &[unit, rel]);
        let mk = e.node(26, &[q, star]);
        let pf_ty = e.node(22, &[q, mk, mk]);
        let refl_star = e.node(23, &[unit, star]);
        let pf = e.node(28, &[q, star, star, refl_star]);
        e.add_decl(1, "q-eq", pf_ty, Some(pf), 2);
        let bytes = e.finish();

        // Refused under pure constructive policy
        let pure_res = verify_tproof_min(&bytes, &VerifyPolicy::default());
        assert!(!pure_res.ok);
        assert_eq!(pure_res.error_code, "axiom-not-allowed");

        // Accepted when quot-sound is explicitly allowed, and recorded in manifest
        let mut policy = VerifyPolicy::default();
        policy.allowed_axioms.insert("quot-sound".to_string());
        let ok_res = verify_tproof_min(&bytes, &policy);
        assert!(ok_res.ok, "got {:?}", ok_res);
        assert_eq!(ok_res.axioms, vec!["quot-sound".to_string()]);
    }

    #[test]
    fn negative_forged_false_rejected() {
        let e = Encoder::new(default_lock_bytes());
        let empty = e.node(10, &[]);
        let star = e.node(13, &[]);
        e.add_decl(1, "bad-false", empty, Some(star), 0);
        let m = verify_tproof_min(&e.finish(), &VerifyPolicy::default());
        assert!(!m.ok);
        assert_eq!(m.error_code, "type-mismatch");
    }

    #[test]
    fn negative_imax_cycle_rejected() {
        let e = Encoder::new(default_lock_bytes());
        let u = e.lv_param("u");
        let l0 = e.lv_zero();
        let l1 = e.lv_succ(l0);
        let u_plus_1 = e.lv_succ(u);
        // imax(u + 1, Type 1) <= u forces u + 1 <= u (positive cycle!)
        e.add_imax(u_plus_1, l1, u);
        let m = verify_tproof_min(&e.finish(), &VerifyPolicy::default());
        assert!(!m.ok);
        assert_eq!(m.error_code, "universe-cycle");
    }

    #[test]
    fn negative_universe_below_zero_rejected() {
        let e = Encoder::new(default_lock_bytes());
        e.add_offset("__zero__", "__zero__", 1);
        let m = verify_tproof_min(&e.finish(), &VerifyPolicy::default());
        assert!(!m.ok);
        assert_eq!(m.error_code, "universe-below-zero");
    }

    #[test]
    fn negative_prop_to_type_large_elim_rejected() {
        let e = Encoder::new(default_lock_bytes());
        let unit = e.node(12, &[]);
        let star = e.node(13, &[]);
        let bit = e.node(15, &[]);
        let b0 = e.node(16, &[]);
        let prop_carrier = e.node(22, &[unit, star, star]); // Id Unit star star : Prop
        let rel = e.lam(2, prop_carrier, e.lam(2, prop_carrier, e.node(22, &[prop_carrier, e.var(1), e.var(0)])));
        let q = e.node(25, &[prop_carrier, rel]);
        let f = e.lam(2, prop_carrier, b0);
        let resp = e.lam(2, prop_carrier, e.lam(2, prop_carrier, e.lam(2, e.node(22, &[prop_carrier, e.var(1), e.var(0)]), e.node(23, &[bit, b0]))));
        let target = e.node(26, &[q, e.node(23, &[unit, star])]);
        let lift = e.node(27, &[f, resp, target]);
        e.add_decl(1, "bad-large-elim", bit, Some(lift), 0);
        let m = verify_tproof_min(&e.finish(), &VerifyPolicy::default());
        assert!(!m.ok);
        assert_eq!(m.error_code, "prop-large-elimination-forbidden");
    }

    #[test]
    fn negative_qtt_linear_duplication_in_j_rejected() {
        let e = Encoder::new(default_lock_bytes());
        let unit = e.node(12, &[]);
        let star = e.node(13, &[]);
        let id_ss = e.node(22, &[unit, star, star]);
        // (1 p : Id Unit star star) -> Id Unit star star := \1 p. J (\y q. Id Unit star star) p p
        let motive = e.lam(2, unit, e.lam(2, e.node(22, &[unit, star, e.var(0)]), id_ss));
        let j_dup = e.node(24, &[motive, e.var(0), e.var(0)]);
        let bad_ty = e.pi(1, id_ss, id_ss);
        let bad_fn = e.lam(1, id_ss, j_dup);
        e.add_decl(1, "dup-linear-j", bad_ty, Some(bad_fn), 0);
        let m = verify_tproof_min(&e.finish(), &VerifyPolicy::default());
        assert!(!m.ok);
        assert_eq!(m.error_code, "qtt-linear-violation");
    }

    #[test]
    fn negative_qtt_linear_capture_in_many_rejected() {
        let e = Encoder::new(default_lock_bytes());
        let unit = e.node(12, &[]);
        let bad_ty = e.pi(1, unit, e.pi(2, unit, unit));
        let bad_fn = e.lam(1, unit, e.lam(2, unit, e.var(1)));
        e.add_decl(1, "capture-linear", bad_ty, Some(bad_fn), 0);
        let m = verify_tproof_min(&e.finish(), &VerifyPolicy::default());
        assert!(!m.ok);
        assert_eq!(m.error_code, "qtt-linear-violation");
    }

    #[test]
    fn negative_qtt_linear_capture_in_linear_param_lambda_rejected() {
        // Paired negative control for PS-1: capturing linear x inside inner lambda whose OWN
        // parameter y has multiplicity 1 (`\1 x. \1 y. Pair(x, y)`) MUST be rejected because the
        // returned closure itself can be dropped or called arbitrarily many times.
        let e = Encoder::new(default_lock_bytes());
        let unit = e.node(12, &[]);
        let sigma_uu = e.node(6, &[unit, unit]);
        let pair_xy = e.node(7, &[e.var(1), e.var(0), sigma_uu]);
        let bad_ty = e.pi(1, unit, e.pi(1, unit, sigma_uu));
        let bad_fn = e.lam(1, unit, e.lam(1, unit, pair_xy));
        e.add_decl(1, "capture-linear-in-linear-param", bad_ty, Some(bad_fn), 0);
        let m = verify_tproof_min(&e.finish(), &VerifyPolicy::default());
        assert!(!m.ok, "expected closure capture of linear var to fail, got {:?}", m);
        assert_eq!(m.error_code, "qtt-linear-violation");

        // Positive control: applying a non-capturing linear identity lambda to linear x still passes.
        let ok_enc = Encoder::new(default_lock_bytes());
        let ok_unit = ok_enc.node(12, &[]);
        let id_lam = ok_enc.lam(1, ok_unit, ok_enc.var(0));
        let app_body = ok_enc.node(5, &[id_lam, ok_enc.var(0)]);
        let ok_ty = ok_enc.pi(1, ok_unit, ok_unit);
        let ok_fn = ok_enc.lam(1, ok_unit, app_body);
        ok_enc.add_decl(1, "non-capturing-linear-apply", ok_ty, Some(ok_fn), 0);
        let ok_m = verify_tproof_min(&ok_enc.finish(), &VerifyPolicy::default());
        assert!(ok_m.ok, "expected non-capturing linear application to pass, got {:?}", ok_m);
    }

    #[test]
    fn negative_missing_and_mismatched_import_seals_rejected() {
        let seal_bytes = [0xab_u8; 32];
        let wrong_bytes = [0xcd_u8; 32];
        let seal_hex = to_hex(&seal_bytes);

        let mut policy = VerifyPolicy::default();
        policy.expected_import_seals.insert("@app/math".to_string(), seal_hex.clone());

        // 1. Supplying import_seals: [] MUST FAIL with missing-import-seal.
        let empty_enc = Encoder::new(default_lock_bytes());
        let m_missing = verify_tproof_min(&empty_enc.finish(), &policy);
        assert!(!m_missing.ok, "expected missing import seal to fail");
        assert_eq!(m_missing.error_code, "missing-import-seal");

        // 2. Supplying wrong digest MUST FAIL with import-seal-mismatch.
        let wrong_enc = Encoder::new(default_lock_bytes());
        wrong_enc.add_seal("@app/math", wrong_bytes);
        let m_wrong = verify_tproof_min(&wrong_enc.finish(), &policy);
        assert!(!m_wrong.ok, "expected wrong import seal to fail");
        assert_eq!(m_wrong.error_code, "import-seal-mismatch");

        // 3. Supplying exact expected digest PASSES.
        let ok_enc = Encoder::new(default_lock_bytes());
        ok_enc.add_seal("@app/math", seal_bytes);
        let m_ok = verify_tproof_min(&ok_enc.finish(), &policy);
        assert!(m_ok.ok, "expected matching import seal to pass, got {:?}", m_ok);
    }

    #[test]
    fn negative_tampered_trailer_and_lock_mismatch_and_cyclic_dag() {
        let lock = [0x11u8; 32];
        let e = Encoder::new(lock);
        let valid = e.finish();

        // 1. Tampered SHA-256 trailer
        let mut tampered = valid.clone();
        let last = tampered.len() - 1;
        tampered[last] ^= 0xff;
        let m1 = verify_tproof_min(&tampered, &VerifyPolicy::default());
        assert!(!m1.ok);
        assert_eq!(m1.error_code, "sha256-trailer-mismatch");

        // 2. Mismatched KERNEL.lock digest (including empty policy digest failing closed)
        let mut policy = VerifyPolicy::default();
        policy.expected_lock_digest = to_hex(&[0x22u8; 32]);
        let m2 = verify_tproof_min(&valid, &policy);
        assert!(!m2.ok);
        assert_eq!(m2.error_code, "kernel-lock-digest-mismatch");

        let mut empty_lock_policy = VerifyPolicy::default();
        empty_lock_policy.expected_lock_digest = String::new();
        let m2b = verify_tproof_min(&valid, &empty_lock_policy);
        assert!(!m2b.ok);
        assert_eq!(m2b.error_code, "kernel-lock-digest-mismatch");

        // 3. Cyclic expression DAG index (child == id == 0)
        let cyc = Encoder::new(default_lock_bytes());
        cyc.node(8, &[0]); // First(expr_id = 0) at id 0 -> child >= id
        let m3 = verify_tproof_min(&cyc.finish(), &VerifyPolicy::default());
        assert!(!m3.ok);
        assert_eq!(m3.error_code, "cyclic-dag-index");
    }

    #[test]
    fn negative_open_claims_and_oracles_fail_closed() {
        let e1 = Encoder::new(default_lock_bytes());
        e1.add_open_claim("unproved-lemma");
        let m1 = verify_tproof_min(&e1.finish(), &VerifyPolicy::default());
        assert!(!m1.ok);
        assert_eq!(m1.error_code, "open-claims-forbidden");

        let e2 = Encoder::new(default_lock_bytes());
        e2.add_oracle("smt-z3");
        let m2 = verify_tproof_min(&e2.finish(), &VerifyPolicy::default());
        assert!(!m2.ok);
        assert_eq!(m2.error_code, "oracles-forbidden");

        let e3 = Encoder::new(default_lock_bytes());
        let unit = e3.node(12, &[]);
        let star = e3.node(13, &[]);
        e3.add_decl(1, "open-flag-thm", unit, Some(star), 16);
        let m3 = verify_tproof_min(&e3.finish(), &VerifyPolicy::default());
        assert!(!m3.ok);
        assert_eq!(m3.error_code, "open-claims-forbidden");
    }

    #[test]
    fn negative_qtt_eta_multiplicity_mismatch_rejected() {
        // Paired negative control for PS-3: eta-conversion MUST enforce exact QTT multiplicity
        // equality between lambda and the inferred Pi type of the other term.
        // Here `m1 : Pi(1, Unit, Type 1)` is linear while `m2 = \2 x. m1 x` is unrestricted.
        // Both `UnitElim(m1, base, u)` and `UnitElim(m2, base, u)` have type `m1 u`, so
        // `Id (m1 u) e1 e2` is well-typed, and `Refl` attempts to equate `m1` with `\2 x. m1 x`
        // via eta-conversion in both argument orders.
        let build_eta_check = |lam_qty: u8, lam_on_left: bool| {
            let e = Encoder::new(default_lock_bytes());
            let unit = e.node(12, &[]);
            let star = e.node(13, &[]);
            let type1 = e.sort(e.lv_succ(e.lv_zero()));
            let pi_lin = e.pi(1, unit, type1);
            // Context inside outer lambdas:
            // v2 = u : Unit
            // v1 = m1 : Pi(1, Unit, Type 1)
            // v0 = base : m1 star
            let m1_star = e.node(5, &[e.var(0), star]);
            let m1_u = e.node(5, &[e.var(1), e.var(2)]);
            // Inside `lam(lam_qty, Unit, body)`, v2 is m1 and v0 is x : Unit.
            let lam_m = e.lam(lam_qty, unit, e.node(5, &[e.var(2), e.var(0)]));
            let elim_m1 = e.node(14, &[e.var(1), e.var(0), e.var(2)]);
            let elim_lam = e.node(14, &[lam_m, e.var(0), e.var(2)]);
            let (lhs, rhs) = if lam_on_left { (elim_lam, elim_m1) } else { (elim_m1, elim_lam) };
            let id_ty = e.node(22, &[m1_u, lhs, rhs]);
            let refl = e.node(23, &[m1_u, lhs]);
            let thm_ty = e.pi(2, unit, e.pi(2, pi_lin, e.pi(2, m1_star, id_ty)));
            let thm_body = e.lam(2, unit, e.lam(2, pi_lin, e.lam(2, m1_star, refl)));
            e.add_decl(1, "eta-multiplicity-check", thm_ty, Some(thm_body), 0);
            verify_tproof_min(&e.finish(), &VerifyPolicy::default())
        };

        // 1. Negative control (lambda on right): linear m1 vs unrestricted \2 x. m1 x MUST FAIL.
        let neg_right = build_eta_check(2, false);
        assert!(
            !neg_right.ok,
            "expected linear-vs-unrestricted eta conversion (lambda on right) to fail, got {:?}",
            neg_right
        );
        assert_eq!(neg_right.error_code, "type-mismatch");

        // 2. Negative control (lambda on left): unrestricted \2 x. m1 x vs linear m1 MUST FAIL.
        let neg_left = build_eta_check(2, true);
        assert!(
            !neg_left.ok,
            "expected unrestricted-vs-linear eta conversion (lambda on left) to fail, got {:?}",
            neg_left
        );
        assert_eq!(neg_left.error_code, "type-mismatch");

        // 3. Negative control (erased vs linear): linear m1 vs erased \0 x. m1 x MUST FAIL.
        let neg_erased = build_eta_check(0, false);
        assert!(
            !neg_erased.ok,
            "expected linear-vs-erased eta conversion to fail, got {:?}",
            neg_erased
        );

        // 4. Positive control: matching linear multiplicity `lam(1, Unit, m1 v0)` PASSES in both orders.
        let pos_right = build_eta_check(1, false);
        assert!(
            pos_right.ok,
            "expected matching linear eta conversion (lambda on right) to pass, got {:?}",
            pos_right
        );
        let pos_left = build_eta_check(1, true);
        assert!(
            pos_left.ok,
            "expected matching linear eta conversion (lambda on left) to pass, got {:?}",
            pos_left
        );
    }
}
