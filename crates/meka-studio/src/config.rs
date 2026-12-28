//! The config file, `~/.config/meka-studio/config.toml`, beside Meka's
//! `~/.config/meka/config.toml`: where Meka Studio listens and is reached, what it is called and
//! its logo, how it reaches Meka, what push notifications are sent as, and the terminal's settings.
//! Paths may start with `~/`.

use std::{
    net::{IpAddr, SocketAddr},
    path::{Component, Path, PathBuf},
    time::Duration,
};

use anyhow::{Context, bail};
use ipnet::IpNet;
use serde::{Deserialize, Serialize};
use url::Url;
use utoipa::ToSchema;

/// What Meka Studio is called, unless the config says otherwise.
const DEFAULT_TITLE: &str = "Meka Studio";

/// How long a terminal nobody has used lives on, unless the config says otherwise.
const DEFAULT_TERMINAL_IDLE: Duration = Duration::from_secs(24 * 60 * 60);

/// The config as written, before its paths are resolved and its values checked.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct RawConfig {
    listen: SocketAddr,
    public_origin: String,
    #[serde(default)]
    trusted_proxies: Vec<String>,
    state_dir: Option<String>,
    title: Option<String>,
    logo: Option<String>,
    meka: RawMeka,
    /// Gone: Files browses anywhere, opening at a session's folder. Read only to say so.
    files: Option<toml::Value>,
    #[serde(default)]
    push: RawPush,
    #[serde(default)]
    terminal: RawTerminal,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct RawMeka {
    url: String,
    token: Option<String>,
    token_file: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
struct RawPush {
    subject: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct RawTerminal {
    #[serde(default = "enabled")]
    enabled: bool,
    #[serde(default = "default_terminal_idle", with = "humantime_serde")]
    idle_timeout: Duration,
    shell: Option<String>,
    #[serde(default)]
    shell_args: Vec<String>,
}

impl Default for RawTerminal {
    fn default() -> Self {
        Self {
            enabled: true,
            idle_timeout: DEFAULT_TERMINAL_IDLE,
            shell: None,
            shell_args: Vec::new(),
        }
    }
}

const fn enabled() -> bool {
    true
}

const fn default_terminal_idle() -> Duration {
    DEFAULT_TERMINAL_IDLE
}

/// The checked config.
#[derive(Debug, Clone)]
pub(crate) struct Config {
    /// Where Meka Studio listens.
    pub(crate) listen: SocketAddr,
    /// The address people reach Meka Studio at, without a trailing slash: the passkeys' site and
    /// what every write's `Origin` must be.
    pub(crate) public_origin: Url,
    /// Proxies whose client address headers are believed.
    pub(crate) trusted_proxies: Vec<IpNet>,
    /// Where Meka Studio keeps its database.
    pub(crate) state_dir: PathBuf,
    /// What this Meka Studio is called: in the browser's tab, heading the sidebar, and where it is
    /// installed.
    pub(crate) title: String,
    /// The PNG that is its logo, in place of Meka's.
    pub(crate) logo: Option<PathBuf>,
    /// How Meka Studio reaches Meka.
    pub(crate) meka: MekaConfig,
    /// Who push notifications come from, as Apple and the other push services want to be told.
    pub(crate) push_subject: Option<String>,
    /// The terminal's settings.
    pub(crate) terminal: TerminalConfig,
}

/// How Meka Studio reaches Meka.
#[derive(Debug, Clone)]
pub(crate) struct MekaConfig {
    /// Meka's address, without a trailing slash.
    pub(crate) url: Url,
    /// A Meka token with every scope, or where to read it.
    pub(crate) token: MekaToken,
}

/// Where Meka's token comes from.
#[derive(Clone)]
pub(crate) enum MekaToken {
    /// Written in the config.
    Inline(String),
    /// Read from a file, and again at each check of Meka, so a new token needs no restart.
    File(PathBuf),
}

// The token itself never reaches a log through the config's `Debug`.
impl std::fmt::Debug for MekaToken {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Inline(_) => f.write_str("Inline(..)"),
            Self::File(path) => f.debug_tuple("File").field(path).finish(),
        }
    }
}

/// The terminal's settings.
#[derive(Debug, Clone)]
pub(crate) struct TerminalConfig {
    /// Whether terminals may be opened at all.
    pub(crate) enabled: bool,
    /// How long a terminal nobody is attached to or typing in lives on.
    pub(crate) idle_timeout: Duration,
    /// The shell to run unless the user chooses one, instead of their login shell.
    pub(crate) shell: Option<ShellCommand>,
}

/// What a terminal runs: a program, and what it is given.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub(crate) struct ShellCommand {
    /// The program's name, found on `PATH`, or its full path.
    pub(crate) program: String,
    /// Its arguments.
    pub(crate) args: Vec<String>,
}

impl ShellCommand {
    /// Refuses an empty program; one that is neither a name nor a full path, which would be looked
    /// for in each terminal's own folder; and a NUL, which no program can be given.
    pub(crate) fn check(&self) -> anyhow::Result<()> {
        if self.program.contains('\0') || self.args.iter().any(|arg| arg.contains('\0')) {
            bail!("the shell's program and arguments cannot hold a NUL character");
        }
        if self.program.trim().is_empty() {
            bail!("the shell's program is empty");
        }
        let path = Path::new(&self.program);
        let mut parts = path.components();
        let named = matches!(
            (parts.next(), parts.next()),
            (Some(Component::Normal(_)), None)
        );
        if !named && !path.is_absolute() {
            bail!(
                "{} is not a full path; give one, or a program's name to find on PATH",
                self.program
            );
        }
        Ok(())
    }
}

impl Config {
    /// The config at `path`.
    pub(crate) fn open(path: &Path) -> anyhow::Result<Self> {
        let text = std::fs::read_to_string(path)
            .with_context(|| format!("could not read the config at {}", path.display()))?;
        Self::parse(&text).with_context(|| format!("the config at {} is invalid", path.display()))
    }

    /// The config `text` holds.
    pub(crate) fn parse(text: &str) -> anyhow::Result<Self> {
        let raw: RawConfig = toml::from_str(text)?;
        let public_origin = origin(&raw.public_origin, "public_origin")?;
        let trusted_proxies = raw
            .trusted_proxies
            .iter()
            .map(|proxy| parse_net(proxy))
            .collect::<anyhow::Result<Vec<_>>>()?;
        let state_dir = match raw.state_dir {
            Some(dir) => expand(&dir)?,
            None => default_state_dir()?,
        };
        let title = match raw.title {
            Some(title) if title.trim().is_empty() => {
                bail!("title is empty; leave it out to be called {DEFAULT_TITLE}")
            }
            Some(title) => title.trim().to_owned(),
            None => DEFAULT_TITLE.to_owned(),
        };
        let logo = raw.logo.as_deref().map(expand).transpose()?;
        let meka_url = origin(&raw.meka.url, "meka.url")?;
        if raw.files.is_some() {
            bail!(
                "[[files.roots]] is no longer read: Files opens at a session's working directory and browses anywhere; remove it"
            );
        }
        let push_subject = raw
            .push
            .subject
            .map(|subject| subject.trim().to_owned())
            .filter(|subject| !subject.is_empty());
        if let Some(subject) = &push_subject
            && !(subject.starts_with("mailto:") || subject.starts_with("https://"))
        {
            bail!("push.subject must be a mailto: or https: address, which Apple insists on");
        }
        let shell = match raw.terminal.shell {
            Some(program) => {
                let shell = ShellCommand {
                    program: expand(&program)?
                        .into_os_string()
                        .into_string()
                        .map_err(|_| anyhow::anyhow!("terminal.shell is not UTF-8"))?,
                    args: raw.terminal.shell_args,
                };
                shell.check().context("terminal.shell")?;
                Some(shell)
            }
            None if !raw.terminal.shell_args.is_empty() => {
                bail!("terminal.shell_args needs terminal.shell, the program they are given to")
            }
            None => None,
        };
        Ok(Self {
            listen: raw.listen,
            public_origin,
            trusted_proxies,
            state_dir,
            title,
            logo,
            meka: MekaConfig {
                url: meka_url,
                token: match (raw.meka.token, raw.meka.token_file) {
                    (Some(_), Some(_)) => {
                        bail!("meka.token and meka.token_file are both set; give one")
                    }
                    (Some(token), None) => {
                        let token = token.trim();
                        if token.is_empty() {
                            bail!("meka.token is empty");
                        }
                        MekaToken::Inline(token.to_owned())
                    }
                    (None, Some(file)) => MekaToken::File(expand(&file)?),
                    (None, None) => bail!(
                        "give Meka's token as meka.token, or a file holding it as meka.token_file"
                    ),
                },
            },
            push_subject,
            terminal: TerminalConfig {
                enabled: raw.terminal.enabled,
                idle_timeout: raw.terminal.idle_timeout,
                shell,
            },
        })
    }

    /// The config of the desktop app's Meka Studio: listening on loopback at `listen`, reached at
    /// that address, keeping its state in `state_dir`, and reaching the Meka it runs at `meka_url`
    /// with `meka_token`.
    pub(crate) fn desktop(
        listen: SocketAddr,
        state_dir: PathBuf,
        meka_url: Url,
        meka_token: String,
    ) -> anyhow::Result<Self> {
        Ok(Self {
            listen,
            public_origin: origin(&format!("http://{listen}"), "listen")?,
            trusted_proxies: Vec::new(),
            state_dir,
            title: DEFAULT_TITLE.to_owned(),
            logo: None,
            meka: MekaConfig {
                url: origin(meka_url.as_str(), "meka.url")?,
                token: MekaToken::Inline(meka_token),
            },
            push_subject: None,
            terminal: TerminalConfig {
                enabled: true,
                idle_timeout: DEFAULT_TERMINAL_IDLE,
                shell: None,
            },
        })
    }

    /// Whether people reach Meka Studio over HTTPS, where its cookies are secure.
    pub(crate) fn is_https(&self) -> bool {
        self.public_origin.scheme() == "https"
    }

    /// `public_origin` as a browser writes it in `Origin`.
    pub(crate) fn origin(&self) -> String {
        self.public_origin.origin().ascii_serialization()
    }

    /// The Meka token, as the config gives it or read from its file.
    pub(crate) fn meka_token(&self) -> anyhow::Result<String> {
        let file = match &self.meka.token {
            MekaToken::Inline(token) => return Ok(token.clone()),
            MekaToken::File(file) => file,
        };
        let token = std::fs::read_to_string(file)
            .with_context(|| format!("could not read the Meka token at {}", file.display()))?;
        let token = token.trim().to_owned();
        if token.is_empty() {
            bail!("the Meka token file {} is empty", file.display());
        }
        Ok(token)
    }

    /// The file holding Meka's token, this config at `config` or the token file, if others than
    /// its owner may read it. Windows guards files with access lists, which this does not read.
    #[cfg(windows)]
    pub(crate) const fn exposed_token(&self, _config: &Path) -> Option<PathBuf> {
        None
    }

    /// The file holding Meka's token, this config at `config` or the token file, if others than
    /// its owner may read it.
    #[cfg(unix)]
    pub(crate) fn exposed_token(&self, config: &Path) -> Option<PathBuf> {
        use std::os::unix::fs::PermissionsExt;
        let holder = match &self.meka.token {
            MekaToken::Inline(_) => config,
            MekaToken::File(file) => file,
        };
        std::fs::metadata(holder)
            .is_ok_and(|metadata| metadata.permissions().mode() & 0o077 != 0)
            .then(|| holder.to_path_buf())
    }
}

/// `value` as an origin: a scheme and host, maybe a port, and nothing else.
fn origin(value: &str, key: &str) -> anyhow::Result<Url> {
    let url = Url::parse(value.trim()).with_context(|| format!("{key} is not an address"))?;
    if !matches!(url.scheme(), "http" | "https") || url.host_str().is_none() {
        bail!("{key} must be an http:// or https:// address");
    }
    if url.path() != "/" || url.query().is_some() || url.fragment().is_some() {
        bail!("{key} must have no path, query or fragment");
    }
    if !url.username().is_empty() || url.password().is_some() {
        bail!("{key} must not carry credentials");
    }
    Ok(url)
}

/// A network or a single address.
fn parse_net(value: &str) -> anyhow::Result<IpNet> {
    let value = value.trim();
    if let Ok(net) = value.parse::<IpNet>() {
        return Ok(net);
    }
    let address: IpAddr = value
        .parse()
        .with_context(|| format!("{value:?} in trusted_proxies is not an address or network"))?;
    Ok(IpNet::from(address))
}

/// `path` with a leading `~/`, or on Windows `~\`, made the home folder.
pub(crate) fn expand(path: &str) -> anyhow::Result<PathBuf> {
    if path == "~" {
        return home();
    }
    match path
        .strip_prefix('~')
        .filter(|rest| rest.starts_with(std::path::is_separator))
    {
        Some(rest) => Ok(home()?.join(rest.trim_start_matches(std::path::is_separator))),
        None => Ok(PathBuf::from(path)),
    }
}

/// The user's home folder: `$HOME`, or on Windows `%USERPROFILE%`.
pub(crate) fn home() -> anyhow::Result<PathBuf> {
    std::env::home_dir()
        .filter(|home| !home.as_os_str().is_empty())
        .context("the home folder is not known; set HOME")
}

/// `$XDG_STATE_HOME/meka-studio`, or `~/.local/state/meka-studio`.
#[cfg(not(windows))]
fn default_state_dir() -> anyhow::Result<PathBuf> {
    match std::env::var_os("XDG_STATE_HOME").filter(|dir| !dir.is_empty()) {
        Some(dir) => Ok(PathBuf::from(dir).join("meka-studio")),
        None => Ok(home()?.join(".local/state/meka-studio")),
    }
}

/// `%LOCALAPPDATA%\meka-studio`.
#[cfg(windows)]
fn default_state_dir() -> anyhow::Result<PathBuf> {
    Ok(known_folder("LOCALAPPDATA")?.join("meka-studio"))
}

/// `$XDG_CONFIG_HOME/meka-studio/config.toml`, or `~/.config/meka-studio/config.toml`.
#[cfg(not(windows))]
pub(crate) fn default_path() -> anyhow::Result<PathBuf> {
    match std::env::var_os("XDG_CONFIG_HOME").filter(|dir| !dir.is_empty()) {
        Some(dir) => Ok(PathBuf::from(dir).join("meka-studio/config.toml")),
        None => Ok(home()?.join(".config/meka-studio/config.toml")),
    }
}

/// `%APPDATA%\meka-studio\config.toml`.
#[cfg(windows)]
pub(crate) fn default_path() -> anyhow::Result<PathBuf> {
    Ok(known_folder("APPDATA")?
        .join("meka-studio")
        .join("config.toml"))
}

/// The folder the environment variable `name` gives, as Windows sets it for each user.
#[cfg(windows)]
fn known_folder(name: &str) -> anyhow::Result<PathBuf> {
    std::env::var_os(name)
        .filter(|dir| !dir.is_empty())
        .map(PathBuf::from)
        .with_context(|| format!("{name} is not set"))
}

#[cfg(test)]
mod tests {
    use super::*;

    const MINIMAL: &str = r#"
        listen = "127.0.0.1:8090"
        public_origin = "https://meka.example.com"
        state_dir = "/var/lib/meka-studio"

        [meka]
        url = "http://127.0.0.1:8080"
        token_file = "/etc/meka-studio/meka-token"
    "#;

    #[test]
    fn a_minimal_config_takes_the_defaults() {
        let config = Config::parse(MINIMAL).unwrap();
        assert_eq!(config.origin(), "https://meka.example.com");
        assert!(config.is_https());
        assert!(config.terminal.enabled);
        assert_eq!(config.terminal.idle_timeout, DEFAULT_TERMINAL_IDLE);
        assert!(config.push_subject.is_none());
        assert_eq!(config.title, "Meka Studio");
        assert!(config.logo.is_none());
    }

    #[test]
    fn a_title_and_a_logo_are_taken_and_an_empty_title_refused() {
        let named = MINIMAL.replace(
            "state_dir",
            "title = \" Lab \"\nlogo = \"/etc/meka-studio/logo.png\"\nstate_dir",
        );
        let config = Config::parse(&named).unwrap();
        assert_eq!(config.title, "Lab");
        assert_eq!(
            config.logo.as_deref(),
            Some(Path::new("/etc/meka-studio/logo.png"))
        );
        let empty = MINIMAL.replace("state_dir", "title = \"  \"\nstate_dir");
        let error = format!("{:#}", Config::parse(&empty).unwrap_err());
        assert!(error.contains("title is empty"), "{error}");
    }

    #[test]
    fn an_origin_with_a_path_is_refused() {
        let text = MINIMAL.replace("https://meka.example.com", "https://example.com/meka");
        assert!(Config::parse(&text).is_err());
    }

    #[test]
    fn trusted_proxies_take_addresses_and_networks() {
        let text = MINIMAL.replace(
            "state_dir",
            "trusted_proxies = [\"127.0.0.1\", \"10.0.0.0/8\", \"::1\"]\nstate_dir",
        );
        let config = Config::parse(&text).unwrap();
        assert_eq!(config.trusted_proxies.len(), 3);
        assert!(config.trusted_proxies[1].contains(&"10.1.2.3".parse::<IpAddr>().unwrap()));
    }

    #[test]
    fn folder_roots_are_refused_with_a_reason() {
        let roots = format!("{MINIMAL}\n[[files.roots]]\nname = \"a\"\npath = \"/a\"\n");
        let error = format!("{:#}", Config::parse(&roots).unwrap_err());
        assert!(error.contains("no longer read"), "{error}");
    }

    #[test]
    fn a_push_subject_must_be_one_apple_accepts() {
        let bad = format!("{MINIMAL}\n[push]\nsubject = \"me@example.com\"\n");
        assert!(Config::parse(&bad).is_err());
        let good = format!("{MINIMAL}\n[push]\nsubject = \"mailto:me@example.com\"\n");
        assert_eq!(
            Config::parse(&good).unwrap().push_subject.as_deref(),
            Some("mailto:me@example.com")
        );
    }

    #[test]
    fn the_example_config_parses_with_its_optional_settings_or_without() {
        let example = include_str!("../../../config/meka-studio.toml");
        let config = Config::parse(example).unwrap();
        assert!(config.push_subject.is_none());
        // Every setting commented out, uncommented: `#key = value` and `#[table]` lines; all but
        // the inline token, which takes token_file's place rather than adding to it.
        let uncommented = example
            .lines()
            .map(|line| match line.strip_prefix('#') {
                Some(rest) if rest.starts_with("token = ") => line,
                Some(rest)
                    if rest.starts_with('[')
                        || rest.split_once(" = ").is_some_and(|(key, _)| {
                            key.chars().all(|c| c.is_ascii_lowercase() || c == '_')
                        }) =>
                {
                    rest
                }
                _ => line,
            })
            .collect::<Vec<_>>()
            .join("\n");
        let config = Config::parse(&uncommented).unwrap();
        assert_eq!(config.trusted_proxies.len(), 2);
        assert_eq!(config.title, "Meka Studio");
        assert_eq!(
            config.logo,
            Some(home().unwrap().join(".config/meka-studio/logo.png"))
        );
        assert!(config.push_subject.is_some());
        assert_eq!(
            config.terminal.shell,
            Some(ShellCommand {
                program: "bash".to_owned(),
                args: vec!["--noprofile".to_owned()],
            })
        );
    }

    #[test]
    fn shell_args_need_a_shell() {
        let args = format!("{MINIMAL}\n[terminal]\nshell_args = [\"-l\"]\n");
        let error = format!("{:#}", Config::parse(&args).unwrap_err());
        assert!(error.contains("needs terminal.shell"), "{error}");
        let none = format!("{MINIMAL}\n[terminal]\nshell_args = []\n");
        assert!(Config::parse(&none).unwrap().terminal.shell.is_none());
    }

    #[test]
    fn a_shell_is_a_name_or_a_full_path() {
        let shell = |program: &str| ShellCommand {
            program: program.to_owned(),
            args: Vec::new(),
        };
        let full = if cfg!(windows) {
            r"C:\Program Files\PowerShell\7\pwsh.exe"
        } else {
            "/usr/bin/fish"
        };
        assert!(shell("pwsh.exe").check().is_ok());
        assert!(shell(full).check().is_ok());
        for refused in ["", "  ", "bin/fish", "./fish", "..", "~/fish", "fi\0sh"] {
            assert!(shell(refused).check().is_err(), "{refused:?}");
        }
        let nul = ShellCommand {
            program: "fish".to_owned(),
            args: vec!["-\0".to_owned()],
        };
        assert!(nul.check().is_err());
    }

    #[test]
    fn meka_token_is_given_inline_or_in_a_file_not_both() {
        let inline = MINIMAL.replace(
            "token_file = \"/etc/meka-studio/meka-token\"",
            "token = \" secret \"",
        );
        let config = Config::parse(&inline).unwrap();
        assert_eq!(config.meka_token().unwrap(), "secret");
        assert!(
            !format!("{config:?}").contains("secret"),
            "the token stays out of the config's Debug"
        );
        let both = MINIMAL.replace(
            "token_file = \"/etc/meka-studio/meka-token\"",
            "token = \"secret\"\ntoken_file = \"/etc/meka-studio/meka-token\"",
        );
        assert!(Config::parse(&both).is_err());
        let neither = MINIMAL.replace("token_file = \"/etc/meka-studio/meka-token\"", "");
        assert!(Config::parse(&neither).is_err());
        let empty = MINIMAL.replace(
            "token_file = \"/etc/meka-studio/meka-token\"",
            "token = \"  \"",
        );
        assert!(Config::parse(&empty).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn a_token_others_can_read_is_noticed() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.toml");
        let inline = MINIMAL.replace(
            "token_file = \"/etc/meka-studio/meka-token\"",
            "token = \"secret\"",
        );
        std::fs::write(&path, &inline).unwrap();
        let mode = |mode| std::fs::set_permissions(&path, std::fs::Permissions::from_mode(mode));
        mode(0o644).unwrap();
        let config = Config::open(&path).unwrap();
        assert_eq!(config.exposed_token(&path), Some(path.clone()));
        mode(0o600).unwrap();
        assert_eq!(config.exposed_token(&path), None);
    }

    #[test]
    fn unknown_keys_are_refused() {
        let text = format!("{MINIMAL}\nlisten_port = 1\n");
        assert!(Config::parse(&text).is_err());
    }
}
