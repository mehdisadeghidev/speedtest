use futures_util::StreamExt;
use serde::Serialize;
use topcoat::{
    Error, Result,
    context::Cx,
    router::{
        Body, HeaderName, HeaderValue,
        content::Json,
        error::content_too_large,
        header::{CACHE_CONTROL, CONTENT_LENGTH},
        request::headers,
        route,
    },
};

const MIB: u64 = 1024 * 1024;

/// Internal safety ceiling for one upload request. The browser sends adaptive
/// chunks well below this; the cap only bounds abuse.
const MAX_BYTES: u64 = 1024 * MIB;

#[derive(Serialize)]
pub struct UploadResult {
    pub bytes: u64,
}

/// Discards the upload while counting it. The body is streamed, so the
/// payload never has to fit in memory and the cap is enforced as it arrives.
#[route(POST "/api/upload")]
pub async fn upload(
    cx: &Cx,
    body: Body,
) -> Result<([(HeaderName, HeaderValue); 1], Json<UploadResult>)> {
    if let Some(length) = declared_length(cx)
        && length > MAX_BYTES
    {
        return Err(content_too_large().into());
    }

    let mut stream = body.into_data_stream();
    let mut total = 0u64;
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(Error::from_boxed)?;
        total += chunk.len() as u64;
        if total > MAX_BYTES {
            return Err(content_too_large().into());
        }
    }

    Ok((
        [(
            CACHE_CONTROL,
            HeaderValue::from_static("no-store, no-transform"),
        )],
        Json(UploadResult { bytes: total }),
    ))
}

fn declared_length(cx: &Cx) -> Option<u64> {
    headers(cx)
        .get(CONTENT_LENGTH)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse().ok())
}
