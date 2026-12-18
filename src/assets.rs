use topcoat::{
    Result,
    context::Cx,
    router::{
        HeaderName, HeaderValue,
        header::{CACHE_CONTROL, CONTENT_TYPE},
        route,
    },
};

const STYLE: &str = include_str!("web/style.css");
const SCRIPT: &str = include_str!("web/app.js");
const D3: &str = include_str!("web/d3.min.js");
const FONT: &[u8] = include_bytes!("web/InterVariable.woff2");

#[route(GET "/style.css")]
pub async fn stylesheet(cx: &Cx) -> Result<([(HeaderName, HeaderValue); 2], &'static str)> {
    let _ = cx;
    Ok((
        [
            (
                CONTENT_TYPE,
                HeaderValue::from_static("text/css; charset=utf-8"),
            ),
            (
                CACHE_CONTROL,
                HeaderValue::from_static("public, max-age=300"),
            ),
        ],
        STYLE,
    ))
}

#[route(GET "/app.js")]
pub async fn javascript(cx: &Cx) -> Result<([(HeaderName, HeaderValue); 2], &'static str)> {
    let _ = cx;
    Ok((
        [
            (
                CONTENT_TYPE,
                HeaderValue::from_static("text/javascript; charset=utf-8"),
            ),
            (
                CACHE_CONTROL,
                HeaderValue::from_static("public, max-age=300"),
            ),
        ],
        SCRIPT,
    ))
}

#[route(GET "/d3.min.js")]
pub async fn d3js(cx: &Cx) -> Result<([(HeaderName, HeaderValue); 2], &'static str)> {
    let _ = cx;
    Ok((
        [
            (
                CONTENT_TYPE,
                HeaderValue::from_static("text/javascript; charset=utf-8"),
            ),
            (
                CACHE_CONTROL,
                HeaderValue::from_static("public, max-age=86400"),
            ),
        ],
        D3,
    ))
}

#[route(GET "/InterVariable.woff2")]
pub async fn font(cx: &Cx) -> Result<([(HeaderName, HeaderValue); 2], &'static [u8])> {
    let _ = cx;
    Ok((
        [
            (CONTENT_TYPE, HeaderValue::from_static("font/woff2")),
            (
                CACHE_CONTROL,
                HeaderValue::from_static("public, max-age=86400"),
            ),
        ],
        FONT,
    ))
}
