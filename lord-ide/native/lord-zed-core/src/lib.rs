pub mod native_services;

use ropey::Rope;
use std::ops::Range;
use unicode_segmentation::UnicodeSegmentation;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TextEncoding {
    Utf8,
    Utf8Bom,
    Utf16Le,
    Utf16Be,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LineEnding {
    Lf,
    CrLf,
    Cr,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Selection {
    pub anchor: usize,
    pub head: usize,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Edit {
    pub range: Range<usize>,
    pub text: String,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct BufferLine {
    pub line_number: usize,
    pub text: String,
}

#[derive(Clone)]
struct StoredEdit {
    range: Range<usize>,
    text: String,
    line_endings: Vec<LineEnding>,
}

struct Transaction {
    forward: Vec<StoredEdit>,
    inverse: Vec<StoredEdit>,
}

pub struct EditorBuffer {
    text: Rope,
    encoding: TextEncoding,
    line_endings: Rope,
    preferred_line_ending: LineEnding,
    selections: Vec<Selection>,
    history: Vec<Transaction>,
    history_cursor: usize,
    saved_cursor: usize,
}

impl EditorBuffer {
    pub fn new(text: &str) -> Self {
        let (normalized, line_endings) = normalize_line_endings(text);
        let preferred_line_ending = preferred_line_ending(&line_endings);
        Self {
            text: Rope::from_str(&normalized),
            encoding: TextEncoding::Utf8,
            line_endings: Rope::from_str(&encode_line_endings(&line_endings)),
            preferred_line_ending,
            selections: vec![Selection { anchor: 0, head: 0 }],
            history: Vec::new(),
            history_cursor: 0,
            saved_cursor: 0,
        }
    }

    pub fn from_bytes(bytes: &[u8]) -> Result<Self, String> {
        let (encoding, text) = decode(bytes)?;
        let mut buffer = Self::new(&text);
        buffer.encoding = encoding;
        buffer.saved_cursor = 0;
        Ok(buffer)
    }

    pub fn encoding(&self) -> TextEncoding {
        self.encoding
    }

    pub fn len_bytes(&self) -> usize {
        self.text.len_bytes()
    }

    pub fn line_count(&self) -> usize {
        self.text.len_lines()
    }

    pub fn line_for_byte_offset(&self, byte_offset: usize) -> Result<usize, String> {
        self.validate_byte_offset(byte_offset)?;
        Ok(self.text.byte_to_line(byte_offset))
    }

    pub fn byte_offset_for_line(&self, line: usize) -> Result<usize, String> {
        if line >= self.text.len_lines() {
            return Err(format!("line {line} exceeds line count"));
        }
        Ok(self.text.line_to_byte(line))
    }

    pub fn is_dirty(&self) -> bool {
        self.history_cursor != self.saved_cursor
    }

    pub fn selections(&self) -> &[Selection] {
        &self.selections
    }

    pub fn set_selections(&mut self, selections: Vec<Selection>) -> Result<(), String> {
        if selections.is_empty() {
            return Err("at least one selection is required".into());
        }
        for selection in &selections {
            self.validate_byte_offset(selection.anchor)?;
            self.validate_byte_offset(selection.head)?;
        }
        self.selections = selections;
        Ok(())
    }

    pub fn set_cursor(&mut self, byte_offset: usize) -> Result<(), String> {
        self.set_selections(vec![Selection {
            anchor: byte_offset,
            head: byte_offset,
        }])
    }

    pub fn move_cursor_left(&mut self) -> Result<(), String> {
        let head = self.selections[0].head;
        let next = self.adjacent_grapheme_boundary(head, false)?;
        self.set_cursor(next)
    }

    pub fn move_cursor_right(&mut self) -> Result<(), String> {
        let head = self.selections[0].head;
        let next = self.adjacent_grapheme_boundary(head, true)?;
        self.set_cursor(next)
    }

    pub fn apply_transaction(&mut self, edits: &[Edit]) -> Result<(), String> {
        if edits.is_empty() {
            return Ok(());
        }

        let mut working_text = self.text.clone();
        let mut working_endings = self.line_endings.clone();
        let mut working_selections = self.selections.clone();
        let mut forward = Vec::with_capacity(edits.len());
        let mut inverse = Vec::with_capacity(edits.len());

        for edit in edits {
            let (normalized, mut inserted_endings) = normalize_line_endings(&edit.text);
            for ending in &mut inserted_endings {
                if *ending == LineEnding::Lf {
                    *ending = self.preferred_line_ending;
                }
            }
            let removed = get_byte_slice(&working_text, edit.range.clone())?;
            let line_index = working_text.byte_to_line(edit.range.start);
            let removed_breaks = removed.bytes().filter(|byte| *byte == b'\n').count();
            if line_index + removed_breaks > working_endings.len_chars() {
                return Err("line-ending metadata is inconsistent with buffer text".into());
            }
            let removed_endings = working_endings
                .slice(line_index..line_index + removed_breaks)
                .chars()
                .map(decode_line_ending)
                .collect::<Result<Vec<_>, _>>()?;

            let stored = StoredEdit {
                range: edit.range.clone(),
                text: normalized.clone(),
                line_endings: inserted_endings.clone(),
            };
            apply_stored_edit(
                &mut working_text,
                &mut working_endings,
                &mut working_selections,
                &stored,
            )?;

            inverse.push(StoredEdit {
                range: edit.range.start..edit.range.start + normalized.len(),
                text: removed,
                line_endings: removed_endings,
            });
            forward.push(stored);
        }
        inverse.reverse();

        if self.history_cursor < self.history.len() {
            self.history.truncate(self.history_cursor);
            if self.saved_cursor > self.history_cursor {
                self.saved_cursor = usize::MAX;
            }
        }
        self.text = working_text;
        self.line_endings = working_endings;
        self.selections = working_selections;
        self.history.push(Transaction { forward, inverse });
        self.history_cursor += 1;
        Ok(())
    }

    pub fn undo(&mut self) -> Result<bool, String> {
        if self.history_cursor == 0 {
            return Ok(false);
        }
        let edits = self.history[self.history_cursor - 1].inverse.clone();
        self.apply_stored_edits(&edits)?;
        self.history_cursor -= 1;
        Ok(true)
    }

    pub fn redo(&mut self) -> Result<bool, String> {
        if self.history_cursor == self.history.len() {
            return Ok(false);
        }
        let edits = self.history[self.history_cursor].forward.clone();
        self.apply_stored_edits(&edits)?;
        self.history_cursor += 1;
        Ok(true)
    }

    pub fn mark_saved(&mut self) {
        self.saved_cursor = self.history_cursor;
    }

    pub fn line_window(&self, start_line: usize, line_count: usize) -> Vec<BufferLine> {
        let end = start_line
            .saturating_add(line_count)
            .min(self.text.len_lines());
        if start_line >= end {
            return Vec::new();
        }
        (start_line..end)
            .map(|line_number| {
                let mut text = self.text.line(line_number).to_string();
                if text.ends_with('\n') {
                    text.pop();
                }
                BufferLine { line_number, text }
            })
            .collect()
    }

    pub fn text(&self) -> String {
        self.text.to_string()
    }

    pub fn to_bytes(&self) -> Result<Vec<u8>, String> {
        let mut text = String::with_capacity(self.text.len_bytes());
        let mut endings = self.line_endings.chars();
        for chunk in self.text.chunks() {
            for character in chunk.chars() {
                if character == '\n' {
                    match decode_line_ending(endings.next().ok_or_else(|| {
                        "line-ending metadata is inconsistent with buffer text".to_owned()
                    })?)? {
                        LineEnding::Lf => text.push('\n'),
                        LineEnding::CrLf => text.push_str("\r\n"),
                        LineEnding::Cr => text.push('\r'),
                    }
                } else {
                    text.push(character);
                }
            }
        }
        if endings.next().is_some() {
            return Err("line-ending metadata is inconsistent with buffer text".into());
        }
        Ok(encode(&text, self.encoding))
    }

    fn apply_stored_edits(&mut self, edits: &[StoredEdit]) -> Result<(), String> {
        for edit in edits {
            apply_stored_edit(
                &mut self.text,
                &mut self.line_endings,
                &mut self.selections,
                edit,
            )?;
        }
        Ok(())
    }

    fn validate_byte_offset(&self, offset: usize) -> Result<usize, String> {
        if offset > self.text.len_bytes() {
            return Err(format!("byte offset {offset} exceeds buffer length"));
        }
        let character = self.text.byte_to_char(offset);
        if self.text.char_to_byte(character) != offset {
            return Err(format!(
                "byte offset {offset} is not a UTF-8 character boundary"
            ));
        }
        Ok(character)
    }

    fn adjacent_grapheme_boundary(&self, offset: usize, forward: bool) -> Result<usize, String> {
        let _ = self.validate_byte_offset(offset)?;
        let line_number = self.text.byte_to_line(offset);
        let line_start = self.text.line_to_byte(line_number);
        let line = self.text.line(line_number).to_string();
        let boundary = if forward {
            line.grapheme_indices(true)
                .map(|(index, grapheme)| index + grapheme.len())
                .find(|end| line_start + end > offset)
                .unwrap_or(line.len())
        } else {
            line.grapheme_indices(true)
                .map(|(start, _)| start)
                .take_while(|start| line_start + start < offset)
                .last()
                .unwrap_or(0)
        };
        Ok(line_start + boundary)
    }
}

fn apply_stored_edit(
    text: &mut Rope,
    line_endings: &mut Rope,
    selections: &mut [Selection],
    edit: &StoredEdit,
) -> Result<(), String> {
    let start = validate_rope_range(text, edit.range.clone())?;
    let end = text.byte_to_char(edit.range.end);
    if edit.text.bytes().filter(|byte| *byte == b'\n').count() != edit.line_endings.len() {
        return Err("inserted text and line-ending metadata have different line counts".into());
    }
    let removed = text.byte_slice(edit.range.clone()).to_string();
    let line_index = text.byte_to_line(edit.range.start);
    let removed_breaks = removed.bytes().filter(|byte| *byte == b'\n').count();
    let delta = edit.text.len() as isize - (edit.range.end - edit.range.start) as isize;
    for selection in selections {
        selection.anchor = transform_offset(selection.anchor, &edit.range, edit.text.len(), delta);
        selection.head = transform_offset(selection.head, &edit.range, edit.text.len(), delta);
    }

    text.remove(start..end);
    text.insert(start, &edit.text);
    line_endings.remove(line_index..line_index + removed_breaks);
    line_endings.insert(line_index, &encode_line_endings(&edit.line_endings));
    Ok(())
}

fn transform_offset(
    offset: usize,
    range: &Range<usize>,
    inserted_len: usize,
    delta: isize,
) -> usize {
    if offset < range.start {
        offset
    } else if offset >= range.end {
        offset.saturating_add_signed(delta)
    } else {
        range.start + inserted_len
    }
}

fn validate_rope_range(text: &Rope, range: Range<usize>) -> Result<usize, String> {
    if range.start > range.end {
        return Err("edit range start must not exceed its end".into());
    }
    if range.end > text.len_bytes() {
        return Err("edit range exceeds buffer length".into());
    }
    let start = text.byte_to_char(range.start);
    let end = text.byte_to_char(range.end);
    if text.char_to_byte(start) != range.start || text.char_to_byte(end) != range.end {
        return Err("edit range must align to UTF-8 character boundaries".into());
    }
    Ok(start)
}

fn get_byte_slice(text: &Rope, range: Range<usize>) -> Result<String, String> {
    let _ = validate_rope_range(text, range.clone())?;
    Ok(text.byte_slice(range).to_string())
}

fn normalize_line_endings(text: &str) -> (String, Vec<LineEnding>) {
    let mut normalized = String::with_capacity(text.len());
    let mut endings = Vec::new();
    let mut characters = text.chars().peekable();
    while let Some(character) = characters.next() {
        match character {
            '\r' if characters.peek() == Some(&'\n') => {
                characters.next();
                normalized.push('\n');
                endings.push(LineEnding::CrLf);
            }
            '\r' => {
                normalized.push('\n');
                endings.push(LineEnding::Cr);
            }
            '\n' => {
                normalized.push('\n');
                endings.push(LineEnding::Lf);
            }
            other => normalized.push(other),
        }
    }
    (normalized, endings)
}

fn preferred_line_ending(endings: &[LineEnding]) -> LineEnding {
    let mut counts = [0usize; 3];
    for ending in endings {
        counts[match ending {
            LineEnding::Lf => 0,
            LineEnding::CrLf => 1,
            LineEnding::Cr => 2,
        }] += 1;
    }
    match counts
        .iter()
        .enumerate()
        .max_by_key(|(_, count)| *count)
        .map(|(index, _)| index)
    {
        Some(1) => LineEnding::CrLf,
        Some(2) => LineEnding::Cr,
        _ => LineEnding::Lf,
    }
}

fn encode_line_endings(endings: &[LineEnding]) -> String {
    endings
        .iter()
        .map(|ending| match ending {
            LineEnding::Lf => '0',
            LineEnding::CrLf => '1',
            LineEnding::Cr => '2',
        })
        .collect()
}

fn decode_line_ending(character: char) -> Result<LineEnding, String> {
    match character {
        '0' => Ok(LineEnding::Lf),
        '1' => Ok(LineEnding::CrLf),
        '2' => Ok(LineEnding::Cr),
        _ => Err("invalid line-ending metadata in buffer".into()),
    }
}

fn decode(bytes: &[u8]) -> Result<(TextEncoding, String), String> {
    if let Some(content) = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]) {
        return String::from_utf8(content.to_vec())
            .map(|text| (TextEncoding::Utf8Bom, text))
            .map_err(|error| format!("file is not valid UTF-8: {error}"));
    }
    if let Some(content) = bytes.strip_prefix(&[0xFF, 0xFE]) {
        return decode_utf16(content, true).map(|text| (TextEncoding::Utf16Le, text));
    }
    if let Some(content) = bytes.strip_prefix(&[0xFE, 0xFF]) {
        return decode_utf16(content, false).map(|text| (TextEncoding::Utf16Be, text));
    }
    String::from_utf8(bytes.to_vec())
        .map(|text| (TextEncoding::Utf8, text))
        .map_err(|error| format!("file is not valid UTF-8: {error}"))
}

fn decode_utf16(bytes: &[u8], little_endian: bool) -> Result<String, String> {
    let mut code_units = bytes.chunks_exact(2);
    if !code_units.remainder().is_empty() {
        return Err("UTF-16 file has an incomplete code unit".into());
    }
    let units = code_units.by_ref().map(|pair| {
        if little_endian {
            u16::from_le_bytes([pair[0], pair[1]])
        } else {
            u16::from_be_bytes([pair[0], pair[1]])
        }
    });
    char::decode_utf16(units)
        .collect::<Result<String, _>>()
        .map_err(|error| format!("file contains invalid UTF-16: {error}"))
}

fn encode(text: &str, encoding: TextEncoding) -> Vec<u8> {
    match encoding {
        TextEncoding::Utf8 => text.as_bytes().to_vec(),
        TextEncoding::Utf8Bom => [b"\xEF\xBB\xBF".as_slice(), text.as_bytes()].concat(),
        TextEncoding::Utf16Le | TextEncoding::Utf16Be => {
            let little_endian = encoding == TextEncoding::Utf16Le;
            let mut output = Vec::with_capacity(text.len() * 2 + 2);
            if little_endian {
                output.extend_from_slice(&[0xFF, 0xFE]);
            } else {
                output.extend_from_slice(&[0xFE, 0xFF]);
            }
            for unit in text.encode_utf16() {
                let bytes = if little_endian {
                    unit.to_le_bytes()
                } else {
                    unit.to_be_bytes()
                };
                output.extend_from_slice(&bytes);
            }
            output
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn replace(buffer: &mut EditorBuffer, range: Range<usize>, text: &str) {
        buffer
            .apply_transaction(&[Edit {
                range,
                text: text.to_owned(),
            }])
            .unwrap();
    }

    #[test]
    fn transaction_undo_redo_and_save_state_are_consistent() {
        let mut buffer = EditorBuffer::new("one\ntwo");
        replace(&mut buffer, 0..3, "ONE");
        assert_eq!(buffer.text(), "ONE\ntwo");
        assert!(buffer.is_dirty());
        buffer.mark_saved();
        assert!(!buffer.is_dirty());
        assert!(buffer.undo().unwrap());
        assert_eq!(buffer.text(), "one\ntwo");
        assert!(buffer.is_dirty());
        assert!(buffer.redo().unwrap());
        assert_eq!(buffer.text(), "ONE\ntwo");
        assert!(!buffer.is_dirty());
    }

    #[test]
    fn invalid_multi_edit_is_atomic_and_does_not_change_history() {
        let mut buffer = EditorBuffer::new("abc");
        let result = buffer.apply_transaction(&[
            Edit {
                range: 0..1,
                text: "A".into(),
            },
            Edit {
                range: 2..99,
                text: "x".into(),
            },
        ]);
        assert!(result.is_err());
        assert_eq!(buffer.text(), "abc");
        assert!(!buffer.undo().unwrap());
    }

    #[test]
    fn multi_edit_undo_applies_inverse_operations_in_reverse_order() {
        let mut buffer = EditorBuffer::new("abcd");
        buffer
            .apply_transaction(&[
                Edit {
                    range: 0..1,
                    text: "AB".into(),
                },
                Edit {
                    range: 4..5,
                    text: "D".into(),
                },
            ])
            .unwrap();
        assert_eq!(buffer.text(), "ABbcD");
        buffer.undo().unwrap();
        assert_eq!(buffer.text(), "abcd");
        buffer.redo().unwrap();
        assert_eq!(buffer.text(), "ABbcD");
    }

    #[test]
    fn cursor_moves_by_extended_grapheme_cluster() {
        let mut buffer = EditorBuffer::new("a👩‍💻b");
        buffer.set_cursor(1).unwrap();
        buffer.move_cursor_right().unwrap();
        assert_eq!(buffer.selections()[0].head, "a👩‍💻".len());
        buffer.move_cursor_left().unwrap();
        assert_eq!(buffer.selections()[0].head, 1);
    }

    #[test]
    fn viewport_reads_only_requested_lines_and_tracks_line_numbers() {
        let buffer = EditorBuffer::new("zero\none\ntwo\n");
        assert_eq!(
            buffer.line_window(1, 2),
            vec![
                BufferLine {
                    line_number: 1,
                    text: "one".into()
                },
                BufferLine {
                    line_number: 2,
                    text: "two".into()
                }
            ]
        );
        assert_eq!(buffer.line_for_byte_offset(5).unwrap(), 1);
        assert_eq!(buffer.byte_offset_for_line(2).unwrap(), 9);
    }

    #[test]
    fn mixed_line_endings_encoding_and_bom_survive_edits_and_undo() {
        let original = b"\xEF\xBB\xBFfirst\r\nsecond\rthird\n";
        let mut buffer = EditorBuffer::from_bytes(original).unwrap();
        assert_eq!(buffer.encoding(), TextEncoding::Utf8Bom);
        replace(&mut buffer, 5..5, "!");
        assert_eq!(
            buffer.to_bytes().unwrap(),
            b"\xEF\xBB\xBFfirst!\r\nsecond\rthird\n"
        );
        buffer.undo().unwrap();
        assert_eq!(buffer.to_bytes().unwrap(), original);
    }

    #[test]
    fn inserted_newlines_use_preferred_ending_while_preserving_mixed_originals() {
        let mut buffer = EditorBuffer::new("one\r\ntwo\n");
        replace(&mut buffer, 3..3, "\nnew");
        assert_eq!(buffer.to_bytes().unwrap(), b"one\r\nnew\r\ntwo\n");
        buffer.undo().unwrap();
        assert_eq!(buffer.to_bytes().unwrap(), b"one\r\ntwo\n");
    }

    #[test]
    fn utf16_files_round_trip_and_reject_malformed_code_units() {
        let original = [0xFF, 0xFE, b'a', 0, b'\n', 0, 0x3D, 0xD8, 0x00, 0xDC];
        let buffer = EditorBuffer::from_bytes(&original).unwrap();
        assert_eq!(buffer.to_bytes().unwrap(), original);
        assert!(EditorBuffer::from_bytes(&[0xFF, 0xFE, 0x00]).is_err());
        assert!(EditorBuffer::from_bytes(&[0xFF, 0xFE, 0x00, 0xD8]).is_err());
    }

    #[test]
    fn offsets_must_be_utf8_boundaries() {
        let mut buffer = EditorBuffer::new("é");
        assert!(buffer.set_cursor(1).is_err());
        assert!(buffer
            .apply_transaction(&[Edit {
                range: 0..1,
                text: String::new(),
            }])
            .is_err());
    }
}
