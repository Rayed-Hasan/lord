use std::collections::BTreeMap;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct CommandContribution {
    pub id: String,
    pub label: String,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ViewContribution {
    pub id: String,
    pub title: String,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ThemeContribution {
    pub id: String,
    pub background: u32,
    pub foreground: u32,
    pub accent: u32,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct LanguageContribution {
    pub id: String,
    pub extensions: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct TaskContribution {
    pub id: String,
    pub label: String,
    pub command: String,
}

#[derive(Default)]
pub struct ExtensionRegistry {
    pub commands: BTreeMap<String, CommandContribution>,
    pub views: BTreeMap<String, ViewContribution>,
    pub themes: BTreeMap<String, ThemeContribution>,
    pub languages: BTreeMap<String, LanguageContribution>,
    pub tasks: BTreeMap<String, TaskContribution>,
}

impl ExtensionRegistry {
    pub fn register_command(&mut self, item: CommandContribution) -> Result<(), String> {
        register(&mut self.commands, item.id.clone(), item, "command")
    }

    pub fn register_view(&mut self, item: ViewContribution) -> Result<(), String> {
        register(&mut self.views, item.id.clone(), item, "view")
    }

    pub fn register_theme(&mut self, item: ThemeContribution) -> Result<(), String> {
        register(&mut self.themes, item.id.clone(), item, "theme")
    }

    pub fn register_language(&mut self, item: LanguageContribution) -> Result<(), String> {
        register(&mut self.languages, item.id.clone(), item, "language")
    }

    pub fn register_task(&mut self, item: TaskContribution) -> Result<(), String> {
        register(&mut self.tasks, item.id.clone(), item, "task")
    }
}

fn register<T>(
    registry: &mut BTreeMap<String, T>,
    id: String,
    value: T,
    kind: &str,
) -> Result<(), String> {
    if id.trim().is_empty() {
        return Err(format!("{kind} contribution ID cannot be empty"));
    }
    if registry.contains_key(&id) {
        return Err(format!("{kind} contribution already registered: {id}"));
    }
    registry.insert(id, value);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extension_registries_reject_duplicate_contribution_ids() {
        let mut registry = ExtensionRegistry::default();
        let command = CommandContribution {
            id: "file.save".into(),
            label: "Save".into(),
        };
        registry.register_command(command.clone()).unwrap();
        assert!(registry.register_command(command).is_err());
    }
}
