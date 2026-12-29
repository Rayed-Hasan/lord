use crate::native_extensions::{
    CommandContribution, ExtensionRegistry, LanguageContribution, TaskContribution,
    ThemeContribution, ViewContribution,
};
use crate::native_workspace::{self, WorkspaceEntry};
use gpui::{
    div, prelude::*, px, rgb, size, App, Application, Bounds, Context, FocusHandle, KeyDownEvent,
    MouseButton, ScrollWheelEvent, Window, WindowBounds, WindowOptions,
};
use lord_editor_core::native_services::{LordServiceClient, ServiceAction};
use lord_editor_core::{BufferLine, Edit, EditorBuffer, Selection};
use std::path::{Path, PathBuf};
use unicode_segmentation::UnicodeSegmentation;

const VIEWPORT_LINES: usize = 100;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Panel {
    Git,
    Terminal,
    Problems,
    Tests,
    Output,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum InputMode {
    Search,
    Agent,
    Terminal,
    Task,
    Commit,
}

struct OpenTab {
    path: String,
    label: String,
    language: String,
    buffer: EditorBuffer,
}

struct NativeIde {
    root: PathBuf,
    root_label: String,
    services: LordServiceClient,
    extensions: ExtensionRegistry,
    entries: Vec<WorkspaceEntry>,
    tabs: Vec<OpenTab>,
    active_tab: Option<usize>,
    split_tab: Option<usize>,
    input_mode: Option<InputMode>,
    input_value: String,
    panel: Panel,
    panel_open: bool,
    right_panel_open: bool,
    status: String,
    output: String,
    agent_output: String,
    scroll_line: usize,
    focus_handle: FocusHandle,
}

pub fn run() -> Result<(), String> {
    let (workspace, service_url) = parse_args()?;
    let root = native_workspace::canonical_root(Path::new(&workspace))?;
    let entries = native_workspace::list_workspace(&root)?;
    let services = LordServiceClient::new(&service_url)?;
    let extensions = builtin_extensions()?;

    Application::new().run(move |cx: &mut App| {
        let window_bounds = Bounds::centered(None, size(px(1440.0), px(900.0)), cx);
        if let Err(error) = cx.open_window(
            WindowOptions {
                window_bounds: Some(WindowBounds::Windowed(window_bounds)),
                ..Default::default()
            },
            move |_, cx| {
                cx.new(|cx| NativeIde {
                    root: root.clone(),
                    root_label: root
                        .file_name()
                        .map(|name| name.to_string_lossy().to_string())
                        .unwrap_or_else(|| root.display().to_string()),
                    services: services.clone(),
                    extensions,
                    entries,
                    tabs: Vec::new(),
                    active_tab: None,
                    split_tab: None,
                    input_mode: None,
                    input_value: String::new(),
                    panel: Panel::Output,
                    panel_open: true,
                    right_panel_open: true,
                    status: "Ready".into(),
                    output: "Open a file, search the workspace, or run a task.".into(),
                    agent_output: String::new(),
                    scroll_line: 0,
                    focus_handle: cx.focus_handle(),
                })
            },
        ) {
            eprintln!("Cannot open native editor window: {error}");
        }
        cx.activate(true);
    });
    Ok(())
}

fn parse_args() -> Result<(String, String), String> {
    let mut args = std::env::args().skip(1);
    let mut workspace = std::env::current_dir()
        .map_err(|error| format!("Cannot resolve current directory: {error}"))?
        .display()
        .to_string();
    let mut service_url =
        std::env::var("LORD_SERVICE_URL").unwrap_or_else(|_| "http://127.0.0.1:3000".into());
    while let Some(argument) = args.next() {
        match argument.as_str() {
            "--root" => {
                workspace = args
                    .next()
                    .ok_or_else(|| "--root requires a workspace path".to_owned())?;
            }
            "--service-url" => {
                service_url = args
                    .next()
                    .ok_or_else(|| "--service-url requires a URL".to_owned())?;
            }
            "--help" | "-h" => {
                println!("Usage: lord-native-editor [--root PATH] [--service-url LOOPBACK_URL]");
                std::process::exit(0);
            }
            unknown => return Err(format!("Unknown argument: {unknown}")),
        }
    }
    Ok((workspace, service_url))
}

fn builtin_extensions() -> Result<ExtensionRegistry, String> {
    let mut registry = ExtensionRegistry::default();
    for (id, label) in [
        ("file.save", "Save File"),
        ("workspace.search", "Search Workspace"),
        ("git.status", "Refresh Git Status"),
        ("terminal.run", "Run Terminal Command"),
        ("agent.prompt", "Ask LORD Agent"),
    ] {
        registry.register_command(CommandContribution {
            id: id.into(),
            label: label.into(),
        })?;
    }
    for (id, title) in [
        ("git", "Git"),
        ("terminal", "Terminal"),
        ("problems", "Problems"),
        ("tests", "Tests"),
        ("output", "Output"),
    ] {
        registry.register_view(ViewContribution {
            id: id.into(),
            title: title.into(),
        })?;
    }
    registry.register_theme(ThemeContribution {
        id: "lord.dark".into(),
        background: 0x14171b,
        foreground: 0xe7eaf0,
        accent: 0x7db5ff,
    })?;
    registry.register_language(LanguageContribution {
        id: "rust".into(),
        extensions: vec!["rs".into()],
    })?;
    registry.register_language(LanguageContribution {
        id: "typescript".into(),
        extensions: vec!["ts".into(), "tsx".into(), "js".into(), "jsx".into()],
    })?;
    registry.register_task(TaskContribution {
        id: "cargo-test".into(),
        label: "Rust tests".into(),
        command: "cargo test".into(),
    })?;
    registry.register_task(TaskContribution {
        id: "pnpm-test".into(),
        label: "Workspace tests".into(),
        command: "pnpm test".into(),
    })?;
    Ok(registry)
}

impl NativeIde {
    fn open_file(&mut self, path: &str, cx: &mut Context<Self>) {
        if let Some(index) = self.tabs.iter().position(|tab| tab.path == path) {
            self.active_tab = Some(index);
            self.scroll_line = 0;
            cx.notify();
            return;
        }
        match native_workspace::read_buffer(&self.root, path) {
            Ok(buffer) => {
                let extension = Path::new(path)
                    .extension()
                    .and_then(|extension| extension.to_str())
                    .unwrap_or_default()
                    .to_ascii_lowercase();
                let language = self
                    .extensions
                    .languages
                    .values()
                    .find(|contribution| {
                        contribution
                            .extensions
                            .iter()
                            .any(|supported| supported == &extension)
                    })
                    .map(|contribution| contribution.id.clone())
                    .unwrap_or_else(|| language_for(path));
                let label = Path::new(path)
                    .file_name()
                    .map(|name| name.to_string_lossy().to_string())
                    .unwrap_or_else(|| path.to_owned());
                self.tabs.push(OpenTab {
                    path: path.to_owned(),
                    label,
                    language,
                    buffer,
                });
                self.active_tab = Some(self.tabs.len() - 1);
                self.scroll_line = 0;
                self.status = format!("Opened {path}");
            }
            Err(error) => self.status = error,
        }
        cx.notify();
    }

    fn save_tab(&mut self, index: usize, cx: &mut Context<Self>) {
        let Some(tab) = self.tabs.get_mut(index) else {
            self.status = "There is no active file to save".into();
            cx.notify();
            return;
        };
        match native_workspace::save_buffer(&self.root, &tab.path, &tab.buffer) {
            Ok(()) => {
                tab.buffer.mark_saved();
                self.status = format!("Saved {}", tab.path);
            }
            Err(error) => self.status = error,
        }
        cx.notify();
    }

    fn close_active_tab(&mut self, cx: &mut Context<Self>) {
        let Some(index) = self.active_tab else {
            return;
        };
        if self.tabs[index].buffer.is_dirty() {
            self.status = format!("Save {} before closing it", self.tabs[index].label);
            cx.notify();
            return;
        }
        self.tabs.remove(index);
        self.active_tab = if self.tabs.is_empty() {
            None
        } else {
            Some(index.saturating_sub(1).min(self.tabs.len() - 1))
        };
        self.split_tab = None;
        cx.notify();
    }

    fn begin_input(&mut self, mode: InputMode, window: &mut Window, cx: &mut Context<Self>) {
        self.input_mode = Some(mode);
        self.input_value.clear();
        window.focus(&self.focus_handle);
        cx.notify();
    }

    fn on_key_down(
        &mut self,
        index: usize,
        event: &KeyDownEvent,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if self.input_mode.is_some() {
            self.on_input_key(event, cx);
            return;
        }
        let key = event.keystroke.key.to_ascii_lowercase();
        let modifiers = event.keystroke.modifiers;
        if modifiers.control || modifiers.platform {
            match key.as_str() {
                "s" => self.save_tab(index, cx),
                "w" => self.close_active_tab(cx),
                "f" | "p" => self.begin_input(InputMode::Search, window, cx),
                "`" => {
                    self.panel = Panel::Terminal;
                    self.panel_open = !self.panel_open;
                    self.begin_input(InputMode::Terminal, window, cx);
                }
                "z" => {
                    if let Some(tab) = self.tabs.get_mut(index) {
                        match tab.buffer.undo() {
                            Ok(true) => self.status = "Undo".into(),
                            Ok(false) => {}
                            Err(error) => self.status = error,
                        }
                    }
                    cx.notify();
                }
                "y" => {
                    if let Some(tab) = self.tabs.get_mut(index) {
                        match tab.buffer.redo() {
                            Ok(true) => self.status = "Redo".into(),
                            Ok(false) => {}
                            Err(error) => self.status = error,
                        }
                    }
                    cx.notify();
                }
                _ => {}
            }
            return;
        }

        if let Some(tab) = self.tabs.get_mut(index) {
            match key.as_str() {
                "left" => move_horizontal(&mut tab.buffer, false, modifiers.shift),
                "right" => move_horizontal(&mut tab.buffer, true, modifiers.shift),
                "backspace" => delete_selection(&mut tab.buffer, false),
                "delete" => delete_selection(&mut tab.buffer, true),
                "enter" => insert_text(&mut tab.buffer, "\n"),
                "tab" => insert_text(&mut tab.buffer, "    "),
                "home" => move_to_line_edge(&mut tab.buffer, false, modifiers.shift),
                "end" => move_to_line_edge(&mut tab.buffer, true, modifiers.shift),
                "up" => move_vertical(&mut tab.buffer, -1, modifiers.shift),
                "down" => move_vertical(&mut tab.buffer, 1, modifiers.shift),
                "pageup" => self.scroll_line = self.scroll_line.saturating_sub(VIEWPORT_LINES / 2),
                "pagedown" => {
                    let line_count = tab.buffer.line_count();
                    self.scroll_line = self
                        .scroll_line
                        .saturating_add(VIEWPORT_LINES / 2)
                        .min(line_count.saturating_sub(1));
                }
                _ => {
                    if !modifiers.alt {
                        if let Some(character) = event.keystroke.key_char.as_deref() {
                            insert_text(&mut tab.buffer, character);
                        }
                    }
                }
            }
            adjust_scroll(&tab.buffer, &mut self.scroll_line);
            self.status = format_cursor(&tab.buffer);
        }
        cx.notify();
    }

    fn on_input_key(&mut self, event: &KeyDownEvent, cx: &mut Context<Self>) {
        let key = event.keystroke.key.to_ascii_lowercase();
        if key == "escape" {
            self.input_mode = None;
            self.input_value.clear();
            cx.notify();
            return;
        }
        if key == "backspace" {
            if let Some((index, _)) = self.input_value.grapheme_indices(true).next_back() {
                self.input_value.truncate(index);
            }
            cx.notify();
            return;
        }
        if key == "enter" {
            let mode = self.input_mode.take();
            let value = std::mem::take(&mut self.input_value);
            if let Some(mode) = mode {
                self.submit_input(mode, value, cx);
            }
            cx.notify();
            return;
        }
        if !event.keystroke.modifiers.control
            && !event.keystroke.modifiers.platform
            && !event.keystroke.modifiers.alt
        {
            if let Some(character) = event.keystroke.key_char.as_deref() {
                self.input_value.push_str(character);
                cx.notify();
            }
        }
    }

    fn submit_input(&mut self, mode: InputMode, value: String, cx: &mut Context<Self>) {
        if value.trim().is_empty() {
            self.status = "Input cannot be empty".into();
            return;
        }
        let root = self.root.display().to_string();
        let action = match mode {
            InputMode::Search => ServiceAction::Search { root, query: value },
            InputMode::Agent => ServiceAction::Agent {
                root,
                prompt: value,
            },
            InputMode::Terminal | InputMode::Task => ServiceAction::Terminal {
                root,
                command: value,
            },
            InputMode::Commit => ServiceAction::GitCommit {
                root,
                message: value,
            },
        };
        self.execute_service(action, cx);
    }

    fn execute_service(&mut self, action: ServiceAction, cx: &mut Context<Self>) {
        let panel = match &action {
            ServiceAction::Search { .. } => Panel::Output,
            ServiceAction::GitStatus { .. }
            | ServiceAction::GitDiff { .. }
            | ServiceAction::GitStage { .. }
            | ServiceAction::GitUnstage { .. }
            | ServiceAction::GitCommit { .. } => Panel::Git,
            ServiceAction::Terminal { .. } => Panel::Terminal,
            ServiceAction::Test { .. } => Panel::Tests,
            ServiceAction::Diagnostics { .. } => Panel::Problems,
            ServiceAction::Agent { .. } => Panel::Output,
        };
        self.panel = panel;
        self.panel_open = true;
        self.status = "Running LORD service…".into();
        let services = self.services.clone();
        let background = cx
            .background_executor()
            .spawn(async move { services.execute(&action) });
        cx.spawn(async move |this, cx| {
            let result = background.await;
            this.update(cx, |this, cx| {
                match result {
                    Ok(output) => {
                        if panel == Panel::Output {
                            this.agent_output = output.clone();
                        }
                        this.output = output;
                        this.status = "Service request complete".into();
                    }
                    Err(error) => {
                        this.output = error.clone();
                        this.status = error;
                    }
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn refresh_git(&mut self, cx: &mut Context<Self>) {
        self.execute_service(
            ServiceAction::GitStatus {
                root: self.root.display().to_string(),
            },
            cx,
        );
    }

    fn run_tests(&mut self, cx: &mut Context<Self>) {
        self.execute_service(
            ServiceAction::Test {
                root: self.root.display().to_string(),
            },
            cx,
        );
    }

    fn run_registered_task(&mut self, id: &str, cx: &mut Context<Self>) {
        let Some(task) = self.extensions.tasks.get(id) else {
            self.status = format!("Unknown task contribution: {id}");
            cx.notify();
            return;
        };
        self.execute_service(
            ServiceAction::Terminal {
                root: self.root.display().to_string(),
                command: task.command.clone(),
            },
            cx,
        );
    }

    fn check_diagnostics(&mut self, cx: &mut Context<Self>) {
        let Some(index) = self.active_tab else {
            self.status = "Open a file before requesting diagnostics".into();
            cx.notify();
            return;
        };
        let tab = &self.tabs[index];
        let action = ServiceAction::Diagnostics {
            root: self.root.display().to_string(),
            file: self.root.join(&tab.path).display().to_string(),
            language: tab.language.clone(),
            content: tab.buffer.text(),
        };
        self.execute_service(action, cx);
    }

    fn stage_active_file(&mut self, cx: &mut Context<Self>) {
        let file = self
            .active_tab
            .and_then(|index| self.tabs.get(index))
            .map(|tab| tab.path.clone());
        self.execute_service(
            ServiceAction::GitStage {
                root: self.root.display().to_string(),
                file,
            },
            cx,
        );
    }

    fn unstage_active_file(&mut self, cx: &mut Context<Self>) {
        let file = self
            .active_tab
            .and_then(|index| self.tabs.get(index))
            .map(|tab| tab.path.clone());
        self.execute_service(
            ServiceAction::GitUnstage {
                root: self.root.display().to_string(),
                file,
            },
            cx,
        );
    }

    fn diff_active_file(&mut self, cx: &mut Context<Self>) {
        let file = self
            .active_tab
            .and_then(|index| self.tabs.get(index))
            .map(|tab| tab.path.clone());
        self.execute_service(
            ServiceAction::GitDiff {
                root: self.root.display().to_string(),
                file,
            },
            cx,
        );
    }

    fn render_button(
        &self,
        label: &str,
        cx: &mut Context<Self>,
        action: impl Fn(&mut Self, &mut Window, &mut Context<Self>) + 'static,
    ) -> impl IntoElement {
        div()
            .px_2()
            .py_1()
            .rounded_sm()
            .text_sm()
            .text_color(rgb(0xdce3ec))
            .bg(rgb(0x282e36))
            .child(label.to_owned())
            .on_mouse_down(
                MouseButton::Left,
                cx.listener(move |this, _, window, cx| {
                    action(this, window, cx);
                }),
            )
    }

    fn render_editor_pane(&mut self, index: usize, cx: &mut Context<Self>) -> impl IntoElement {
        let Some(tab) = self.tabs.get(index) else {
            return div()
                .flex_1()
                .child("Open a workspace file to start editing");
        };
        let title = tab.path.clone();
        let dirty = tab.buffer.is_dirty();
        let lines = tab.buffer.line_window(self.scroll_line, VIEWPORT_LINES);
        let selected = self.active_tab == Some(index);
        let cursor = selected.then(|| tab.buffer.selections()[0].head);
        let input = cx.listener(move |this, event, window, cx| {
            this.active_tab = Some(index);
            this.on_key_down(index, event, window, cx);
        });
        div()
            .flex()
            .flex_col()
            .flex_1()
            .min_w_0()
            .child(
                div()
                    .h(px(28.0))
                    .px_3()
                    .flex()
                    .items_center()
                    .text_sm()
                    .bg(if selected {
                        rgb(0x20262e)
                    } else {
                        rgb(0x191d22)
                    })
                    .text_color(rgb(0x9ca9b9))
                    .child(format!("{}{}", title, if dirty { " •" } else { "" })),
            )
            .child(
                div()
                    .flex()
                    .flex_col()
                    .flex_1()
                    .min_h_0()
                    .overflow_hidden()
                    .px_2()
                    .py_2()
                    .track_focus(&self.focus_handle)
                    .on_key_down(input)
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(move |this, _, window, cx| {
                            this.active_tab = Some(index);
                            window.focus(&this.focus_handle);
                            cx.notify();
                        }),
                    )
                    .on_scroll_wheel(cx.listener(move |this, event: &ScrollWheelEvent, _, cx| {
                        let delta = f32::from(event.delta.pixel_delta(px(20.0)).y);
                        let lines = (delta / 20.0).round() as isize;
                        if let Some(tab) = this.tabs.get(index) {
                            this.scroll_line = this
                                .scroll_line
                                .saturating_sub_signed(lines)
                                .min(tab.buffer.line_count().saturating_sub(VIEWPORT_LINES));
                        }
                        cx.notify();
                    }))
                    .children(lines.into_iter().map(move |line| {
                        let mut text = line.text.clone();
                        if let Some(cursor) = cursor {
                            let line_start = tab
                                .buffer
                                .byte_offset_for_line(line.line_number)
                                .unwrap_or_default();
                            if cursor >= line_start && cursor <= line_start + text.len() {
                                let column = cursor - line_start;
                                if text.is_char_boundary(column) {
                                    text.insert(column, '▏');
                                }
                            }
                        }
                        render_line(line, text)
                    })),
            )
    }

    fn render_bottom_panel(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let panels = [
            (Panel::Terminal, "Terminal"),
            (Panel::Git, "Git"),
            (Panel::Problems, "Problems"),
            (Panel::Tests, "Tests"),
            (Panel::Output, "Output"),
        ];
        let panel_buttons = panels.into_iter().map(|(panel, label)| {
            let selected = self.panel == panel;
            div()
                .px_3()
                .py_2()
                .text_sm()
                .text_color(if selected {
                    rgb(0xffffff)
                } else {
                    rgb(0x9ca9b9)
                })
                .bg(if selected {
                    rgb(0x282e36)
                } else {
                    rgb(0x1b2026)
                })
                .child(label)
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(move |this, _, _, cx| {
                        this.panel = panel;
                        this.panel_open = true;
                        cx.notify();
                    }),
                )
        });
        let title = match self.panel {
            Panel::Git => "Git service output",
            Panel::Terminal => "Terminal / task runner output",
            Panel::Problems => "Diagnostics",
            Panel::Tests => "Test results",
            Panel::Output => "Output",
        };
        div()
            .flex()
            .flex_col()
            .h(px(190.0))
            .border_t_1()
            .border_color(rgb(0x343b45))
            .child(
                div()
                    .flex()
                    .h(px(34.0))
                    .items_center()
                    .children(panel_buttons)
                    .child(
                        div()
                            .ml_auto()
                            .px_3()
                            .text_sm()
                            .text_color(rgb(0x9ca9b9))
                            .child(title),
                    ),
            )
            .child(
                div()
                    .flex_1()
                    .overflow_hidden()
                    .px_3()
                    .py_2()
                    .text_sm()
                    .text_color(rgb(0xc8d1dc))
                    .child(self.output.clone()),
            )
    }
}

impl Render for NativeIde {
    fn render(&mut self, _window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let root = self.root.display().to_string();
        let input_mode = self.input_mode;
        let mut header = div()
            .flex()
            .h(px(42.0))
            .items_center()
            .gap_2()
            .px_3()
            .bg(rgb(0x20262e))
            .child(
                div()
                    .mr_2()
                    .text_lg()
                    .text_color(rgb(0x7db5ff))
                    .child(format!("LORD  ·  {}", self.root_label)),
            )
            .child(self.render_button("Search", cx, |this, window, cx| {
                this.begin_input(InputMode::Search, window, cx)
            }))
            .child(self.render_button("Git", cx, |this, _, cx| this.refresh_git(cx)))
            .child(self.render_button("Stage", cx, |this, _, cx| this.stage_active_file(cx)))
            .child(self.render_button("Unstage", cx, |this, _, cx| this.unstage_active_file(cx)))
            .child(self.render_button("Diff", cx, |this, _, cx| this.diff_active_file(cx)))
            .child(self.render_button("Commit", cx, |this, window, cx| {
                this.begin_input(InputMode::Commit, window, cx)
            }))
            .child(self.render_button("Terminal", cx, |this, window, cx| {
                this.panel = Panel::Terminal;
                this.begin_input(InputMode::Terminal, window, cx)
            }))
            .child(self.render_button("Run Task", cx, |this, window, cx| {
                this.begin_input(InputMode::Task, window, cx)
            }))
            .child(self.render_button("Rust tests", cx, |this, _, cx| {
                this.run_registered_task("cargo-test", cx)
            }))
            .child(self.render_button("Workspace tests", cx, |this, _, cx| {
                this.run_registered_task("pnpm-test", cx)
            }))
            .child(self.render_button("Tests", cx, |this, _, cx| this.run_tests(cx)))
            .child(self.render_button("Problems", cx, |this, _, cx| this.check_diagnostics(cx)))
            .child(self.render_button("Agent", cx, |this, window, cx| {
                this.right_panel_open = true;
                this.begin_input(InputMode::Agent, window, cx)
            }))
            .child(self.render_button("Split", cx, |this, _, cx| {
                this.split_tab = if this.split_tab.is_some() {
                    None
                } else {
                    this.tabs
                        .iter()
                        .enumerate()
                        .find(|(index, _)| Some(*index) != this.active_tab)
                        .map(|(index, _)| index)
                };
                cx.notify();
            }))
            .child(self.render_button("Toggle Panel", cx, |this, _, cx| {
                this.panel_open = !this.panel_open;
                cx.notify();
            }));

        if let Some(mode) = input_mode {
            let prompt = match mode {
                InputMode::Search => "Search workspace",
                InputMode::Agent => "Ask agent",
                InputMode::Terminal => "Terminal command",
                InputMode::Task => "Task command",
                InputMode::Commit => "Commit message",
            };
            header = header.child(
                div()
                    .ml_auto()
                    .w(px(340.0))
                    .px_2()
                    .py_1()
                    .bg(rgb(0x14171b))
                    .text_sm()
                    .text_color(rgb(0xe7eaf0))
                    .child(format!("{prompt}: {}_", self.input_value)),
            );
        }

        let tabs = self.tabs.iter().enumerate().map(|(index, tab)| {
            let active = self.active_tab == Some(index);
            div()
                .px_3()
                .py_2()
                .text_sm()
                .text_color(if active { rgb(0xffffff) } else { rgb(0xa6b1bf) })
                .bg(if active { rgb(0x292f38) } else { rgb(0x20262e) })
                .child(format!(
                    "{}{}",
                    tab.label,
                    if tab.buffer.is_dirty() { " •" } else { "" }
                ))
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(move |this, _, window, cx| {
                        this.active_tab = Some(index);
                        window.focus(&this.focus_handle);
                        cx.notify();
                    }),
                )
        });

        let mut editor = div()
            .flex()
            .flex_col()
            .flex_1()
            .min_w_0()
            .child(div().flex().h(px(34.0)).children(tabs));
        if let Some(index) = self.active_tab {
            if let Some(split) = self.split_tab.filter(|split| *split != index) {
                editor = editor.child(
                    div()
                        .flex()
                        .flex_1()
                        .min_h_0()
                        .child(self.render_editor_pane(index, cx))
                        .child(self.render_editor_pane(split, cx)),
                );
            } else {
                editor = editor.child(
                    div()
                        .flex()
                        .flex_1()
                        .min_h_0()
                        .child(self.render_editor_pane(index, cx)),
                );
            }
        } else {
            editor = editor.child(
                div()
                    .flex_1()
                    .items_center()
                    .justify_center()
                    .text_color(rgb(0x9ca9b9))
                    .child("Open a file from the workspace tree. Ctrl+P searches the workspace."),
            );
        }

        let tree = self.entries.iter().take(500).map(|entry| {
            let path = entry.relative_path.clone();
            let is_directory = entry.is_directory;
            div()
                .pl(px((entry.depth as f32 * 12.0) + 10.0))
                .pr_2()
                .py_1()
                .text_sm()
                .text_color(if is_directory {
                    rgb(0x9eacc0)
                } else {
                    rgb(0xc8d1dc)
                })
                .child(format!(
                    "{} {}",
                    if is_directory { "▸" } else { "·" },
                    entry.name
                ))
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(move |this, _, window, cx| {
                        if !is_directory {
                            this.open_file(&path, cx);
                            window.focus(&this.focus_handle);
                        }
                    }),
                )
        });

        let mut body = div()
            .flex()
            .flex_1()
            .min_h_0()
            .child(
                div()
                    .w(px(240.0))
                    .flex()
                    .flex_col()
                    .border_r_1()
                    .border_color(rgb(0x343b45))
                    .child(
                        div()
                            .h(px(32.0))
                            .px_3()
                            .flex()
                            .items_center()
                            .text_sm()
                            .text_color(rgb(0x9ca9b9))
                            .child("WORKSPACE"),
                    )
                    .child(
                        div()
                            .flex_1()
                            .id("workspace-tree")
                            .overflow_y_scroll()
                            .children(tree),
                    ),
            )
            .child(editor);
        if self.right_panel_open {
            body = body.child(
                div()
                    .w(px(280.0))
                    .flex()
                    .flex_col()
                    .border_l_1()
                    .border_color(rgb(0x343b45))
                    .child(
                        div()
                            .h(px(32.0))
                            .px_3()
                            .flex()
                            .items_center()
                            .text_sm()
                            .text_color(rgb(0x9ca9b9))
                            .child("LORD AGENT"),
                    )
                    .child(
                        div()
                            .flex_1()
                            .id("agent-output")
                            .overflow_y_scroll()
                            .px_3()
                            .py_2()
                            .text_sm()
                            .text_color(rgb(0xc8d1dc))
                            .child(if self.agent_output.is_empty() {
                                "Select Agent and enter a prompt above.".to_owned()
                            } else {
                                self.agent_output.clone()
                            }),
                    ),
            );
        }
        let mut content = div().flex().flex_col().flex_1().min_h_0().child(body);
        if self.panel_open {
            content = content.child(self.render_bottom_panel(cx));
        }

        div()
            .flex()
            .flex_col()
            .size_full()
            .bg(rgb(0x14171b))
            .text_color(rgb(0xe7eaf0))
            .track_focus(&self.focus_handle)
            .on_key_down(cx.listener(|this, event, window, cx| {
                if this.input_mode.is_some() {
                    this.on_input_key(event, cx);
                } else if let Some(index) = this.active_tab {
                    this.on_key_down(index, event, window, cx);
                }
            }))
            .child(header)
            .child(content)
            .child(
                div()
                    .h(px(24.0))
                    .px_3()
                    .flex()
                    .items_center()
                    .text_xs()
                    .text_color(rgb(0xc2cbd6))
                    .bg(rgb(0x252b33))
                    .child(format!(
                        "{}  ·  {}  ·  {}  ·  {} commands  ·  {} tasks",
                        self.status,
                        root,
                        self.active_tab
                            .and_then(|index| self.tabs.get(index))
                            .map(|tab| format!(
                                "{}  Ln {}",
                                tab.language,
                                tab.buffer
                                    .line_for_byte_offset(tab.buffer.selections()[0].head)
                                    .unwrap_or(0)
                                    + 1
                            ))
                            .unwrap_or_else(|| "No file".into()),
                        self.extensions.commands.len(),
                        self.extensions.tasks.len()
                    )),
            )
    }
}

fn render_line(line: BufferLine, text: String) -> impl IntoElement {
    div()
        .flex()
        .min_h(px(20.0))
        .text_sm()
        .font_family("monospace")
        .child(
            div()
                .w(px(54.0))
                .pr_3()
                .text_color(rgb(0x687586))
                .child(format!("{:>4}", line.line_number + 1)),
        )
        .child(div().text_color(rgb(0xd9e1eb)).child(text))
}

fn insert_text(buffer: &mut EditorBuffer, text: &str) {
    let selection = buffer.selections()[0].clone();
    let start = selection.anchor.min(selection.head);
    let end = selection.anchor.max(selection.head);
    if buffer
        .apply_transaction(&[Edit {
            range: start..end,
            text: text.to_owned(),
        }])
        .is_ok()
    {
        let _ = buffer.set_cursor(start + text.len());
    }
}

fn delete_selection(buffer: &mut EditorBuffer, forward: bool) {
    let selection = buffer.selections()[0].clone();
    let (start, end) = if selection.anchor != selection.head {
        (
            selection.anchor.min(selection.head),
            selection.anchor.max(selection.head),
        )
    } else {
        let cursor = selection.head;
        let _ = buffer.set_cursor(cursor);
        if forward {
            let _ = buffer.move_cursor_right();
        } else {
            let _ = buffer.move_cursor_left();
        }
        let adjacent = buffer.selections()[0].head;
        (cursor.min(adjacent), cursor.max(adjacent))
    };
    if start < end
        && buffer
            .apply_transaction(&[Edit {
                range: start..end,
                text: String::new(),
            }])
            .is_ok()
    {
        let _ = buffer.set_cursor(start);
    }
}

fn move_horizontal(buffer: &mut EditorBuffer, forward: bool, extend: bool) {
    let previous = buffer.selections()[0].clone();
    if previous.anchor != previous.head && !extend {
        let cursor = if forward {
            previous.anchor.max(previous.head)
        } else {
            previous.anchor.min(previous.head)
        };
        let _ = buffer.set_cursor(cursor);
        return;
    }
    let _ = buffer.set_cursor(previous.head);
    if forward {
        let _ = buffer.move_cursor_right();
    } else {
        let _ = buffer.move_cursor_left();
    }
    let head = buffer.selections()[0].head;
    let anchor = if extend { previous.anchor } else { head };
    let _ = buffer.set_selections(vec![Selection { anchor, head }]);
}

fn move_to_line_edge(buffer: &mut EditorBuffer, end: bool, extend: bool) {
    let previous = buffer.selections()[0].clone();
    let line = buffer
        .line_for_byte_offset(previous.head)
        .unwrap_or_default();
    let start = buffer.byte_offset_for_line(line).unwrap_or_default();
    let line_text = buffer
        .line_window(line, 1)
        .first()
        .map(|line| line.text.len())
        .unwrap_or_default();
    let head = start + if end { line_text } else { 0 };
    let anchor = if extend { previous.anchor } else { head };
    let _ = buffer.set_selections(vec![Selection { anchor, head }]);
}

fn move_vertical(buffer: &mut EditorBuffer, direction: isize, extend: bool) {
    let previous = buffer.selections()[0].clone();
    let current_line = buffer
        .line_for_byte_offset(previous.head)
        .unwrap_or_default();
    let target_line = current_line.saturating_add_signed(direction);
    if target_line >= buffer.line_count() {
        return;
    }
    let current_start = buffer
        .byte_offset_for_line(current_line)
        .unwrap_or_default();
    let column = previous.head.saturating_sub(current_start);
    let target_start = buffer.byte_offset_for_line(target_line).unwrap_or_default();
    let target_length = buffer
        .line_window(target_line, 1)
        .first()
        .map(|line| line.text.len())
        .unwrap_or_default();
    let text = buffer.line_window(target_line, 1);
    let line_text = text.first().map(|line| line.text.as_str()).unwrap_or("");
    let mut target_column = column.min(target_length);
    while !line_text.is_char_boundary(target_column) {
        target_column = target_column.saturating_sub(1);
    }
    let head = target_start + target_column;
    let anchor = if extend { previous.anchor } else { head };
    let _ = buffer.set_selections(vec![Selection { anchor, head }]);
}

fn adjust_scroll(buffer: &EditorBuffer, scroll_line: &mut usize) {
    let cursor_line = buffer
        .line_for_byte_offset(buffer.selections()[0].head)
        .unwrap_or_default();
    if cursor_line < *scroll_line {
        *scroll_line = cursor_line;
    } else if cursor_line >= scroll_line.saturating_add(VIEWPORT_LINES) {
        *scroll_line = cursor_line.saturating_sub(VIEWPORT_LINES / 2);
    }
}

fn format_cursor(buffer: &EditorBuffer) -> String {
    let line = buffer
        .line_for_byte_offset(buffer.selections()[0].head)
        .unwrap_or_default();
    let start = buffer.byte_offset_for_line(line).unwrap_or_default();
    let column = buffer.selections()[0].head.saturating_sub(start);
    format!("Ln {}, Col {}", line + 1, column + 1)
}

fn language_for(path: &str) -> String {
    let extension = Path::new(path)
        .extension()
        .and_then(|extension| extension.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    match extension.as_str() {
        "rs" => "rust",
        "ts" | "tsx" => "typescript",
        "js" | "jsx" | "mjs" => "javascript",
        "py" => "python",
        "go" => "go",
        "json" => "json",
        "yml" | "yaml" => "yaml",
        "md" => "markdown",
        _ => "plaintext",
    }
    .into()
}
