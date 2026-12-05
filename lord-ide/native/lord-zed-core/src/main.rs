// LORD IDE — Native Rust Speed Engine (Zed-inspired Rope, Diff & Fast Search)
// Zero-dependency Rust binary compiled via cargo for sub-millisecond file search,
// line-level diffing, and chunked rope slicing.

use std::env;
use std::fs;
use std::io::{self, Read};
use std::path::Path;

const IGNORED_DIRS: &[&str] = &[
    "node_modules",
    ".next",
    ".git",
    ".turbo",
    "dist",
    "target",
    "extracted",
    "graphify-out",
    "obsidian-vault",
    "ZCode-main-extracted",
];

fn json_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    out.push('"');
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => {
                out.push_str(&format!("\\u{:04x}", c as u32));
            }
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

fn is_binary_ext(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    [
        ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".zip", ".tar", ".gz", ".exe", ".dll",
        ".so", ".dylib", ".woff", ".woff2", ".ttf", ".pdf", ".lock",
    ]
    .iter()
    .any(|ext| lower.ends_with(ext))
}

struct SearchHit {
    file: String,
    line: usize,
    text: String,
}

fn search_dir(root: &Path, dir: &Path, query_lower: &str, hits: &mut Vec<SearchHit>, limit: usize) {
    if hits.len() >= limit {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if hits.len() >= limit {
            break;
        }
        let name = entry.file_name();
        let name_str = name.to_string_lossy();
        let path = entry.path();
        if path.is_dir() {
            if IGNORED_DIRS.contains(&name_str.as_ref()) {
                continue;
            }
            search_dir(root, &path, query_lower, hits, limit);
        } else {
            if is_binary_ext(&name_str) {
                continue;
            }
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            if meta.len() > 500_000 {
                continue;
            }
            let Ok(content) = fs::read_to_string(&path) else {
                continue;
            };
            let rel = path
                .strip_prefix(root)
                .unwrap_or(&path)
                .to_string_lossy()
                .replace('\\', "/");
            for (idx, line) in content.lines().enumerate() {
                if line.to_ascii_lowercase().contains(query_lower) {
                    let snippet: String = line.trim().chars().take(140).collect();
                    hits.push(SearchHit {
                        file: rel.clone(),
                        line: idx + 1,
                        text: snippet,
                    });
                    if hits.len() >= limit {
                        break;
                    }
                }
            }
        }
    }
}

fn cmd_search(root_str: &str, query: &str, limit: usize) {
    let root = Path::new(root_str);
    let mut hits = Vec::new();
    if !query.is_empty() {
        search_dir(root, root, &query.to_ascii_lowercase(), &mut hits, limit);
    }
    let mut json = String::from("{\"ok\":true,\"engine\":\"rust-zed-core\",\"matches\":[");
    for (i, h) in hits.iter().enumerate() {
        if i > 0 {
            json.push(',');
        }
        json.push_str(&format!(
            "{{\"file\":{},\"line\":{},\"text\":{}}}",
            json_escape(&h.file),
            h.line,
            json_escape(&h.text)
        ));
    }
    json.push_str("]}");
    println!("{json}");
}

fn cmd_rope_stats(file_path: &str, start_line: usize, end_line: usize) {
    let Ok(content) = fs::read_to_string(file_path) else {
        println!("{{\"ok\":false,\"error\":\"Failed to read file\"}}");
        return;
    };
    let lines: Vec<&str> = content.lines().collect();
    let total_lines = lines.len();
    let total_bytes = content.len();
    let s = start_line.min(total_lines);
    let e = end_line.min(total_lines).max(s);
    let mut slice_json = String::from("[");
    for (i, line) in lines[s..e].iter().enumerate() {
        if i > 0 {
            slice_json.push(',');
        }
        slice_json.push_str(&json_escape(line));
    }
    slice_json.push(']');
    println!(
        "{{\"ok\":true,\"engine\":\"rust-zed-core\",\"totalLines\":{},\"totalBytes\":{},\"lines\":{}}}",
        total_lines, total_bytes, slice_json
    );
}

fn cmd_diff_stdin() {
    let mut buf = String::new();
    if io::stdin().read_to_string(&mut buf).is_err() {
        println!("{{\"ok\":false,\"error\":\"Failed to read stdin\"}}");
        return;
    }
    let Some((old_text, new_text)) = buf.split_once("\n---LORD_DIFF_SEP---\n") else {
        println!("{{\"ok\":false,\"error\":\"Missing diff separator\"}}");
        return;
    };
    let old_lines: Vec<&str> = old_text.lines().collect();
    let new_lines: Vec<&str> = new_text.lines().collect();
    let n = old_lines.len();
    let m = new_lines.len();
    // Simple DP LCS for fast native diffing on typical source files
    let mut dp = vec![vec![0u32; m + 1]; n + 1];
    for i in (0..n).rev() {
        for j in (0..m).rev() {
            dp[i][j] = if old_lines[i] == new_lines[j] {
                dp[i + 1][j + 1] + 1
            } else {
                dp[i + 1][j].max(dp[i][j + 1])
            };
        }
    }
    let mut ops = Vec::new();
    let (mut i, mut j) = (0, 0);
    while i < n && j < m {
        if old_lines[i] == new_lines[j] {
            ops.push(format!("{{\"type\":\"equal\",\"line\":{}}}", json_escape(old_lines[i])));
            i += 1;
            j += 1;
        } else if dp[i + 1][j] >= dp[i][j + 1] {
            ops.push(format!("{{\"type\":\"remove\",\"line\":{}}}", json_escape(old_lines[i])));
            i += 1;
        } else {
            ops.push(format!("{{\"type\":\"add\",\"line\":{}}}", json_escape(new_lines[j])));
            j += 1;
        }
    }
    while i < n {
        ops.push(format!("{{\"type\":\"remove\",\"line\":{}}}", json_escape(old_lines[i])));
        i += 1;
    }
    while j < m {
        ops.push(format!("{{\"type\":\"add\",\"line\":{}}}", json_escape(new_lines[j])));
        j += 1;
    }
    println!(
        "{{\"ok\":true,\"engine\":\"rust-zed-core\",\"hunks\":[{}]}}",
        ops.join(",")
    );
}

fn main() {
    let args: Vec<String> = env::args().collect();
    match args.get(1).map(String::as_str) {
        Some("version") => {
            println!("{{\"ok\":true,\"name\":\"lord-zed-core\",\"version\":\"0.1.0\"}}");
        }
        Some("search") => {
            let root = args.get(2).map(String::as_str).unwrap_or(".");
            let query = args.get(3).map(String::as_str).unwrap_or("");
            let limit = args.get(4).and_then(|s| s.parse::<usize>().ok()).unwrap_or(80);
            cmd_search(root, query, limit);
        }
        Some("rope") => {
            let file = args.get(2).map(String::as_str).unwrap_or("");
            let start = args.get(3).and_then(|s| s.parse::<usize>().ok()).unwrap_or(0);
            let end = args.get(4).and_then(|s| s.parse::<usize>().ok()).unwrap_or(200);
            cmd_rope_stats(file, start, end);
        }
        Some("diff") => {
            cmd_diff_stdin();
        }
        _ => {
            eprintln!("Usage: lord-zed-core <version|search|rope|diff>");
            std::process::exit(1);
        }
    }
}
