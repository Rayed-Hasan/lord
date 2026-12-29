use lord_editor_core::{Edit, EditorBuffer};
use std::hint::black_box;
use std::time::{Duration, Instant};

fn median_milliseconds(samples: &mut [Duration]) -> f64 {
    samples.sort_unstable();
    samples[samples.len() / 2].as_secs_f64() * 1_000.0
}

fn main() -> Result<(), String> {
    let line = "let value = 1234567890;\n";
    let source = line.repeat(1_000_000);
    let buffer_bytes = source.len();
    let mut open_samples = Vec::new();
    let mut buffer = None;
    for _ in 0..5 {
        let started = Instant::now();
        buffer = Some(EditorBuffer::from_bytes(source.as_bytes())?);
        open_samples.push(started.elapsed());
    }
    let mut buffer = buffer.ok_or_else(|| "open benchmark did not run".to_owned())?;

    let midpoint = buffer_bytes / 2 / line.len() * line.len();
    let mut edit_samples = Vec::new();
    let mut undo_samples = Vec::new();
    for _ in 0..20 {
        let started = Instant::now();
        buffer.apply_transaction(&[Edit {
            range: midpoint..midpoint,
            text: "x".into(),
        }])?;
        edit_samples.push(started.elapsed());

        let started = Instant::now();
        buffer.undo()?;
        undo_samples.push(started.elapsed());
    }

    let mut viewport_samples = Vec::new();
    for _ in 0..100 {
        let started = Instant::now();
        let viewport = buffer.line_window(500_000, 40);
        black_box(viewport);
        viewport_samples.push(started.elapsed());
    }

    let mut save_samples = Vec::new();
    for _ in 0..5 {
        let started = Instant::now();
        let saved = buffer.to_bytes()?;
        black_box(saved.len());
        save_samples.push(started.elapsed());
    }

    println!("fixture: {buffer_bytes} bytes, 1,000,001 lines; optimized build");
    println!(
        "open:       {:.2} ms median (5 runs)",
        median_milliseconds(&mut open_samples)
    );
    println!(
        "edit:       {:.3} ms median (20 runs)",
        median_milliseconds(&mut edit_samples)
    );
    println!(
        "viewport:   {:.3} ms median (100 runs, 40 lines)",
        median_milliseconds(&mut viewport_samples)
    );
    println!(
        "undo:       {:.3} ms median (20 runs)",
        median_milliseconds(&mut undo_samples)
    );
    println!(
        "save:       {:.2} ms median (5 runs)",
        median_milliseconds(&mut save_samples)
    );
    Ok(())
}
