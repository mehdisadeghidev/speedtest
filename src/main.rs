mod assets;
mod config;
mod routes;
mod view;

use std::process::ExitCode;

use tokio::net::TcpListener;
use topcoat::router::Router;

use crate::config::Config;

#[tokio::main]
async fn main() -> ExitCode {
    let config = match Config::parse() {
        Ok(config) => config,
        Err(error) => {
            eprintln!("error: {error}");
            return ExitCode::from(2);
        }
    };

    let listen = config.listen;
    let router = Router::builder()
        .page(routes::home::home)
        .route(assets::stylesheet)
        .route(assets::javascript)
        .route(assets::d3js)
        .route(assets::font)
        .route(routes::ping::ping)
        .route(routes::download::download)
        .route(routes::upload::upload)
        .build();

    let listener = match TcpListener::bind(&listen).await {
        Ok(listener) => listener,
        Err(error) => {
            eprintln!("error: cannot listen on {listen}: {error}");
            return ExitCode::from(1);
        }
    };

    eprintln!("speedtest listening on http://{listen}");
    if let Err(error) = topcoat::serve(listener, router).await {
        eprintln!("server error: {error}");
        return ExitCode::from(1);
    }

    ExitCode::SUCCESS
}
