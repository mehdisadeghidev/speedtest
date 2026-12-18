use topcoat::{
    Result,
    context::Cx,
    router::{HeaderName, HeaderValue, StatusCode, header::CACHE_CONTROL, route},
};

/// A bodyless response for latency probes. `no-store` keeps every probe off
/// the cache so each round trip measures the network.
#[route(GET "/api/ping")]
pub async fn ping(cx: &Cx) -> Result<([(HeaderName, HeaderValue); 1], StatusCode)> {
    let _ = cx;
    Ok((
        [(
            CACHE_CONTROL,
            HeaderValue::from_static("no-store, no-transform"),
        )],
        StatusCode::NO_CONTENT,
    ))
}
