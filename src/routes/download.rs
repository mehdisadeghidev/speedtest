use std::{
    convert::Infallible,
    task::Poll,
    time::{SystemTime, UNIX_EPOCH},
};

use bytes::Bytes;
use futures_util::stream;
use http_body::Frame;
use http_body_util::StreamBody;
use serde::Deserialize;
use topcoat::{
    Result,
    context::Cx,
    router::{
        Body,
        content::Form,
        header::{CACHE_CONTROL, CONTENT_LENGTH, CONTENT_TYPE},
        response::{IntoResponse, Response},
        route,
    },
};

const MIB: u64 = 1024 * 1024;
const CHUNK: usize = 64 * 1024;
const DEFAULT_BYTES: u64 = 25 * MIB;

/// Internal safety ceiling. The client adapts each request to the measured
/// link speed; this only stops a bogus query from streaming forever.
const MAX_BYTES: u64 = 2 * 1024 * MIB;

#[derive(Deserialize)]
pub struct DownloadQuery {
    bytes: Option<u64>,
}

/// Streams incompressible random bytes for the requested size.
#[route(GET "/api/download")]
pub async fn download(cx: &Cx, query: Option<Form<DownloadQuery>>) -> Result<Download> {
    let _ = cx;
    let requested = query.and_then(|Form(query)| query.bytes);
    Ok(Download {
        bytes: requested_bytes(requested),
    })
}

pub struct Download {
    bytes: u64,
}

impl IntoResponse for Download {
    fn into_response(self, _cx: &Cx) -> Result<Response> {
        let body = Body::new(StreamBody::new(chunks(self.bytes)));
        let response = Response::builder()
            .header(CONTENT_TYPE, "application/octet-stream")
            .header(CONTENT_LENGTH, self.bytes.to_string())
            .header(CACHE_CONTROL, "no-store, no-transform")
            .header("X-Content-Type-Options", "nosniff")
            .body(body)?;
        Ok(response)
    }
}

fn requested_bytes(requested: Option<u64>) -> u64 {
    requested.unwrap_or(DEFAULT_BYTES).clamp(1, MAX_BYTES)
}

fn chunks(total: u64) -> impl stream::Stream<Item = std::result::Result<Frame<Bytes>, Infallible>> {
    let mut remaining = total;
    let mut state = seed();
    stream::poll_fn(move |_| {
        if remaining == 0 {
            return Poll::Ready(None);
        }
        let len = remaining.min(CHUNK as u64) as usize;
        remaining -= len as u64;
        let mut buffer = vec![0u8; len];
        fill(&mut buffer, &mut state);
        Poll::Ready(Some(Ok(Frame::data(Bytes::from(buffer)))))
    })
}

/// Seeds a per-request xorshift generator. Random-looking bytes keep HTTP
/// compression and deduplicating proxies from inflating the measured rate.
fn seed() -> u64 {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos() as u64;
    (nanos ^ (u64::from(std::process::id()) << 32) ^ 0x9e37_79b9_7f4a_7c15) | 1
}

fn fill(buffer: &mut [u8], state: &mut u64) {
    for chunk in buffer.chunks_mut(8) {
        let value = next(state).to_le_bytes();
        chunk.copy_from_slice(&value[..chunk.len()]);
    }
}

fn next(state: &mut u64) -> u64 {
    let mut value = *state;
    value ^= value << 13;
    value ^= value >> 7;
    value ^= value << 17;
    *state = value;
    value
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clamps_requested_size() {
        assert_eq!(requested_bytes(None), DEFAULT_BYTES);
        assert_eq!(requested_bytes(Some(0)), 1);
        assert_eq!(requested_bytes(Some(5 * MIB)), 5 * MIB);
        assert_eq!(requested_bytes(Some(u64::MAX)), MAX_BYTES);
    }

    #[test]
    fn fills_without_repeating() {
        let mut state = seed();
        let mut first = [0u8; 4096];
        let mut second = [0u8; 4096];
        fill(&mut first, &mut state);
        fill(&mut second, &mut state);
        assert_ne!(first, second);
        assert!(first.iter().any(|byte| *byte != 0));
    }
}
