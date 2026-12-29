use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use url::Url;

#[derive(Clone)]
pub struct LordServiceClient {
    base_url: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(tag = "action", rename_all = "camelCase")]
pub enum ServiceAction {
    Search {
        root: String,
        query: String,
    },
    GitStatus {
        root: String,
    },
    GitDiff {
        root: String,
        file: Option<String>,
    },
    GitStage {
        root: String,
        file: Option<String>,
    },
    GitUnstage {
        root: String,
        file: Option<String>,
    },
    GitCommit {
        root: String,
        message: String,
    },
    Terminal {
        root: String,
        command: String,
    },
    Test {
        root: String,
    },
    Diagnostics {
        root: String,
        file: String,
        language: String,
        content: String,
    },
    Agent {
        root: String,
        prompt: String,
    },
}

impl LordServiceClient {
    pub fn new(base_url: &str) -> Result<Self, String> {
        let base_url = base_url.trim_end_matches('/');
        let url = Url::parse(base_url).map_err(|error| format!("Invalid service URL: {error}"))?;
        let host = url
            .host()
            .ok_or_else(|| "Service URL must include a host".to_owned())?;
        let loopback = match host {
            url::Host::Domain(domain) => domain == "localhost",
            url::Host::Ipv4(address) => address.is_loopback(),
            url::Host::Ipv6(address) => address.is_loopback(),
        };
        if !matches!(url.scheme(), "http" | "https")
            || !loopback
            || !url.username().is_empty()
            || url.password().is_some()
            || url.path() != "/"
            || url.query().is_some()
            || url.fragment().is_some()
        {
            return Err("Service URL must be an HTTP(S) loopback origin".into());
        }
        Ok(Self {
            base_url: base_url.to_owned(),
        })
    }

    pub fn execute(&self, action: &ServiceAction) -> Result<String, String> {
        let value = match action {
            ServiceAction::Search { root, query } => self.get(&format!(
                "/api/workspace?action=search&q={}&root={}",
                urlencoding::encode(query),
                urlencoding::encode(root)
            ))?,
            ServiceAction::GitStatus { root } => self.get(&format!(
                "/api/workspace?action=gitStatus&root={}",
                urlencoding::encode(root)
            ))?,
            ServiceAction::GitDiff { root, file } => {
                let mut url = format!(
                    "/api/workspace?action=gitDiff&root={}",
                    urlencoding::encode(root)
                );
                if let Some(file) = file {
                    url.push_str("&file=");
                    url.push_str(&urlencoding::encode(file));
                }
                self.get(&url)?
            }
            ServiceAction::GitStage { root, file } => self.post(
                "/api/workspace",
                json!({"action":"gitStage", "root":root, "file":file}),
            )?,
            ServiceAction::GitUnstage { root, file } => self.post(
                "/api/workspace",
                json!({"action":"gitUnstage", "root":root, "file":file}),
            )?,
            ServiceAction::GitCommit { root, message } => self.post(
                "/api/workspace",
                json!({"action":"gitCommit", "root":root, "message":message}),
            )?,
            ServiceAction::Terminal { root, command } => {
                self.post("/api/terminal", json!({"root":root, "command":command}))?
            }
            ServiceAction::Test { root } => self.post(
                "/api/testing",
                json!({"framework":"playwright", "cwd":root, "options":{"target":root}}),
            )?,
            ServiceAction::Diagnostics {
                root,
                file,
                language,
                content,
            } => self.post(
                "/api/lsp",
                json!({
                    "action":"didChange",
                    "workspaceRoot":root,
                    "filePath":file,
                    "language":language,
                    "content":content,
                }),
            )?,
            ServiceAction::Agent { root, prompt } => {
                let response = ureq::post(&format!("{}/api/agent", self.base_url))
                    .send_json(json!({
                        "agentType":"code",
                        "message":prompt,
                        "workspaceRoot":root,
                    }))
                    .map_err(|error| format!("Agent request failed: {error}"))?
                    .into_string()
                    .map_err(|error| format!("Cannot read agent response: {error}"))?;
                return parse_agent_events(&response);
            }
        };
        Ok(serde_json::to_string_pretty(&value).unwrap_or_else(|_| value.to_string()))
    }

    fn get(&self, path: &str) -> Result<Value, String> {
        ureq::get(&format!("{}{}", self.base_url, path))
            .call()
            .map_err(|error| format!("LORD service request failed: {error}"))?
            .into_json()
            .map_err(|error| format!("LORD service returned invalid JSON: {error}"))
    }

    fn post(&self, path: &str, body: Value) -> Result<Value, String> {
        ureq::post(&format!("{}{}", self.base_url, path))
            .send_json(body)
            .map_err(|error| format!("LORD service request failed: {error}"))?
            .into_json()
            .map_err(|error| format!("LORD service returned invalid JSON: {error}"))
    }
}

fn parse_agent_events(response: &str) -> Result<String, String> {
    let mut output = String::new();
    for event in response.split("\n\n") {
        let Some(data) = event.lines().find_map(|line| line.strip_prefix("data: ")) else {
            continue;
        };
        let payload: Value = serde_json::from_str(data)
            .map_err(|error| format!("Agent sent malformed stream data: {error}"))?;
        match payload.get("delta").and_then(Value::as_str) {
            Some(delta) => output.push_str(delta),
            None if payload.get("message").is_some() => {
                return Err(payload["message"]
                    .as_str()
                    .unwrap_or("Agent request failed")
                    .to_owned());
            }
            _ => {}
        }
    }
    if output.is_empty() {
        return Err("Agent service returned no response text".into());
    }
    Ok(output)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn client_restricts_nonlocal_cleartext_service_origins() {
        assert!(LordServiceClient::new("http://127.0.0.1:3000").is_ok());
        assert!(LordServiceClient::new("http://[::1]:3000").is_ok());
        assert!(LordServiceClient::new("https://lord.example").is_err());
        assert!(LordServiceClient::new("http://localhost:3000@evil.example").is_err());
        assert!(LordServiceClient::new("http://example.com").is_err());
    }

    #[test]
    fn parses_agent_sse_deltas_and_errors() {
        let stream = "event: delta\ndata: {\"delta\":\"hello\"}\n\nevent: delta\ndata: {\"delta\":\" world\"}\n\n";
        assert_eq!(parse_agent_events(stream).unwrap(), "hello world");
        assert!(parse_agent_events("event: error\ndata: {\"message\":\"offline\"}\n\n").is_err());
    }

    #[test]
    fn service_actions_deserialize_from_the_documented_tagged_contract() {
        let action: ServiceAction =
            serde_json::from_str(r#"{"action":"gitStatus","root":"/workspace"}"#).unwrap();
        assert!(matches!(
            action,
            ServiceAction::GitStatus { root } if root == "/workspace"
        ));
    }
}
