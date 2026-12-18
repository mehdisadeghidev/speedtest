use std::env;

const DEFAULT_LISTEN: &str = "0.0.0.0:3000";

/// Settings parsed once at startup.
pub struct Config {
    pub listen: String,
}

impl Config {
    pub fn parse() -> Result<Self, String> {
        Self::parse_from(env::args().skip(1))
    }

    fn parse_from(args: impl IntoIterator<Item = String>) -> Result<Self, String> {
        let mut listen = DEFAULT_LISTEN.to_string();

        let mut args = args.into_iter();
        while let Some(arg) = args.next() {
            match arg.as_str() {
                "-l" | "--listen" => {
                    listen = args
                        .next()
                        .ok_or_else(|| format!("{arg} requires an address like 0.0.0.0:3000"))?;
                }
                "-h" | "--help" => {
                    print_help();
                    std::process::exit(0);
                }
                "-V" | "--version" => {
                    println!("speedtest {}", env!("CARGO_PKG_VERSION"));
                    std::process::exit(0);
                }
                _ if arg.starts_with("--listen=") => {
                    listen = arg["--listen=".len()..].to_string();
                }
                other => return Err(format!("unknown argument: {other}")),
            }
        }

        if listen.is_empty() {
            return Err("listen address cannot be empty".to_string());
        }

        Ok(Self { listen })
    }
}

fn print_help() {
    println!("speedtest [options]");
    println!("  -l, --listen ADDR   listen address (default: {DEFAULT_LISTEN})");
    println!("  -h, --help          show this help");
    println!("  -V, --version       show the version");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse(args: &[&str]) -> Result<Config, String> {
        Config::parse_from(args.iter().map(|arg| (*arg).to_string()))
    }

    #[test]
    fn defaults_are_safe() {
        let config = parse(&[]).unwrap();
        assert_eq!(config.listen, DEFAULT_LISTEN);
    }

    #[test]
    fn parses_listen_overrides() {
        assert_eq!(
            parse(&["--listen", "127.0.0.1:8080"]).unwrap().listen,
            "127.0.0.1:8080"
        );
        assert_eq!(
            parse(&["--listen=127.0.0.1:8080"]).unwrap().listen,
            "127.0.0.1:8080"
        );
    }

    #[test]
    fn rejects_invalid_arguments() {
        assert!(parse(&["--listen"]).is_err());
        assert!(parse(&["--listen="]).is_err());
        assert!(parse(&["--unknown"]).is_err());
    }
}
